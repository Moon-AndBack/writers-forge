import { deriveOutlineText, getOutlineItem, saveOutlineContent } from '../database/outline'
import { isRichDocNode, plainTextToDocJson } from '../database/richText'
import { MAX_DOC_CHARS, docEffectiveChars } from '../ipc/docLimit'
import { isOutlineContentJson, parseOutlineContent } from '../validation/outlineInput'

/**
 * 大纲正文保存编排（MCP `save_outline_content` 专用）：
 * 条目存活守卫、纯文本 → 文档 JSON 转换、富文本 JSON 合法性与字符上限、
 * 有效字数上限（`MAX_DOC_CHARS`）与落库调用 `saveOutlineContent`。
 *
 * 校验 / 派生口径与 IPC `outline:saveContent` 一致（共用 `parseOutlineContent`、
 * `deriveOutlineText`、`docEffectiveChars`），数据层落库复用同一 `saveOutlineContent`。
 * 大纲正文不参与章节搜索，因此不失效章节搜索缓存。
 */

/** MCP 保存大纲正文入参（已由调用方完成字段类型与互斥校验）。 */
export type SaveOutlineContentForMcpInput =
  { itemId: number; contentJson: string | null } | { itemId: number; text: string }

/** 保存结果：`invalid_params` = 正文格式非法，`limit_exceeded` = 超字符 / 有效字数上限，`not_found` = 条目不存在或已软删。 */
export type SaveOutlineContentForMcpResult =
  { ok: true } | { ok: false; reason: 'invalid_params' | 'limit_exceeded' | 'not_found' }

interface PreparedOutlineContent {
  contentJson: string | null
  parsed: unknown
  derivedText: string
}

/** 校验并派生待落库正文（富文本 JSON 与纯文本生成的文档 JSON 走同一口径）。 */
function prepareContent(contentJson: string | null): PreparedOutlineContent | 'invalid' | 'limit' {
  if (!isOutlineContentJson(contentJson)) return 'invalid'
  const parsedContent = parseOutlineContent(contentJson)
  if (!parsedContent.ok) return 'invalid'
  const { parsed } = parsedContent
  const trimmed = contentJson === null ? '' : contentJson.trim()
  // 非空必须是块级文档节点，提前拦截非文档 JSON（与数据层归一化守卫一致，不抛底层错误）。
  if (trimmed !== '' && !isRichDocNode(parsed)) return 'invalid'
  const derivedText = contentJson === null || trimmed === '' ? '' : deriveOutlineText(contentJson)
  if (docEffectiveChars([derivedText]) > MAX_DOC_CHARS) return 'limit'
  return { contentJson, parsed, derivedText }
}

/**
 * MCP 保存大纲条目 / 卷纲行正文。条目不存在或已软删返回 `not_found`；
 * 纯文本路径先经共享 `plainTextToDocJson` 生成文档 JSON（空白文本视为清空正文），
 * 再走与富文本 JSON 相同的校验 / 派生 / 上限检查。
 */
export function saveOutlineContentForMcp(
  input: SaveOutlineContentForMcpInput
): SaveOutlineContentForMcpResult {
  const item = getOutlineItem(input.itemId)
  if (!item || item.deletedAt !== null) return { ok: false, reason: 'not_found' }

  let rawContent: string | null
  if ('text' in input) {
    const docJson = plainTextToDocJson(input.text)
    rawContent = docJson === '' ? null : docJson
  } else {
    rawContent = input.contentJson
  }

  const prepared = prepareContent(rawContent)
  if (prepared === 'invalid') return { ok: false, reason: 'invalid_params' }
  if (prepared === 'limit') return { ok: false, reason: 'limit_exceeded' }

  const saved = saveOutlineContent(input.itemId, prepared.contentJson, undefined, {
    parsed: prepared.parsed,
    derivedText: prepared.derivedText
  })
  if (!saved) return { ok: false, reason: 'not_found' }
  return { ok: true }
}
