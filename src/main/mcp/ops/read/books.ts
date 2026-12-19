import { getBook, listBooks, type BookRow } from '../../../database/books'
import { listCategories } from '../../../database/categories'
import { getBookCoverMeta, getCover, getCoverDisplay } from '../../../database/covers'
import { bookStatsAll, streakDays, todayWords, totalWords } from '../../../database/stats'
import type { BooksReadOp } from '../../../../shared/mcp/ops/books'
import { BridgeOpError } from '../../errors'
import { requireBookId, requireParams } from '../shared'
import type { OpHandler } from '../types'

type TrimmedBook = Omit<BookRow, 'words' | 'chapters' | 'progress'>

/** 书籍行裁剪：去掉已废弃且不实时更新的冗余计数字段，实时统计见 stats。 */
export function trimBook(book: BookRow): TrimmedBook {
  return {
    id: book.id,
    title: book.title,
    intro: book.intro,
    categories: book.categories,
    status: book.status,
    channel: book.channel,
    lengthType: book.lengthType,
    coverChar: book.coverChar,
    coverColor: book.coverColor,
    createdAt: book.createdAt,
    updatedAt: book.updatedAt
  }
}

function opListBooks(params: unknown): unknown {
  requireParams(params)
  return listBooks().map(trimBook)
}

function opGetBook(params: unknown): unknown {
  const bookId = requireBookId(requireParams(params))
  const book = getBook(bookId)
  if (!book) throw new BridgeOpError('NOT_FOUND', '书籍不存在')
  const stats = bookStatsAll()[bookId] ?? { chapters: 0, done: 0, words: 0, progress: 0 }
  return { book: trimBook(book), stats }
}

function opListCategories(params: unknown): unknown {
  requireParams(params)
  return listCategories()
}

function opGetShelfStats(params: unknown): unknown {
  requireParams(params)
  return {
    totalWords: totalWords(),
    todayWords: todayWords(),
    streakDays: streakDays(),
    books: bookStatsAll()
  }
}

function readCoverVariant(value: unknown): 'meta' | 'thumb' | 'original' {
  if (value === undefined) return 'meta'
  if (value === 'meta' || value === 'thumb' || value === 'original') return value
  throw new BridgeOpError('INVALID_PARAMS', "参数 variant 须为 'meta'、'thumb' 或 'original'")
}

function opGetBookCover(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  if (!getBook(bookId)) throw new BridgeOpError('NOT_FOUND', '书籍不存在')
  const variant = readCoverVariant(raw.variant)

  if (variant === 'meta') {
    const meta = getBookCoverMeta(bookId)
    if (!meta) return null
    return { kind: 'meta', ...meta }
  }
  if (variant === 'thumb') {
    const display = getCoverDisplay(bookId)
    if (!display) return null
    return {
      kind: display.kind,
      mime: display.mime,
      bytes: display.bytes,
      dataBase64: display.data.toString('base64')
    }
  }
  const cover = getCover(bookId)
  if (!cover) return null
  return {
    kind: 'original',
    mime: cover.mime,
    bytes: cover.data.byteLength,
    dataBase64: cover.data.toString('base64')
  }
}

/** books 域只读操作处理表。 */
export const BOOKS_READ_HANDLERS: Record<BooksReadOp, OpHandler> = {
  list_books: opListBooks,
  get_book: opGetBook,
  list_categories: opListCategories,
  get_shelf_stats: opGetShelfStats,
  get_book_cover: opGetBookCover
}
