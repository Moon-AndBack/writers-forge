import { handleTrusted } from './trustedSender'
import { logger } from '../logger'
import {
  MAX_INSPIRATION_TAG_CHARS,
  createInspiration,
  deleteInspiration,
  listInspirationTags,
  listInspirations,
  updateInspiration
} from '../database/inspirations'
import { createSanitizedIpcError } from './sanitizedError'
import {
  MAX_BOOK_ID_CHARS,
  isPositiveInt,
  sanitizeCreatePayload,
  sanitizeUpdatePatch
} from '../validation/inspirationInput'

/** 灵感域日志 scope。 */
const log = logger.scope('inspiration')

/** 写操作包装：执行数据库写并统一记录成功（debug）/ 失败（error）；失败抛脱敏异常。 */
function runWrite<T>(channel: string, context: Record<string, unknown>, fn: () => T): T {
  try {
    const result = fn()
    log.debug(`${channel} 完成`, context)
    return result
  } catch (error) {
    log.error(`${channel} 失败`, { ...context, error })
    throw createSanitizedIpcError()
  }
}

/**
 * 灵感域 IPC：通道前缀 `inspiration:`。
 *
 * 通道 → 入参 / 出参（非法入参回退安全默认，不抛异常；数据层失败记录日志后抛固定脱敏错误）：
 * - inspiration:list   (bookId: string, tag?: string) → InspirationRow[]
 *   （`updated_at DESC, id DESC`；`tag` 非空时只返回带该标签的条目，
 *    非法 / 超长标签回空数组）
 * - inspiration:tags   (bookId: string)               → string[]（去重标签，供筛选）
 * - inspiration:create (bookId: string, payload?: { title?, content?, contentJson?, tags? })
 *                                                     → InspirationRow | null
 * - inspiration:update (id: number, patch?: { title?, content?, contentJson?, tags? })
 *                                                     → InspirationRow | null
 * - inspiration:delete (id: number)                  → boolean（永久删除）
 *
 * 标签约束：最多 20 个、单个最长 40 字符（去空白 / 去重 / 截断在数据层统一执行）；
 * 标题超长截断到 200 字符，纯文本正文超 5 万字符 / 富文本 JSON 超 20 万字符整包拒绝。
 */
export function registerInspirationsIpc(): void {
  handleTrusted('inspiration:list', (_event, bookId: unknown, tag: unknown) => {
    if (typeof bookId !== 'string' || bookId === '' || bookId.length > MAX_BOOK_ID_CHARS) return []
    const filter = typeof tag === 'string' ? tag.trim() : ''
    // 非空但超长 / 非字符串的标签视为非法入参：回空数组而非退回全量列表。
    if (filter !== '' && filter.length > MAX_INSPIRATION_TAG_CHARS) return []
    return listInspirations(bookId, filter === '' ? undefined : filter)
  })

  handleTrusted('inspiration:tags', (_event, bookId: unknown) => {
    if (typeof bookId !== 'string' || bookId === '' || bookId.length > MAX_BOOK_ID_CHARS) return []
    return listInspirationTags(bookId)
  })

  handleTrusted('inspiration:create', (_event, bookId: unknown, payload: unknown) => {
    if (typeof bookId !== 'string' || bookId === '' || bookId.length > MAX_BOOK_ID_CHARS) {
      return null
    }
    const parsed = sanitizeCreatePayload(payload)
    if (parsed === undefined) {
      log.warn('inspiration:create 入参消毒失败回 null', { bookId })
      return null
    }
    return runWrite('inspiration:create', { bookId }, () => createInspiration(bookId, parsed))
  })

  handleTrusted('inspiration:update', (_event, id: unknown, patch: unknown) => {
    if (!isPositiveInt(id)) return null
    const parsed = sanitizeUpdatePatch(patch)
    if (parsed === undefined) {
      log.warn('inspiration:update 入参消毒失败回 null', { id })
      return null
    }
    return runWrite('inspiration:update', { id }, () => updateInspiration(id, parsed))
  })

  handleTrusted('inspiration:delete', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('inspiration:delete', { id }, () => deleteInspiration(id))
  })
}
