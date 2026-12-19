import { isRichDocNode, isValidRichTextJson } from '../database/richText'
import { RICH_TEXT_JSON_MAX_CHARS } from '../../shared/wordCount'
import {
  MAX_INSPIRATION_TAGS,
  type InspirationCreatePayload,
  type InspirationUpdatePatch
} from '../database/inspirations'

/**
 * 灵感域入参消毒（自 `ipc/inspirations.ts` 抽取，IPC 与 MCP 写操作共用）。
 *
 * 标题超长截断到 200 字符；纯文本正文超 5 万字符 / 富文本 JSON 超 20 万字符整包拒绝；
 * 标签数组最多 20 个字符串（去空白 / 去重 / 截断在数据层统一执行）。
 */

/** 校验正整数 id。 */
export function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

/** `books.id` 为 TEXT（UUID 级），200 字符上限与 `ipc/aiValidate.ts` 的 `MAX_ID_CHARS` 对齐。 */
export const MAX_BOOK_ID_CHARS = 200

/** 标题上限（字符数）：灵感标题是短标签式短语，超长直接截断而非拒包。 */
export const MAX_INSPIRATION_TITLE_CHARS = 200

/**
 * 正文上限（字符数）：灵感是碎片速记，不是章节正文；5 万字符已远超单条碎片量级，
 * 超限视为异常入参并**整包拒绝**（避免静默截断丢失用户内容）。
 */
export const MAX_INSPIRATION_CONTENT_CHARS = 50_000

/**
 * 消毒富文本正文入参：`undefined`（未提供）/ `null`（清空）原样返回；字符串须为**合法
 * JSON** 且在 `RICH_TEXT_JSON_MAX_CHARS`（字符数，真源 `src/shared/wordCount.ts`，
 * 与伏笔描述同一上限）以内，否则返回 `undefined` —— 由调用方**整包拒绝**（不静默丢字段）。
 * 空串按 `isValidRichTextJson` 规则视为合法（= 清空）。
 *
 * 与伏笔描述「超长丢弃该字段」不同：灵感正文是**唯一真源**，丢弃字段等于静默丢内容，
 * 故超限 / 畸形**整包拒绝**（调用方回 null，保留库中原有正文）。
 */
function sanitizeContentJson(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return value
  if (typeof value !== 'string' || value.length > RICH_TEXT_JSON_MAX_CHARS) return undefined
  return isValidRichTextJson(value) ? value : undefined
}

/**
 * MCP 严格校验灵感富文本正文 JSON：须为字符串且 ≤ `RICH_TEXT_JSON_MAX_CHARS`；
 * 空 / 空白串合法（= 清空）；非空白须为合法 JSON 且为块级富文本文档节点
 * （与数据层 `normalizeRichTextJson` 一致，避免非文档 JSON 在落库时抛错）。
 */
export function isStrictInspirationContentJson(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > RICH_TEXT_JSON_MAX_CHARS) return false
  if (!isValidRichTextJson(value)) return false
  const trimmed = value.trim()
  if (trimmed === '') return true
  try {
    return isRichDocNode(JSON.parse(trimmed))
  } catch {
    return false
  }
}

/** 消毒标签数组：必须是字符串数组且条数不超上限；非字符串项 / 超长数组 → undefined（整包拒绝）。 */
function sanitizeTags(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length > MAX_INSPIRATION_TAGS) return undefined
  if (value.some((item) => typeof item !== 'string')) return undefined
  return value as string[]
}

/**
 * 消毒创建入参：`undefined` 视为空载荷 `{}`（允许先建空条目再补内容）；
 * 非对象 / 字段类型错误 / 正文超长 → undefined（调用方回 null）。
 */
export function sanitizeCreatePayload(value: unknown): InspirationCreatePayload | undefined {
  if (value === undefined) return {}
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  if (record.title !== undefined && typeof record.title !== 'string') return undefined
  if (record.content !== undefined && typeof record.content !== 'string') return undefined
  const content = typeof record.content === 'string' ? record.content : undefined
  if (content !== undefined && content.length > MAX_INSPIRATION_CONTENT_CHARS) return undefined
  // 富文本正文：畸形 / 超长**整包拒绝**（正文是唯一真源，不接受静默丢字段）。
  const contentJson = sanitizeContentJson(record.contentJson)
  if (record.contentJson !== undefined && contentJson === undefined) return undefined
  const tags = record.tags === undefined ? undefined : sanitizeTags(record.tags)
  if (record.tags !== undefined && tags === undefined) return undefined

  const payload: InspirationCreatePayload = {}
  if (typeof record.title === 'string') {
    payload.title = record.title.slice(0, MAX_INSPIRATION_TITLE_CHARS)
  }
  if (content !== undefined) payload.content = content
  if (contentJson !== undefined) payload.contentJson = contentJson
  if (tags !== undefined) payload.tags = tags
  return payload
}

/** 消毒更新补丁：字段缺省保持不变；空补丁 `{}` 合法（不写库）；畸形 → undefined。 */
export function sanitizeUpdatePatch(value: unknown): InspirationUpdatePatch | undefined {
  if (value === undefined) return {}
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const patch: InspirationUpdatePatch = {}
  const record = value as Record<string, unknown>
  if (record.title !== undefined) {
    if (typeof record.title !== 'string') return undefined
    patch.title = record.title.slice(0, MAX_INSPIRATION_TITLE_CHARS)
  }
  if (record.content !== undefined) {
    if (
      typeof record.content !== 'string' ||
      record.content.length > MAX_INSPIRATION_CONTENT_CHARS
    ) {
      return undefined
    }
    patch.content = record.content
  }
  // 富文本正文：畸形 / 超长整包拒绝（正文是唯一真源，不静默丢字段）。
  const contentJson = sanitizeContentJson(record.contentJson)
  if (record.contentJson !== undefined && contentJson === undefined) return undefined
  if (contentJson !== undefined) patch.contentJson = contentJson
  if (record.tags !== undefined) {
    const tags = sanitizeTags(record.tags)
    if (tags === undefined) return undefined
    patch.tags = tags
  }
  return patch
}
