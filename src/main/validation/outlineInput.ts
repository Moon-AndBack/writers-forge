import { RICH_TEXT_JSON_MAX_CHARS } from '../../shared/wordCount'
import { isValidRichTextJson } from '../database/richText'
import { isNonEmptyString, isOptionalString, isOrderIndex, isPositiveInt } from './chapterInput'

/**
 * 大纲域入参校验（自 `ipc/outline.ts` 抽取，IPC 与 MCP 写操作共用）。
 *
 * `parseOutlineContent` 保持 IPC `outline:saveContent` 原口径；`isOutlineContentJson`
 * 为 MCP 附加的严格校验（字符上限 + 合法 JSON），供 `outlineContentService` 使用。
 * 全部函数均为纯校验，不访问数据库。
 */

export { isNonEmptyString, isOptionalString, isOrderIndex, isPositiveInt }

/** `parseOutlineContent` 入参解析结果：合法时携带原串与已解析对象，供后续派生 / 落库复用。 */
export type ParsedOutlineContent =
  { ok: true; contentJson: string | null; parsed: unknown } | { ok: false }

/**
 * 解析大纲正文 `contentJson`：`null` / 空白串 = 清空正文；非空须为**合法 JSON 串**且在
 * `RICH_TEXT_JSON_MAX_CHARS`（字符数，真源 `src/shared/wordCount.ts`）以内，超限 / 非法
 * **整包拒绝**（返回 `{ ok: false }`）。
 *
 * 一次 `JSON.parse` 同时完成校验并产出 `parsed`，后续派生与数据层归一化复用同一对象，
 * 避免重复解析。数据层有 `CHECK json_valid` 守卫，但非法串穿到 SQLite 会以底层约束错误
 * 抛出、污染正文写入链路（且报错信息不可读），此处提前拦截，避免脏数据落库。
 */
export function parseOutlineContent(value: unknown): ParsedOutlineContent {
  if (value === null) return { ok: true, contentJson: null, parsed: null }
  if (typeof value !== 'string' || value.length > RICH_TEXT_JSON_MAX_CHARS) return { ok: false }
  const trimmed = value.trim()
  if (trimmed === '') return { ok: true, contentJson: value, parsed: null }
  try {
    return { ok: true, contentJson: value, parsed: JSON.parse(trimmed) }
  } catch {
    return { ok: false }
  }
}

/**
 * MCP 专用严格校验：`contentJson` 须为 `null`，或字符数不超过 `RICH_TEXT_JSON_MAX_CHARS`
 * 的合法 JSON 串（`isValidRichTextJson` 判 JSON 合法性；是否为块级文档节点由服务层另校验）。
 */
export function isOutlineContentJson(value: unknown): value is string | null {
  return (
    value === null ||
    (typeof value === 'string' &&
      value.length <= RICH_TEXT_JSON_MAX_CHARS &&
      isValidRichTextJson(value))
  )
}
