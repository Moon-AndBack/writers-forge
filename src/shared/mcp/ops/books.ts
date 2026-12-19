/**
 * MCP 桥接协议 · books 域操作参数表（只读 / 写入）。
 *
 * 新增本域操作时只改本文件：参数表与 op 名数组同步维护，
 * `src/shared/mcp/ops/index.ts` 会自动聚合进桥接协议。
 */

/** books 域只读操作参数表。 */
export interface BooksReadOpParamsMap {
  list_books: Record<string, never>
  get_book: { bookId: string }
  list_categories: Record<string, never>
  get_shelf_stats: Record<string, never>
  get_book_cover: { bookId: string; variant?: 'meta' | 'thumb' | 'original' }
}

/** books 域只读操作名联合。 */
export type BooksReadOp = keyof BooksReadOpParamsMap

/** books 域只读操作名白名单。 */
export const BOOKS_READ_OPS = [
  'list_books',
  'get_book',
  'list_categories',
  'get_shelf_stats',
  'get_book_cover'
] as const satisfies readonly BooksReadOp[]

/** books 域写操作参数表。 */
export interface BooksWriteOpParamsMap {
  create_book: {
    title: string
    intro?: string
    categories?: number[]
    status?: 'writing' | 'done' | 'draft' | 'paused' | 'dropped' | 'revising'
    channel?: 'male' | 'female' | 'publish' | null
    lengthType?: 'long' | 'medium' | 'short' | null
    coverChar?: string
    coverColor?: string
  }
  update_book: {
    bookId: string
    title?: string
    intro?: string
    categories?: number[]
    status?: 'writing' | 'done' | 'draft' | 'paused' | 'dropped' | 'revising'
    channel?: 'male' | 'female' | 'publish' | null
    lengthType?: 'long' | 'medium' | 'short' | null
    coverChar?: string
    coverColor?: string
  }
  delete_book: { bookId: string }
  restore_guide_book: Record<string, never>
  set_book_cover: {
    bookId: string
    mime: string
    dataBase64: string
    thumb?: { mime: string; dataBase64: string }
  }
  set_book_cover_thumb: { bookId: string; mime: string; dataBase64: string }
  delete_book_cover: { bookId: string }
}

/** books 域写操作名联合。 */
export type BooksWriteOp = keyof BooksWriteOpParamsMap

/** books 域写操作名白名单。 */
export const BOOKS_WRITE_OPS = [
  'create_book',
  'update_book',
  'delete_book',
  'restore_guide_book',
  'set_book_cover',
  'set_book_cover_thumb',
  'delete_book_cover'
] as const satisfies readonly BooksWriteOp[]
