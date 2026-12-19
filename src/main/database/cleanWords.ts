import { CLEAN_WORD_CATEGORIES, toCleanWordCategory } from './cleanWordCategories'
import type { CleanWordCategory } from './cleanWordCategories'
import { getDb } from './index'

// 单一真源在 `./cleanWordCategories.ts`：此处 re-export，供 preload / IPC 沿用原导入路径。
export type { CleanWordCategory } from './cleanWordCategories'
export { CLEAN_WORD_CATEGORIES } from './cleanWordCategories'

/**
 * 违禁词库数据访问（`clean_word_list`）。
 *
 * 结构真源见 `schema/cleanWords.ts`。约定：
 * - 词表**全局共享**（无 `book_id`），`word` 唯一，一个词只归一个类别；
 * - 写入一律**同步**（better-sqlite3），词已去首尾空白；空词不入库；
 * - 写操作失败**直接抛错**（由 IPC 层记录日志并按当前通道约定脱敏或回退），读操作无命中返回**空数组**；
 * - 批量导入整体一个事务：任一行抛错即整体回滚，不会留下半批数据；
 * - `source = 'builtin'` 的行**不可删除、只能禁用**：内置词库随版本更新，
 *   若允许删除，下次更新会被重新导入（「删了又回来」），故统一用 `enabled = 0`
 *   表达「用户不想要它」，删除只对用户自建词开放。
 */

/** 词条来源（与表级 CHECK 逐字对应）。 */
export type CleanWordSource = 'builtin' | 'user'

/** 违禁词行（领域对象）。 */
export interface CleanWordRow {
  id: number
  word: string
  category: CleanWordCategory
  source: CleanWordSource
  replacement: string
  enabled: boolean
  sortOrder: number
  updatedAt: string
}

/** 检测扫描用的最小行（只含命中判定与提示所需字段）。 */
export interface ActiveCleanWord {
  word: string
  category: CleanWordCategory
  replacement: string
}

/** 列表过滤条件（均可省略）。 */
export interface CleanWordFilter {
  source?: CleanWordSource
  category?: CleanWordCategory
}

/** 批量导入入参。 */
export interface CleanWordImportInput {
  word: string
  category: CleanWordCategory
  replacement?: string
}

/** 批量导入结果计数。 */
export interface CleanWordImportResult {
  inserted: number
  updated: number
  skipped: number
}

/** 内置词库同步结果计数（导入三计数 + 删除的过期内置词数）。 */
export interface CleanWordSyncResult extends CleanWordImportResult {
  removed: number
}

/** 来源 / 类别聚合计数（设置页展示用）。 */
export interface CleanWordCount {
  source: CleanWordSource
  category: CleanWordCategory
  count: number
}

/** 合法来源清单。 */
export const CLEAN_WORD_SOURCES: readonly CleanWordSource[] = ['builtin', 'user']

const SELECT_COLUMNS = `id, word, category, source, replacement, enabled,
  sort_order AS sortOrder, updated_at AS updatedAt`

/** `PRAGMA table_info` 口径的原始行（枚举列按字符串读入，再做窄化）。 */
interface CleanWordDbRow {
  id: number
  word: string
  category: string
  source: string
  replacement: string
  enabled: number
  sortOrder: number
  updatedAt: string
}

/** 轻量行（检测扫描）。 */
interface CleanWordScanRow {
  word: string
  category: string
  replacement: string
}

/** 来源窄化：未知来源按用户自建处理（可删除，不会被内置更新复活）。 */
function toSource(value: string): CleanWordSource {
  return (CLEAN_WORD_SOURCES as readonly string[]).includes(value)
    ? (value as CleanWordSource)
    : 'user'
}

/** 数据库行 → 领域行。 */
function toCleanWordRow(row: CleanWordDbRow): CleanWordRow {
  return {
    id: row.id,
    word: row.word,
    category: toCleanWordCategory(row.category),
    source: toSource(row.source),
    replacement: row.replacement,
    enabled: row.enabled === 1,
    sortOrder: row.sortOrder,
    updatedAt: row.updatedAt
  }
}

/** 列出全部词条（可按来源 / 类别过滤），按 `sort_order`、`id` 升序。 */
export function listCleanWords(filter: CleanWordFilter = {}): CleanWordRow[] {
  const conditions: string[] = []
  const params: string[] = []
  if (filter.source) {
    conditions.push('source = ?')
    params.push(filter.source)
  }
  if (filter.category) {
    conditions.push('category = ?')
    params.push(filter.category)
  }
  const where = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : ''
  const rows = getDb()
    .prepare(`SELECT ${SELECT_COLUMNS} FROM clean_word_list${where} ORDER BY sort_order, id`)
    .all(...params) as CleanWordDbRow[]
  return rows.map(toCleanWordRow)
}

/** 按 id 取单条词条；不存在返回 null（供 MCP 预检来源 / 只读查询，不改变既有写入口径）。 */
export function getCleanWord(id: number): CleanWordRow | null {
  const row = getDb()
    .prepare(`SELECT ${SELECT_COLUMNS} FROM clean_word_list WHERE id = ?`)
    .get(id) as CleanWordDbRow | undefined
  return row ? toCleanWordRow(row) : null
}

/** 列出启用中的词条（供检测扫描），只取 `word` / `category` / `replacement`。 */
export function listActiveCleanWords(): ActiveCleanWord[] {
  const rows = getDb()
    .prepare(
      `SELECT word, category, replacement FROM clean_word_list
       WHERE enabled = 1 ORDER BY sort_order, id`
    )
    .all() as CleanWordScanRow[]
  return rows.map((row) => ({
    word: row.word,
    category: toCleanWordCategory(row.category),
    replacement: row.replacement
  }))
}

/**
 * 批量导入（**同一事务**）：返回 `{ inserted, updated, skipped }`。
 *
 * - `word` 去首尾空白，空串计入 `skipped`；
 * - 库中已有同词 → **只更新 `builtin` 行的类别 / 替代词**，用户自建词的字段不动；
 *   **保留原有 `enabled`**（用户已禁用的词不会因词库更新被重新启用），计入 `updated`；
 *   批内重复词同理（首条 inserted，后续按 updated 计）；
 * - 新插入的词默认 `enabled = 1`，追加到词表末尾（`sort_order = MAX + 1`），
 *   `source` 取入参。
 */
export function importCleanWords(
  words: CleanWordImportInput[],
  source: CleanWordSource
): CleanWordImportResult {
  const db = getDb()
  const probe = db.prepare('SELECT id FROM clean_word_list WHERE word = ?')
  const insert = db.prepare(
    `INSERT INTO clean_word_list (word, category, source, replacement, enabled, sort_order)
     VALUES (?, ?, ?, ?, 1, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM clean_word_list))`
  )
  const update = db.prepare(
    `UPDATE clean_word_list
     SET category = CASE WHEN source = 'builtin' THEN ? ELSE category END,
         replacement = CASE WHEN source = 'builtin' THEN ? ELSE replacement END,
         updated_at = datetime('now')
     WHERE id = ?`
  )

  return db.transaction((): CleanWordImportResult => {
    const result: CleanWordImportResult = { inserted: 0, updated: 0, skipped: 0 }
    for (const entry of words) {
      const word = entry.word.trim()
      if (word === '') {
        result.skipped += 1
        continue
      }
      const replacement = entry.replacement ?? ''
      const existing = probe.get(word) as { id: number } | undefined
      if (existing) {
        update.run(entry.category, replacement, existing.id)
        result.updated += 1
      } else {
        insert.run(word, entry.category, source, replacement)
        result.inserted += 1
      }
    }
    return result
  })()
}

/**
 * 同步内置词库（**同一事务**）：导入新种子 → 删除已下线的内置词 → 重排展示顺序。
 *
 * - 导入走 `importCleanWords(words, 'builtin')`：新词插入，同词只更新 builtin 行的
 *   类别 / 替代词，用户自建词的字段与 `enabled` 均不受影响；
 * - 清理只针对 `source = 'builtin'` 且 `word` 不在新种子集合中的行；SQL 再次限定
 *   `source = 'builtin'`，**用户自建词永不删除**；
 * - `sort_order` 统一重排：builtin 按种子顺序（类别 → 词长），user 按原
 *   `sort_order, id` 紧随其后；
 * - 返回 `{ inserted, updated, skipped, removed }`，由调用方写入守卫键。
 */
export function syncBuiltinCleanWords(words: CleanWordImportInput[]): CleanWordSyncResult {
  const db = getDb()
  return db.transaction((): CleanWordSyncResult => {
    const result = importCleanWords(words, 'builtin')

    const seedWords = new Set<string>()
    for (const entry of words) {
      const word = entry.word.trim()
      if (word !== '') seedWords.add(word)
    }

    const builtinRows = db
      .prepare("SELECT id, word FROM clean_word_list WHERE source = 'builtin'")
      .all() as Array<{ id: number; word: string }>
    const removeBuiltin = db.prepare(
      "DELETE FROM clean_word_list WHERE id = ? AND source = 'builtin'"
    )
    let removed = 0
    for (const row of builtinRows) {
      if (!seedWords.has(row.word)) removed += Number(removeBuiltin.run(row.id).changes)
    }

    const survivingBuiltin = db
      .prepare("SELECT id, word FROM clean_word_list WHERE source = 'builtin'")
      .all() as Array<{ id: number; word: string }>
    const builtinIdByWord = new Map(
      survivingBuiltin.map((row): [string, number] => [row.word, row.id])
    )
    const userRows = db
      .prepare("SELECT id FROM clean_word_list WHERE source = 'user' ORDER BY sort_order, id")
      .all() as Array<{ id: number }>
    const setSortOrder = db.prepare('UPDATE clean_word_list SET sort_order = ? WHERE id = ?')
    const placed = new Set<number>()
    let order = 0
    for (const entry of words) {
      const id = builtinIdByWord.get(entry.word.trim())
      if (id === undefined || placed.has(id)) continue
      placed.add(id)
      setSortOrder.run(order, id)
      order += 1
    }
    for (const row of userRows) {
      setSortOrder.run(order, row.id)
      order += 1
    }

    return { ...result, removed }
  })()
}

/** 切换单条启用状态，返回是否命中记录。 */
export function setCleanWordEnabled(id: number, enabled: boolean): boolean {
  const result = getDb()
    .prepare("UPDATE clean_word_list SET enabled = ?, updated_at = datetime('now') WHERE id = ?")
    .run(enabled ? 1 : 0, id)
  return Number(result.changes) > 0
}

/**
 * 按类别批量启停**内置词**，返回变更行数。
 *
 * - SQL 限定 `source = 'builtin'`：用户自建词不受影响（与「内置词只能禁用不能删」同源）；
 * - SQLite 的 `changes` 统计 WHERE 匹配行数（值未变也计入），故返回值即该类别内置词条数。
 */
export function setCategoryEnabled(category: CleanWordCategory, enabled: boolean): number {
  const result = getDb()
    .prepare(
      "UPDATE clean_word_list SET enabled = ?, updated_at = datetime('now') WHERE source = 'builtin' AND category = ?"
    )
    .run(enabled ? 1 : 0, category)
  return Number(result.changes)
}

/**
 * 删除单条（**仅 `source = 'user'`**；`builtin` 只能禁用不能删），返回是否真的删除。
 *
 * 理由：内置词库随版本更新导入，删除后的内置词会在下次更新被重新写回；
 * 统一走 `enabled = 0` 才能表达「用户明确不想要这个词」且可持久。
 */
export function deleteCleanWord(id: number): boolean {
  const result = getDb()
    .prepare("DELETE FROM clean_word_list WHERE id = ? AND source = 'user'")
    .run(id)
  return Number(result.changes) > 0
}

/** 统计各来源 / 类别的词条数（供设置页展示），按来源、类别升序。 */
export function countCleanWords(): CleanWordCount[] {
  const rows = getDb()
    .prepare(
      `SELECT source, category, COUNT(*) AS count FROM clean_word_list
       GROUP BY source, category ORDER BY source, category`
    )
    .all() as Array<{ source: string; category: string; count: number }>
  return rows.map((row) => ({
    source: toSource(row.source),
    category: toCleanWordCategory(row.category),
    count: row.count
  }))
}

/** 单类别词库统计。 */
export interface CleanWordCategorySummary {
  category: CleanWordCategory
  total: number
  enabled: number
  builtin: number
  user: number
}

/** 词库汇总统计（只含计数，不含任何词条原文）。 */
export interface CleanWordSummary {
  total: number
  builtin: number
  user: number
  enabled: number
  disabled: number
  byCategory: CleanWordCategorySummary[]
}

/**
 * 词库汇总统计（MCP `get_clean_words_summary` 用）：只做聚合查询，不读取词条文本。
 * `byCategory` 按 {@link CLEAN_WORD_CATEGORIES} 固定顺序列出全部类别（无词条的类别计 0）。
 */
export function summarizeCleanWords(): CleanWordSummary {
  const db = getDb()
  const overall = db
    .prepare(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN source = 'builtin' THEN 1 ELSE 0 END), 0) AS builtin,
              COALESCE(SUM(CASE WHEN source = 'user' THEN 1 ELSE 0 END), 0) AS user,
              COALESCE(SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END), 0) AS enabled
       FROM clean_word_list`
    )
    .get() as { total: number; builtin: number; user: number; enabled: number }
  const categoryRows = db
    .prepare(
      `SELECT category, COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END), 0) AS enabled,
              COALESCE(SUM(CASE WHEN source = 'builtin' THEN 1 ELSE 0 END), 0) AS builtin,
              COALESCE(SUM(CASE WHEN source = 'user' THEN 1 ELSE 0 END), 0) AS user
       FROM clean_word_list GROUP BY category`
    )
    .all() as Array<{
    category: string
    total: number
    enabled: number
    builtin: number
    user: number
  }>
  const grouped = new Map<
    CleanWordCategory,
    { total: number; enabled: number; builtin: number; user: number }
  >()
  for (const row of categoryRows) {
    const category = toCleanWordCategory(row.category)
    const previous = grouped.get(category)
    if (previous) {
      previous.total += row.total
      previous.enabled += row.enabled
      previous.builtin += row.builtin
      previous.user += row.user
    } else {
      grouped.set(category, {
        total: row.total,
        enabled: row.enabled,
        builtin: row.builtin,
        user: row.user
      })
    }
  }
  const byCategory: CleanWordCategorySummary[] = CLEAN_WORD_CATEGORIES.map((category) => {
    const counts = grouped.get(category) ?? { total: 0, enabled: 0, builtin: 0, user: 0 }
    return { category, ...counts }
  })
  return {
    total: overall.total,
    builtin: overall.builtin,
    user: overall.user,
    enabled: overall.enabled,
    disabled: overall.total - overall.enabled,
    byCategory
  }
}
