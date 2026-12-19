import { createBook, deleteBook, getBook, updateBook } from '../../../database/books'
import { restoreGuideBookIfMissing } from '../../../database/chapterSeed'
import {
  MAX_COVER_CHAR_CHARS,
  MAX_INTRO_CHARS,
  MAX_TITLE_CHARS,
  isCoverColorKey,
  parseCreateInput,
  parseUpdatePatch
} from '../../../validation/bookInput'
import {
  BookCoverServiceError,
  deleteBookCover,
  setBookCover,
  setBookCoverThumb
} from '../../../services/bookCoverService'
import type { BooksWriteOp } from '../../../../shared/mcp/ops/books'
import { BridgeOpError } from '../../errors'
import { requireBookId, requireParams } from '../shared'
import type { OpHandler } from '../types'
import { trimBook } from '../read/books'

/** 书籍可写字段白名单（不暴露 id / words / chapters / progress）。 */
const BOOK_WRITABLE_FIELDS = [
  'title',
  'intro',
  'categories',
  'status',
  'channel',
  'lengthType',
  'coverChar',
  'coverColor'
] as const

function opCreateBook(params: unknown): unknown {
  const raw = requireParams(params)
  if (
    typeof raw.title !== 'string' ||
    raw.title.trim() === '' ||
    raw.title.length > MAX_TITLE_CHARS
  ) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 title 须为非空字符串且不超过 ${MAX_TITLE_CHARS} 字符`
    )
  }
  if (
    raw.intro !== undefined &&
    (typeof raw.intro !== 'string' || raw.intro.length > MAX_INTRO_CHARS)
  ) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 intro 须为不超过 ${MAX_INTRO_CHARS} 字符的字符串`
    )
  }
  if (
    raw.coverChar !== undefined &&
    (typeof raw.coverChar !== 'string' || raw.coverChar.length > MAX_COVER_CHAR_CHARS)
  ) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 coverChar 须为不超过 ${MAX_COVER_CHAR_CHARS} 字符的字符串`
    )
  }
  if (raw.coverColor !== undefined && !isCoverColorKey(raw.coverColor)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 coverColor 须为预设封面色板 key 之一')
  }

  const candidate: Record<string, unknown> = { title: raw.title }
  for (const key of BOOK_WRITABLE_FIELDS) {
    if (key !== 'title' && raw[key] !== undefined) candidate[key] = raw[key]
  }
  const parsed = parseCreateInput(candidate)
  if (!parsed) throw new BridgeOpError('INVALID_PARAMS', '创建书籍参数非法')
  return trimBook(createBook(parsed))
}

function opUpdateBook(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  const candidate: Record<string, unknown> = {}
  for (const key of BOOK_WRITABLE_FIELDS) {
    if (raw[key] !== undefined) candidate[key] = raw[key]
  }
  if (Object.keys(candidate).length === 0) {
    throw new BridgeOpError('INVALID_PARAMS', '至少提供一项要更新的字段')
  }
  if (
    candidate.title !== undefined &&
    (typeof candidate.title !== 'string' ||
      candidate.title.trim() === '' ||
      candidate.title.length > MAX_TITLE_CHARS)
  ) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 title 须为非空字符串且不超过 ${MAX_TITLE_CHARS} 字符`
    )
  }
  if (
    candidate.intro !== undefined &&
    (typeof candidate.intro !== 'string' || candidate.intro.length > MAX_INTRO_CHARS)
  ) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 intro 须为不超过 ${MAX_INTRO_CHARS} 字符的字符串`
    )
  }
  if (
    candidate.coverChar !== undefined &&
    (typeof candidate.coverChar !== 'string' || candidate.coverChar.length > MAX_COVER_CHAR_CHARS)
  ) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 coverChar 须为不超过 ${MAX_COVER_CHAR_CHARS} 字符的字符串`
    )
  }
  if (candidate.coverColor !== undefined && !isCoverColorKey(candidate.coverColor)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 coverColor 须为预设封面色板 key 之一')
  }

  const parsed = parseUpdatePatch(candidate)
  if (!parsed) throw new BridgeOpError('INVALID_PARAMS', '更新书籍参数非法')
  if (!getBook(bookId)) throw new BridgeOpError('NOT_FOUND', '书籍不存在')
  const updated = updateBook(bookId, parsed)
  if (!updated) throw new BridgeOpError('NOT_FOUND', '书籍不存在')
  return trimBook(updated)
}

function opDeleteBook(params: unknown): unknown {
  const bookId = requireBookId(requireParams(params))
  if (!getBook(bookId)) throw new BridgeOpError('NOT_FOUND', '书籍不存在')
  if (!deleteBook(bookId)) throw new BridgeOpError('NOT_FOUND', '书籍不存在')
  return { deleted: true }
}

function opRestoreGuideBook(params: unknown): unknown {
  requireParams(params)
  return restoreGuideBookIfMissing()
}

function coverError(error: unknown): never {
  if (error instanceof BookCoverServiceError) {
    throw new BridgeOpError(error.code, error.message)
  }
  throw error
}

function opSetBookCover(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  try {
    return setBookCover(bookId, raw)
  } catch (error) {
    return coverError(error)
  }
}

function opSetBookCoverThumb(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  try {
    return setBookCoverThumb(bookId, raw)
  } catch (error) {
    return coverError(error)
  }
}

function opDeleteBookCover(params: unknown): unknown {
  const bookId = requireBookId(requireParams(params))
  try {
    return deleteBookCover(bookId)
  } catch (error) {
    return coverError(error)
  }
}

/** books 域写操作处理表。 */
export const BOOKS_WRITE_HANDLERS: Record<BooksWriteOp, OpHandler> = {
  create_book: opCreateBook,
  update_book: opUpdateBook,
  delete_book: opDeleteBook,
  restore_guide_book: opRestoreGuideBook,
  set_book_cover: opSetBookCover,
  set_book_cover_thumb: opSetBookCoverThumb,
  delete_book_cover: opDeleteBookCover
}
