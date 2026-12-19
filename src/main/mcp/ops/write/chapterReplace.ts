import type { ChapterReplaceAllInput } from '../../../database/chapterSearch'
import {
  ChapterReplaceServiceError,
  replaceAllChaptersForMcp,
  replaceChapterTextForMcp
} from '../../../services/chapterReplaceService'
import { isNonEmptyString, isOrderIndex } from '../../../validation/chapterInput'
import { isReplaceInput } from '../../../validation/chapterSearchInput'
import { BridgeOpError } from '../../errors'
import {
  optionalPositiveInt,
  requireBookExists,
  requireBookId,
  requireParams,
  requirePositiveInt
} from '../shared'
import type { OpHandler } from '../types'

/** chapterReplace 子模块写操作名联合。 */
export type ChapterReplaceWriteOp = 'replace_chapter_text' | 'replace_text_in_chapters'

function opReplaceChapterText(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  const chapterId = requirePositiveInt(raw.chapterId, 'chapterId')
  const paragraphIdx = raw.paragraphIdx
  if (!isOrderIndex(paragraphIdx)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 paragraphIdx 须为非负整数')
  }
  const start = raw.start
  if (!isOrderIndex(start)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 start 须为非负整数')
  }
  const end = raw.end
  if (!isOrderIndex(end)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 end 须为非负整数')
  }
  if (end < start) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 end 须不小于 start')
  }
  if (!isNonEmptyString(raw.query)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 query 须为非空字符串')
  }
  if (typeof raw.replacement !== 'string') {
    throw new BridgeOpError('INVALID_PARAMS', '参数 replacement 须为字符串')
  }
  const input = {
    query: raw.query,
    replacement: raw.replacement,
    chapterId,
    paragraphIdx,
    start,
    end
  }
  if (!isReplaceInput(input)) {
    throw new BridgeOpError('INVALID_PARAMS', '替换参数非法')
  }
  try {
    return replaceChapterTextForMcp(bookId, input)
  } catch (error) {
    if (error instanceof ChapterReplaceServiceError) {
      throw new BridgeOpError(error.code, error.message)
    }
    throw error
  }
}

function opReplaceTextInChapters(params: unknown, signal?: AbortSignal): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  if (!isNonEmptyString(raw.query)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 query 须为非空字符串')
  }
  if (typeof raw.replacement !== 'string') {
    throw new BridgeOpError('INVALID_PARAMS', '参数 replacement 须为字符串')
  }
  const scope = raw.scope
  if (scope !== 'book' && scope !== 'chapter') {
    throw new BridgeOpError('INVALID_PARAMS', "参数 scope 须为 'book' 或 'chapter'")
  }
  const chapterId = optionalPositiveInt(raw.chapterId, 'chapterId')
  if (scope === 'chapter' && chapterId === undefined) {
    throw new BridgeOpError('INVALID_PARAMS', 'scope=chapter 时必须提供正整数 chapterId')
  }
  requireBookExists(bookId)
  const input: ChapterReplaceAllInput = {
    query: raw.query,
    replacement: raw.replacement,
    scope,
    currentChapterId: scope === 'chapter' ? (chapterId ?? null) : null
  }
  return replaceAllChaptersForMcp(bookId, input, signal)
}

/** chapterReplace 子模块写操作处理表。 */
export const CHAPTER_REPLACE_WRITE_HANDLERS: Record<ChapterReplaceWriteOp, OpHandler> = {
  replace_chapter_text: opReplaceChapterText,
  replace_text_in_chapters: opReplaceTextInChapters
}
