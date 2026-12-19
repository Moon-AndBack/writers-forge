import { handleTrusted } from './trustedSender'
import { logger } from '../logger'
import { createBook, deleteBook, getBook, listBooks, updateBook } from '../database/books'
import { restoreGuideBookIfMissing } from '../database/chapterSeed'
import { deleteCover, getCover, getCoverDisplay, setCover, setCoverThumb } from '../database/covers'
import type { CoverThumbInput } from '../database/covers'
import { isImageMime, isThumbMime, MAX_IMAGE_BYTES, MAX_THUMB_BYTES } from '../database/images'
import { isRecord, parseCreateInput, parseUpdatePatch } from '../validation/bookInput'
import { createSanitizedIpcError } from './sanitizedError'

/** 书籍域日志 scope。 */
const log = logger.scope('books')

/** 入参脱敏摘要：仅记录字段名 / 类型 / 长度，绝不记录字段值内容（对照 `ipc/settings.ts`）。 */
function summarizeCreateInput(input: unknown): Record<string, unknown> {
  if (!isRecord(input)) {
    return {
      inputType: typeof input,
      inputLength: typeof input === 'string' ? input.length : null
    }
  }
  const keys = Object.keys(input)
  const fields = keys.slice(0, 20).map((key) => {
    const value = input[key]
    const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value
    const length =
      typeof value === 'string' || Array.isArray(value)
        ? value.length
        : value instanceof ArrayBuffer || ArrayBuffer.isView(value)
          ? value.byteLength
          : null
    return { name: key, type, length }
  })
  return { fieldCount: keys.length, fields }
}

/** 封面二进制入参 → Buffer；支持 ArrayBuffer 与任意 TypedArray / DataView。 */
function toBuffer(data: unknown): Buffer | null {
  if (data instanceof ArrayBuffer) return Buffer.from(data)
  if (ArrayBuffer.isView(data)) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength)
  }
  return null
}

/** 封面缩略图入参 → `CoverThumbInput`；非法返回 null（mime webp / png、≤ 512 KB）。 */
function readCoverThumb(input: unknown): CoverThumbInput | null {
  if (!isRecord(input) || !isThumbMime(input.mime)) return null
  const data = toBuffer(input.data)
  if (!data || data.byteLength === 0 || data.byteLength > MAX_THUMB_BYTES) return null
  return { mime: input.mime, data }
}

/** 书籍域 IPC：通道前缀 `books:` / `books:cover:`。 */
export function registerBooksIpc(): void {
  handleTrusted('books:list', () => listBooks())

  handleTrusted('books:get', (_event, id: unknown) => {
    if (typeof id !== 'string') return null
    return getBook(id)
  })

  handleTrusted('books:create', (_event, input: unknown) => {
    const parsed = parseCreateInput(input)
    if (!parsed) {
      log.warn('books:create 入参非法', summarizeCreateInput(input))
      return null
    }
    try {
      const created = createBook(parsed)
      log.debug('books:create 成功', { id: created.id })
      return created
    } catch (error) {
      log.error('books:create 失败', { title: parsed.title, error })
      throw createSanitizedIpcError()
    }
  })

  handleTrusted('books:update', (_event, id: unknown, patch: unknown) => {
    if (typeof id !== 'string') return null
    const parsed = parseUpdatePatch(patch)
    if (!parsed) {
      log.warn('books:update 入参非法', { id, keys: Object.keys((patch as object) ?? {}) })
      return null
    }
    try {
      const updated = updateBook(id, parsed)
      if (updated) log.debug('books:update 成功', { id })
      else log.warn('books:update 未命中', { id })
      return updated
    } catch (error) {
      log.error('books:update 失败', { id, error })
      throw createSanitizedIpcError()
    }
  })

  handleTrusted('books:delete', (_event, id: unknown) => {
    if (typeof id !== 'string') return false
    try {
      const ok = deleteBook(id)
      if (ok) log.info('books:delete 成功', { id })
      else log.warn('books:delete 未命中', { id })
      return ok
    } catch (error) {
      log.error('books:delete 失败', { id, error })
      throw createSanitizedIpcError()
    }
  })

  // 恢复教学书（幂等）：书行已存在时不重复灌入，返回 { restored: false }。
  handleTrusted('books:restoreGuide', () => {
    try {
      const result = restoreGuideBookIfMissing()
      log.info('books:restoreGuide 完成', result)
      return result
    } catch (error) {
      log.error('books:restoreGuide 失败', { error })
      throw createSanitizedIpcError()
    }
  })

  handleTrusted('books:cover:get', (_event, bookId: unknown) => {
    if (typeof bookId !== 'string') return null
    const cover = getCover(bookId)
    if (!cover) return null
    // 转为 Uint8Array 以便 structured clone 跨 IPC 传输（Buffer 亦然，此处显式统一）。
    return { mime: cover.mime, data: new Uint8Array(cover.data) }
  })

  handleTrusted('books:cover:getDisplay', (_event, bookId: unknown) => {
    if (typeof bookId !== 'string') return null
    const display = getCoverDisplay(bookId)
    if (!display) return null
    // 有缩略图返回缩略图，否则回退原图；`kind` 供渲染层判断是否回填。
    return { ...display, data: new Uint8Array(display.data) }
  })

  handleTrusted(
    'books:cover:set',
    (_event, bookId: unknown, mime: unknown, data: unknown, thumb: unknown) => {
      if (typeof bookId !== 'string' || bookId === '') return false
      if (!isImageMime(mime)) {
        log.warn('books:cover:set mime 不在白名单内', { bookId, mime })
        return false
      }
      const buffer = toBuffer(data)
      if (!buffer || buffer.byteLength === 0) {
        log.warn('books:cover:set 封面数据非法', { bookId, mime })
        return false
      }
      if (buffer.byteLength > MAX_IMAGE_BYTES) {
        log.warn('books:cover:set 封面超过体积上限', {
          bookId,
          mime,
          bytes: buffer.byteLength,
          limit: MAX_IMAGE_BYTES
        })
        return false
      }
      const thumbInput = thumb === undefined ? undefined : readCoverThumb(thumb)
      if (thumbInput === null) {
        log.warn('books:cover:set 缩略图非法', { bookId, mime })
        return false
      }
      if (!getBook(bookId)) {
        log.warn('books:cover:set 目标书籍不存在', { bookId })
        return false
      }
      try {
        setCover(bookId, mime, buffer, thumbInput)
        // 仅记录长度，不记录二进制内容。
        log.debug('books:cover:set 成功', {
          bookId,
          mime,
          bytes: buffer.byteLength,
          thumbBytes: thumbInput?.data.byteLength
        })
        return true
      } catch (error) {
        log.error('books:cover:set 失败', { bookId, mime, bytes: buffer.byteLength, error })
        throw createSanitizedIpcError()
      }
    }
  )

  handleTrusted('books:cover:setThumb', (_event, bookId: unknown, thumb: unknown) => {
    if (typeof bookId !== 'string' || bookId === '') return false
    const parsed = readCoverThumb(thumb)
    if (!parsed) {
      log.warn('books:cover:setThumb 缩略图非法', { bookId })
      return false
    }
    try {
      const ok = setCoverThumb(bookId, parsed)
      if (ok) log.debug('books:cover:setThumb 成功', { bookId, bytes: parsed.data.byteLength })
      else log.debug('books:cover:setThumb 已存在，跳过', { bookId })
      return ok
    } catch (error) {
      log.error('books:cover:setThumb 失败', { bookId, bytes: parsed.data.byteLength, error })
      throw createSanitizedIpcError()
    }
  })

  handleTrusted('books:cover:delete', (_event, bookId: unknown) => {
    if (typeof bookId !== 'string') return false
    try {
      const ok = deleteCover(bookId)
      if (ok) log.debug('books:cover:delete 成功', { bookId })
      else log.warn('books:cover:delete 未命中', { bookId })
      return ok
    } catch (error) {
      log.error('books:cover:delete 失败', { bookId, error })
      throw createSanitizedIpcError()
    }
  })
}
