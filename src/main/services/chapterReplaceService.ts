import { getChapter, listChapters } from '../database/chapters'
import {
  replaceAllChapters,
  replaceHit,
  type ChapterReplaceAllInput,
  type ChapterReplaceInput,
  type ChapterSearchScope
} from '../database/chapterSearch'

/**
 * 章节替换 MCP 守卫服务（仅服务 MCP `replace_chapter_text` / `replace_text_in_chapters`）。
 *
 * 不改动 IPC `chapters:replace` / `chapters:replaceAll` 的既有行为：
 * - 单条替换：校验章属于 bookId、存在且未软删、未定稿（MCP 收紧）后调用 `replaceHit` 门面
 *   （缓存失效 / 内容版本 / 当日增量由门面与数据层既有链路负责，不重复副作用）；
 * - 批量替换：先取范围内未删除章，计算定稿章集合（MCP 跳过并在结果中报告），
 *   再带 `skipChapterIds` 调用 `replaceAllChapters`（同步单事务、超限跳过等语义不变）。
 */

/** 单条替换服务业务错误码（子集与桥接协议错误码对齐）。 */
export type ChapterReplaceServiceErrorCode = 'NOT_FOUND' | 'CHAPTER_DELETED' | 'CHAPTER_DONE'

/** 单条替换业务错误：安全中文文案，不携带底层异常细节。 */
export class ChapterReplaceServiceError extends Error {
  readonly code: ChapterReplaceServiceErrorCode

  constructor(code: ChapterReplaceServiceErrorCode, message: string) {
    super(message)
    this.name = 'ChapterReplaceServiceError'
    this.code = code
  }
}

/** 单条替换 MCP 守卫 + 执行，返回 `{ replaced, chapterId }`（固定为数字章 id）。 */
export function replaceChapterTextForMcp(
  bookId: string,
  input: ChapterReplaceInput
): { replaced: number; chapterId: number } {
  const chapter = getChapter(input.chapterId)
  if (!chapter || chapter.bookId !== bookId) {
    throw new ChapterReplaceServiceError('NOT_FOUND', '章节不存在')
  }
  if (chapter.deletedAt !== null) {
    throw new ChapterReplaceServiceError('CHAPTER_DELETED', '章节位于回收站中')
  }
  if (chapter.status === 'done') {
    throw new ChapterReplaceServiceError('CHAPTER_DONE', '章节已定稿，不能通过 MCP 替换正文')
  }
  const result = replaceHit(bookId, input)
  return { replaced: result.replaced, chapterId: result.chapterId ?? input.chapterId }
}

/** 范围内未删除章（book 全书 / chapter 指定章；不存在 / 已删 / 跨书返回空）。 */
function listScopeLiveChapters(
  bookId: string,
  scope: ChapterSearchScope,
  currentChapterId: number | null
): Array<{ id: number; status: 'draft' | 'done' }> {
  if (scope === 'chapter') {
    if (currentChapterId === null) return []
    const chapter = getChapter(currentChapterId)
    if (!chapter || chapter.bookId !== bookId || chapter.deletedAt !== null) return []
    return [{ id: chapter.id, status: chapter.status }]
  }
  return listChapters(bookId)
    .filter((chapter) => chapter.bookId === bookId && chapter.deletedAt === null)
    .map((chapter) => ({ id: chapter.id, status: chapter.status }))
}

/** 计算本次批量替换范围内将被跳过的定稿章 id 列表（供服务与确认摘要共用）。 */
export function listSkippedDoneChapterIds(
  bookId: string,
  scope: ChapterSearchScope,
  currentChapterId: number | null
): number[] {
  return listScopeLiveChapters(bookId, scope, currentChapterId)
    .filter((chapter) => chapter.status === 'done')
    .map((chapter) => chapter.id)
}

/** 批量替换 MCP 结果（含被跳过的定稿章 id）。 */
export interface ReplaceAllForMcpResult {
  replaced: number
  chapters: number
  chapterIds: number[]
  skippedDoneChapterIds: number[]
}

/** 批量替换 MCP 守卫 + 执行：跳过范围内定稿章，其余交由数据层同步单事务处理。 */
export function replaceAllChaptersForMcp(
  bookId: string,
  input: ChapterReplaceAllInput,
  signal?: AbortSignal
): ReplaceAllForMcpResult {
  const skippedDoneChapterIds = listSkippedDoneChapterIds(
    bookId,
    input.scope,
    input.currentChapterId
  )
  const skipChapterIds = new Set(skippedDoneChapterIds)
  const result = replaceAllChapters(bookId, input, {
    skipChapterIds,
    ...(signal !== undefined ? { signal } : {})
  })
  return {
    replaced: result.replaced,
    chapters: result.chapters,
    chapterIds: result.chapterIds,
    skippedDoneChapterIds
  }
}
