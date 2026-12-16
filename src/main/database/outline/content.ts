import { getDb } from '../index'
import { NOW } from '../chapterGroups'
import { derivePlainText, isEmptyRichDoc, isRichDocNode } from '../richText'
import { OUTLINE_ITEM_COLUMNS, toOutlineItem } from './types'
import type { OutlineItemDbRow, OutlineItemRow } from './types'

/**
 * 大纲域正文链路（新结构：正文**整条内联**在 `outline_items.content_json`，
 * 取代旧「每行关联 `documents` + `paragraphs` 分段落库」）。
 *
 * 三类读取：
 * - `getOutlineItem`：按行 id 取整行（条目 / 卷纲行通用）；
 * - `getOutlineContent`：按行 id 取正文载荷（`contentJson` + `text`），**条目 / 卷纲通用**
 *   （渲染层「点开条目」与「点开卷」都先拿到载体行 id 再读正文）；
 * - `getOutlineVolumeContent`：按**卷 id** 取该卷卷纲行（`scope='volume'`）正文载荷；
 * - `listOutlineVolumeContentRefs`：按**书**取全部卷纲行的轻量引用（卷 id / 行 id / 最后编辑），
 *   供列表页一次拿齐「每卷是否有卷纲 + 载体行 id」，不再逐卷取整份正文。
 *
 * `text` 为**完整纯文本（含标点，块级之间 `\n` 分隔）**：它是搜索匹配的真源
 * （带标点的原文片段须能命中），标点只在**字数统计**口径（`countEffectiveChars`）才排除，
 * 此处**不得裁剪**。`text` 一律由主进程从 `contentJson` 派生（单一真源）。
 */

/** 正文载荷：`contentJson` = 块级 JSON（`null` = 空正文）；`text` = 派生纯文本摘要。
 *  `updatedAt` = 行 `updated_at`（SQLite UTC 文本），供编辑头「最后编辑」相对时间展示。 */
export interface OutlineContentPayloadRow {
  id: number
  contentJson: string | null
  text: string
  updatedAt: string
}

/** 按 id 取整行（条目 / 卷纲行通用），不存在返回 null。 */
export function getOutlineItem(id: number): OutlineItemRow | null {
  const row = getDb()
    .prepare(`SELECT ${OUTLINE_ITEM_COLUMNS} FROM outline_items WHERE id = ?`)
    .get(id) as OutlineItemDbRow | undefined
  return row ? toOutlineItem(row) : null
}

/**
 * 按行 id 取正文载荷（**条目 / 卷纲行通用**）：仅未软删行返回，否则 null。
 * 不按 `scope` 过滤——渲染层点开条目（`scope='entry'`）或卷（`scope='volume'`）都以行 id 读取。
 */
export function getOutlineContent(itemId: number): OutlineContentPayloadRow | null {
  const row = getDb()
    .prepare(
      `SELECT id, content_json AS contentJson, text, updated_at AS updatedAt FROM outline_items
       WHERE id = ? AND deleted_at IS NULL`
    )
    .get(itemId) as OutlineContentPayloadRow | undefined
  return row ?? null
}

/**
 * 按**卷 id** 取该卷卷纲行（`scope='volume'`）正文载荷；无卷纲行 / 已软删 / 卷不存在 → null。
 * 与 `volumes` 侧无关——「卷是否有卷纲」以卷纲行是否存在为判据（部分唯一索引保证每卷至多一条）。
 */
export function getOutlineVolumeContent(volumeId: number): OutlineContentPayloadRow | null {
  const row = getDb()
    .prepare(
      `SELECT id, content_json AS contentJson, text, updated_at AS updatedAt FROM outline_items
       WHERE volume_id = ? AND scope = 'volume' AND deleted_at IS NULL`
    )
    .get(volumeId) as OutlineContentPayloadRow | undefined
  return row ?? null
}

/** 卷纲载体引用：仅卷 id / 载体行 id / 最后编辑时间，**不含正文**（列表页轻量投影）。
 *  `updatedAt` = 行 `updated_at`（SQLite UTC 文本），与 `OutlineContentPayloadRow` 同口径。 */
export interface OutlineVolumeContentRefRow {
  volumeId: number
  id: number
  updatedAt: string
}

/**
 * 列出某书全部**未删除**卷纲行（`scope='volume'`）的轻量引用，按 `volume_id, id` 升序。
 *
 * 列表页据此一次拿齐「有哪些卷已有卷纲 / 载体行 id / 最后编辑时间」，
 * 替代此前逐卷调 `getOutlineVolumeContent` 取整份正文却只用 id / updatedAt 的 N+1 读法。
 * 无卷纲行的卷不出现在结果里（「卷是否有卷纲」仍以卷纲行是否存在为判据）。
 */
export function listOutlineVolumeContentRefs(bookId: string): OutlineVolumeContentRefRow[] {
  return getDb()
    .prepare(
      `SELECT volume_id AS volumeId, id, updated_at AS updatedAt FROM outline_items
       WHERE book_id = ? AND scope = 'volume' AND deleted_at IS NULL
       ORDER BY volume_id, id`
    )
    .all(bookId) as OutlineVolumeContentRefRow[]
}

/**
 * 判定「空正文」：`contentJson` 解析出的 doc 顶层全为**空段落**（或无内容）。
 * 用于把编辑器空文档（`{type:'doc',content:[{type:'paragraph'}]}`）归一为 `content_json = NULL`。
 *
 * ⚠️ 段落内的**非文本行内节点**（如 `image`）必须视为「有内容」：图片节点无文本，
 * 「整条正文只插图不配字」时 `text`（`doc.textContent`）为**空串**，若只按顶层块类型判定，
 * 会把这种正文误判为空正文并归一为 `NULL`，导致图片引用随保存被抹掉。
 *
 * 实现委托公共模块 `database/richText`（§9：与剧情域共用同一判定）。
 */
function isEmptyParagraphDoc(parsed: unknown): boolean {
  return isEmptyRichDoc(parsed)
}

/** 已解析 / 已派生的大纲正文预处理结果：调用方一次解析后传入，数据层复用不再重复解析。 */
export interface OutlineContentPrepared {
  /** `contentJson` 非空时的 `JSON.parse` 结果（`null` / 空白串时为 `null`）。 */
  parsed: unknown
  /** 由 `contentJson` 派生的纯文本摘要（`null` / 空白串时为 `''`）。 */
  derivedText: string
}

/**
 * 解析非空 `contentJson`：`null` / 空白串 → `null`；非空须为**合法 JSON**
 * （`schema/outlineItems.ts` 的 `CHECK json_valid` 守卫，提前抛错给出清晰信息）。
 */
function parseContentJson(contentJson: string | null): unknown {
  if (contentJson === null) return null
  const trimmed = contentJson.trim()
  if (trimmed === '') return null
  try {
    return JSON.parse(trimmed)
  } catch {
    throw new Error('saveOutlineContent: contentJson 非法 JSON')
  }
}

/**
 * 归一化待落库的 `contentJson`（复用已解析的 `parsed`，不再重复 `JSON.parse`）：
 * - `null` / 空白串 → `null`（清空正文）；
 * - 解析结果须为**文档节点**（`isRichDocNode`）：否则抛错，拒绝 `"null"` / `"[]"` /
 *   `"{}"` / `"true"` 等「合法 JSON 但非文档」的输入；
 * - **空正文**（派生纯文本为 `''` 且顶层全为**空段落**）→ 归 `null`（保持「空正文 = NULL」不变式）。
 */
function normalizeContentJson(
  contentJson: string | null,
  parsed: unknown,
  text: string
): string | null {
  if (contentJson === null) return null
  if (contentJson.trim() === '') return null
  if (!isRichDocNode(parsed)) {
    throw new Error('saveOutlineContent: contentJson 非文档 JSON')
  }
  if (text === '' && isEmptyParagraphDoc(parsed)) return null
  return contentJson
}

/**
 * 保存正文载荷：**同一事务**写 `content_json` + `text` + `updated_at`（条目 / 卷纲行通用，
 * 仅未软删行可写）。写入前归一化 `contentJson`（见 `normalizeContentJson`）。
 *
 * **单一真源**：`text` 一律由主进程从 `contentJson` 派生（`derivePlainText`，块级之间
 * `\n` 分隔，与迁移 / 种子同口径）；第三参数仅为兼容既有调用方（教学种子 / 旧 renderer
 * 载荷）保留，传入值**一律忽略**。第四参数为 IPC 预解析 / 预派生结果，传入后直接复用，
 * 不再重复解析 / 派生。
 * 行不存在 / 已软删 → false（不建行、不抛错）。
 */
export function saveOutlineContent(
  itemId: number,
  contentJson: string | null,
  legacyText?: string,
  prepared?: OutlineContentPrepared
): boolean {
  // 兼容旧调用方：第三参数不再参与落库（text 只由 contentJson 派生）。
  void legacyText
  const db = getDb()
  let derivedText: string
  let parsed: unknown
  if (prepared !== undefined) {
    derivedText = prepared.derivedText
    parsed = prepared.parsed
  } else {
    derivedText = contentJson === null ? '' : derivePlainText(contentJson)
    parsed = parseContentJson(contentJson)
  }
  const finalJson = normalizeContentJson(contentJson, parsed, derivedText)
  const text = finalJson === null ? '' : derivedText
  return db.transaction((): boolean => {
    const result = db
      .prepare(
        `UPDATE outline_items SET content_json = ?, text = ?, updated_at = ${NOW}
         WHERE id = ? AND deleted_at IS NULL`
      )
      .run(finalJson, text, itemId)
    return Number(result.changes) > 0
  })()
}

/**
 * 由块级 JSON 派生纯文本摘要：递归 `content[]`，凡 `text` 为字符串的节点即取值拼接
 * （对 `paragraph` / `heading` / `bulletList` / `orderedList` / `table` 及任意嵌套均有效）。
 *
 * **非法 JSON / 非对象 → 返回空串，不抛错**（摘要派生是尽力而为，坏数据不应中断写入链路）。
 * 结果为**完整纯文本（含标点）**：标点只在字数统计口径排除，此处不裁剪。
 *
 * 实现委托公共模块 `database/richText`（§9：与剧情域共用同一派生逻辑）。
 */
export function deriveOutlineText(raw: string): string {
  return derivePlainText(raw)
}
