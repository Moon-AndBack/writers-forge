import { getBook } from '../../../database/books'
import { bookChapterStats, getChapter, listChapters } from '../../../database/chapters'
import { listDeleted } from '../../../database/chapterTrash'
import { getVolumeDeleteImpact, listVolumes } from '../../../database/volumes'
import { getParagraphs } from '../../../database/paragraphs'
import { searchChapters, type ChapterSearchScope } from '../../../database/chapterSearch'
import {
  BRIDGE_SEARCH_LIMIT_DEFAULT,
  BRIDGE_SEARCH_LIMIT_MAX,
  BRIDGE_SEARCH_LIMIT_MIN
} from '../../../../shared/mcp/bridgeProtocol'
import type { ChaptersReadOp } from '../../../../shared/mcp/ops/chapters'
import { BridgeOpError } from '../../errors'
import {
  optionalBoolean,
  optionalPositiveInt,
  requireBookId,
  requireParams,
  requirePositiveInt
} from '../shared'
import type { OpHandler } from '../types'
import { trimBook } from './books'

function opGetBookStructure(params: unknown): unknown {
  const bookId = requireBookId(requireParams(params))
  const book = getBook(bookId)
  if (!book) throw new BridgeOpError('NOT_FOUND', '书籍不存在')
  return {
    book: trimBook(book),
    volumes: listVolumes(bookId),
    chapters: listChapters(bookId),
    stats: bookChapterStats(bookId)
  }
}

function opReadChapter(params: unknown): unknown {
  const raw = requireParams(params)
  const chapterId = requirePositiveInt(raw.chapterId, 'chapterId')
  const includeRichJson = optionalBoolean(raw.includeRichJson, 'includeRichJson') ?? false
  const chapter = getChapter(chapterId)
  if (!chapter) throw new BridgeOpError('NOT_FOUND', '章节不存在')
  if (chapter.deletedAt !== null) throw new BridgeOpError('CHAPTER_DELETED', '章节位于回收站中')
  const paragraphs = getParagraphs(chapterId)
    .slice()
    .sort((a, b) => a.idx - b.idx)
    .map((row) => ({
      idx: row.idx,
      text: row.text,
      ...(includeRichJson ? { contentJson: row.contentJson } : {})
    }))
  return { chapter, paragraphs }
}

interface ParsedSearchParams {
  bookId: string
  query: string
  scope: ChapterSearchScope
  currentChapterId: number | null
  offset: number
  limit: number
}

function parseSearchParams(params: unknown): ParsedSearchParams {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)

  const query = raw.query
  if (typeof query !== 'string' || query.trim() === '') {
    throw new BridgeOpError('INVALID_PARAMS', '参数 query 须为非空字符串')
  }

  const scope = raw.scope
  if (scope !== 'book' && scope !== 'chapter') {
    throw new BridgeOpError('INVALID_PARAMS', "参数 scope 须为 'book' 或 'chapter'")
  }

  const chapterId = optionalPositiveInt(raw.chapterId, 'chapterId')
  if (scope === 'chapter' && chapterId === undefined) {
    throw new BridgeOpError('INVALID_PARAMS', 'scope=chapter 时必须提供正整数 chapterId')
  }

  let offset = 0
  if (raw.offset !== undefined) {
    if (typeof raw.offset !== 'number' || !Number.isInteger(raw.offset) || raw.offset < 0) {
      throw new BridgeOpError('INVALID_PARAMS', '参数 offset 须为非负整数')
    }
    offset = raw.offset
  }

  let limit = BRIDGE_SEARCH_LIMIT_DEFAULT
  if (raw.limit !== undefined) {
    if (
      typeof raw.limit !== 'number' ||
      !Number.isInteger(raw.limit) ||
      raw.limit < BRIDGE_SEARCH_LIMIT_MIN ||
      raw.limit > BRIDGE_SEARCH_LIMIT_MAX
    ) {
      throw new BridgeOpError(
        'INVALID_PARAMS',
        `参数 limit 须为 ${BRIDGE_SEARCH_LIMIT_MIN}–${BRIDGE_SEARCH_LIMIT_MAX} 的整数`
      )
    }
    limit = raw.limit
  }

  return {
    bookId,
    query,
    scope,
    currentChapterId: scope === 'chapter' ? (chapterId ?? null) : null,
    offset,
    limit
  }
}

async function opSearchChapters(params: unknown, signal?: AbortSignal): Promise<unknown> {
  const parsed = parseSearchParams(params)
  return searchChapters(
    parsed.bookId,
    {
      query: parsed.query,
      scope: parsed.scope,
      currentChapterId: parsed.currentChapterId,
      offset: parsed.offset,
      limit: parsed.limit
    },
    signal !== undefined ? { signal } : undefined
  )
}

function opGetVolumeDeleteImpact(params: unknown): unknown {
  const raw = requireParams(params)
  const volumeId = requirePositiveInt(raw.volumeId, 'volumeId')
  return getVolumeDeleteImpact(volumeId)
}

function opListChapterTrash(params: unknown): unknown {
  const bookId = requireBookId(requireParams(params))
  return listDeleted(bookId)
}

function opReadDeletedChapter(params: unknown): unknown {
  const raw = requireParams(params)
  const chapterId = requirePositiveInt(raw.chapterId, 'chapterId')
  const chapter = getChapter(chapterId)
  if (!chapter || chapter.deletedAt === null) {
    throw new BridgeOpError('NOT_FOUND', '回收站章节不存在')
  }
  const paragraphs = getParagraphs(chapterId)
    .slice()
    .sort((a, b) => a.idx - b.idx)
    .map((row) => ({ idx: row.idx, text: row.text }))
  return { chapter, paragraphs }
}

/** chapters 域只读操作处理表。 */
export const CHAPTERS_READ_HANDLERS: Record<ChaptersReadOp, OpHandler> = {
  get_book_structure: opGetBookStructure,
  read_chapter: opReadChapter,
  search_chapters: opSearchChapters,
  get_volume_delete_impact: opGetVolumeDeleteImpact,
  list_chapter_trash: opListChapterTrash,
  read_deleted_chapter: opReadDeletedChapter
}
