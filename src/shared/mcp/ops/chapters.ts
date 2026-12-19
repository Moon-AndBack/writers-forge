/**
 * MCP 桥接协议 · chapters 域操作参数表（只读 / 写入）。
 *
 * 新增本域操作时只改本文件：参数表与 op 名数组同步维护，
 * `src/shared/mcp/ops/index.ts` 会自动聚合进桥接协议。
 */

/** chapters 域只读操作参数表。 */
export interface ChaptersReadOpParamsMap {
  get_book_structure: { bookId: string }
  read_chapter: { chapterId: number; includeRichJson?: boolean }
  search_chapters: {
    bookId: string
    query: string
    scope: 'book' | 'chapter'
    chapterId?: number
    offset?: number
    limit?: number
  }
  get_volume_delete_impact: { volumeId: number }
  list_chapter_trash: { bookId: string }
  read_deleted_chapter: { chapterId: number }
}

/** chapters 域只读操作名联合。 */
export type ChaptersReadOp = keyof ChaptersReadOpParamsMap

/** chapters 域只读操作名白名单。 */
export const CHAPTERS_READ_OPS = [
  'get_book_structure',
  'read_chapter',
  'search_chapters',
  'get_volume_delete_impact',
  'list_chapter_trash',
  'read_deleted_chapter'
] as const satisfies readonly ChaptersReadOp[]

/** 章节正文段落入参（MCP `write_chapter_content`）：纯文本或带 contentJson 的对象。 */
export type ChapterParagraphInput =
  | string
  | {
      text: string
      contentJson?: string | null
    }

/** chapters 域写操作参数表。 */
export interface ChaptersWriteOpParamsMap {
  create_chapter: {
    bookId: string
    volumeId: number
    title?: string
    status?: 'draft' | 'done'
    isSpecial?: boolean
    specialPrefix?: string | null
    pin?: 'top' | 'bottom'
  }
  rename_chapter: { chapterId: number; title: string; specialPrefix?: string | null }
  set_chapter_status: { chapterId: number; status: 'draft' | 'done' }
  write_chapter_content: {
    chapterId: number
    mode: 'replace' | 'append'
    paragraphs: ChapterParagraphInput[]
  }
  create_volume: {
    bookId: string
    kind?: 'normal' | 'custom' | 'group'
    title?: string
  }
  rename_volume: { volumeId: number; title: string }
  delete_volume: { volumeId: number }
  reorder_volume: { volumeId: number; index: number }
  set_chapter_pin: { chapterId: number; pin: 'top' | 'bottom' }
  delete_chapter: { chapterId: number }
  reorder_chapter: { chapterId: number; index: number }
  move_chapter: { chapterId: number; volumeId: number }
  restore_chapter: { chapterId: number }
  restore_chapter_volume: { volumeId: number }
  purge_chapter: { chapterId: number }
  purge_chapter_volume: { volumeId: number }
  purge_all_deleted_chapters: { bookId: string }
  replace_chapter_text: {
    bookId: string
    chapterId: number
    paragraphIdx: number
    start: number
    end: number
    query: string
    replacement: string
  }
  replace_text_in_chapters: {
    bookId: string
    query: string
    replacement: string
    scope: 'book' | 'chapter'
    chapterId?: number
  }
}

/** chapters 域写操作名联合。 */
export type ChaptersWriteOp = keyof ChaptersWriteOpParamsMap

/** chapters 域写操作名白名单。 */
export const CHAPTERS_WRITE_OPS = [
  'create_chapter',
  'rename_chapter',
  'set_chapter_status',
  'write_chapter_content',
  'create_volume',
  'rename_volume',
  'delete_volume',
  'reorder_volume',
  'set_chapter_pin',
  'delete_chapter',
  'reorder_chapter',
  'move_chapter',
  'restore_chapter',
  'restore_chapter_volume',
  'purge_chapter',
  'purge_chapter_volume',
  'purge_all_deleted_chapters',
  'replace_chapter_text',
  'replace_text_in_chapters'
] as const satisfies readonly ChaptersWriteOp[]
