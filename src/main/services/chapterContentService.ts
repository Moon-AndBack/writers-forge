import { logger } from '../logger'
import { invalidateChapterSearchCache } from '../database/chapterSearch'
import { markChapterContentChanged } from '../database/chapterContentVersion'
import { getParagraphs, saveParagraphs, type ParagraphInput } from '../database/paragraphs'
import { isValidRichTextJson } from '../database/richText'
import { recordDailyDelta } from '../database/stats'
import { RICH_TEXT_JSON_MAX_CHARS } from '../../shared/wordCount'
import { MAX_DOC_CHARS, docEffectiveChars } from '../ipc/docLimit'

/**
 * 章节正文保存编排（自 `ipc/chapters.ts` 的 `chapters:saveParagraphs` 抽取）：
 * 入参 / 段落 / 富文本 JSON 合法性、`MAX_DOC_CHARS` 上限、保存前有效字数、段落落库、
 * 搜索缓存失效、内容版本递增与当日净增量登记。
 *
 * IPC 与 MCP 写正文共用本服务；调用方负责各自的业务守卫（如 MCP 的软删 / 定稿守卫）。
 */

const log = logger.scope('chapters')

/** 校验段落 `contentJson`：缺省或 null = 纯文本段；非空须为不超过上限的合法 JSON 串。 */
function isParagraphContentJson(value: unknown): boolean {
  if (value === undefined || value === null) return true
  return (
    typeof value === 'string' &&
    value.length <= RICH_TEXT_JSON_MAX_CHARS &&
    isValidRichTextJson(value)
  )
}

/**
 * 校验段落写入项：`text` 必为 string；`contentJson` 缺省或 null = 纯文本段，
 * 非空须为 string，且字符数不超过 `RICH_TEXT_JSON_MAX_CHARS`、为合法 JSON
 * （与伏笔 / 灵感入参同口径；超限 / 非法整包拒绝）。
 */
function isParagraphInputArray(value: unknown): value is ParagraphInput[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as { text?: unknown }).text === 'string' &&
        isParagraphContentJson((item as { contentJson?: unknown }).contentJson)
    )
  )
}

/** 保存结果：成功带条数 / 保存后有效字数 / 当日净增量；失败按原因区分供调用方映射。 */
export type SaveChapterContentResult =
  | { ok: true; count: number; wordCount: number; delta: number }
  | { ok: false; reason: 'invalid_params' | 'limit_exceeded' | 'save_failed'; error?: unknown }

/**
 * 保存章节段落（IPC 与 MCP 共用）。
 *
 * 入参非法 / 超单篇上限 / 落库失败均返回 `{ ok: false, reason }`；
 * 正文已成功落库后的统计 / 版本 / 缓存副作用失败只记日志，不推翻保存结果。
 */
export function saveChapterContent(
  chapterId: unknown,
  paragraphs: unknown
): SaveChapterContentResult {
  if (
    typeof chapterId !== 'number' ||
    !Number.isInteger(chapterId) ||
    chapterId <= 0 ||
    !isParagraphInputArray(paragraphs)
  ) {
    return { ok: false, reason: 'invalid_params' }
  }
  const texts = paragraphs.map((item) => item.text)
  if (docEffectiveChars(texts) > MAX_DOC_CHARS) {
    return { ok: false, reason: 'limit_exceeded' }
  }

  try {
    // 差量口径：先取该章保存前的有效字数，保存成功后按「后 − 前」累加到当日。
    // 字数只看 text（marks 为格式 JSON，不参与统计）。
    const before = docEffectiveChars(getParagraphs(chapterId).map((row) => row.text))
    const count = saveParagraphs(chapterId, paragraphs)
    const wordCount = docEffectiveChars(texts)
    let delta = 0
    // 正文已成功落库：以下统计 / 版本 / 缓存属副作用，失败只记日志，不推翻保存结果。
    try {
      invalidateChapterSearchCache()
      markChapterContentChanged(chapterId)
      delta = recordDailyDelta(before, texts)
    } catch (error) {
      log.warn('chapters:saveParagraphs 副作用失败（正文已保存）', {
        chapterId,
        count,
        error
      })
    }
    return { ok: true, count, wordCount, delta }
  } catch (error) {
    return { ok: false, reason: 'save_failed', error }
  }
}
