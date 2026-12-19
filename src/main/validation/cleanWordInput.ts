import {
  CLEAN_WORD_CATEGORIES,
  CLEAN_WORD_SOURCES,
  type CleanWordCategory,
  type CleanWordFilter,
  type CleanWordImportInput,
  type CleanWordSource
} from '../database/cleanWords'

/**
 * 违禁词域入参消毒（自 `ipc/cleanWords.ts` 抽取，IPC 与 MCP 写 / 读操作共用）。
 *
 * 保持 IPC 既有语义：对象形态 / 枚举白名单 / 长度上限 / 正整数，非法一律回退
 * 安全兜底值（由调用方决定回空数组或 null）；不读取 `source` 入参（来源由调用方强制）。
 */

/** 单次导入的词条条数上限（够导入大词表，挡住恶意超大批量）。 */
export const MAX_IMPORT_WORDS = 50_000

/** 单条词条 / 替代词的长度上限（字符数）。 */
export const MAX_WORD_CHARS = 100
export const MAX_REPLACEMENT_CHARS = 200

/** 通用判定：普通对象（排除数组与 null）。 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 字符串且长度不超过上限。 */
export function isTextWithin(value: unknown, maxChars: number): value is string {
  return typeof value === 'string' && value.length <= maxChars
}

/** 正整数（词条 id）。 */
export function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

/** 类别白名单（与表级 CHECK 同源，杜绝脏枚举下推数据层）。 */
export function isCleanWordCategory(value: unknown): value is CleanWordCategory {
  return typeof value === 'string' && (CLEAN_WORD_CATEGORIES as readonly string[]).includes(value)
}

/** 来源白名单（仅用于 `list` 过滤条件）。 */
export function isCleanWordSource(value: unknown): value is CleanWordSource {
  return typeof value === 'string' && (CLEAN_WORD_SOURCES as readonly string[]).includes(value)
}

/**
 * 解析违禁词列表过滤条件（`cleanWords:list` / MCP `list_clean_words`）：
 *
 * 缺省（`undefined` / `null`）= 无过滤；非对象或枚举非法 → `null`（整体拒绝，不做部分过滤）。
 */
export function parseCleanWordFilter(input: unknown): CleanWordFilter | null {
  if (input === undefined || input === null) return {}
  if (!isRecord(input)) return null

  const filter: CleanWordFilter = {}
  if (input.source !== undefined) {
    if (!isCleanWordSource(input.source)) return null
    filter.source = input.source
  }
  if (input.category !== undefined) {
    if (!isCleanWordCategory(input.category)) return null
    filter.category = input.category
  }
  return filter
}

/**
 * 解析违禁词导入的词条数组（逐条校验，任一条非法即整批拒绝）。
 *
 * 空 `words` 数组合法（返回全零计数）；`source` 字段不读取——调用方无权指定来源。
 * 与 IPC 原实现逐字保持同一宽容度：`word` / `replacement` 仅校验字符串与长度上限，
 * 空白词由数据层 trim 后计入 `skipped`（MCP 侧可在此之上增加更严格守卫）。
 */
export function parseCleanWordImportWords(input: unknown): CleanWordImportInput[] | null {
  if (!isRecord(input)) return null
  const raw = input.words
  if (!Array.isArray(raw) || raw.length > MAX_IMPORT_WORDS) return null

  const words: CleanWordImportInput[] = []
  for (const item of raw) {
    if (!isRecord(item)) return null
    const { word, category, replacement } = item
    if (!isTextWithin(word, MAX_WORD_CHARS)) return null
    if (!isCleanWordCategory(category)) return null
    if (replacement === undefined || replacement === null) {
      words.push({ word, category })
    } else {
      if (!isTextWithin(replacement, MAX_REPLACEMENT_CHARS)) return null
      words.push({ word, category, replacement })
    }
  }
  return words
}
