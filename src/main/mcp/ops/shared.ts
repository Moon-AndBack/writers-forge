import { getBook } from '../../database/books'
import { getChapter } from '../../database/chapters'
import { BridgeOpError } from '../errors'

/**
 * 桥接操作通用入参校验 helper（主进程独立校验，不信任 MCP 侧 zod）。
 * 各业务域只读 / 写入 handler 共用，错误码与安全文案保持统一口径。
 */

/** `books.id` 长度上限（与 ipc/plot.ts、ipc/inspirations.ts 的 MAX_BOOK_ID_CHARS 对齐）。 */
export const MAX_BOOK_ID_CHARS = 200

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function requireParams(params: unknown): Record<string, unknown> {
  if (!isRecord(params)) throw new BridgeOpError('INVALID_PARAMS', '参数必须为对象')
  return params
}

export function requireBookId(params: Record<string, unknown>): string {
  const value = params.bookId
  if (typeof value !== 'string' || value.trim() === '' || value.length > MAX_BOOK_ID_CHARS) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 bookId 非法')
  }
  return value
}

export function requirePositiveInt(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new BridgeOpError('INVALID_PARAMS', `参数 ${field} 须为正整数`)
  }
  return value
}

export function optionalPositiveInt(value: unknown, field: string): number | undefined {
  if (value === undefined) return undefined
  return requirePositiveInt(value, field)
}

export function optionalBoolean(value: unknown, field: string): boolean | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'boolean')
    throw new BridgeOpError('INVALID_PARAMS', `参数 ${field} 须为布尔值`)
  return value
}

export function requireBookExists(bookId: string): void {
  if (!getBook(bookId)) throw new BridgeOpError('NOT_FOUND', '书籍不存在')
}

export function requireLiveChapter(chapterId: number): NonNullable<ReturnType<typeof getChapter>> {
  const chapter = getChapter(chapterId)
  if (!chapter) throw new BridgeOpError('NOT_FOUND', '章节不存在')
  if (chapter.deletedAt !== null) throw new BridgeOpError('CHAPTER_DELETED', '章节位于回收站中')
  return chapter
}

/** 是否为 better-sqlite3 已知约束异常（唯一 / 检查 / 外键）；不向调用方透出原始错误信息。 */
export function isSqliteConstraintError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const code = (error as { code?: unknown }).code
  return typeof code === 'string' && code.startsWith('SQLITE_CONSTRAINT')
}
