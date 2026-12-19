import { getBook } from '../database/books'
import { deleteCover, setCover, setCoverThumb } from '../database/covers'
import type { CoverThumbInput } from '../database/covers'
import { isImageMime, isThumbMime, MAX_IMAGE_BYTES, MAX_THUMB_BYTES } from '../database/images'
import { logger } from '../logger'
import { BRIDGE_FRAME_MAX_BYTES } from '../../shared/mcp/bridgeProtocol'
import { decodeBase64Strict } from '../validation/base64Input'

/**
 * 书籍封面写操作服务（MCP `set_book_cover` / `set_book_cover_thumb` / `delete_book_cover` 共用）。
 *
 * 职责：帧安全预检 → 目标书存在性预检 → MIME 白名单 / 严格 Base64 解码 / 字节上限校验 →
 * 调用数据层写入。不信任任何上游入参；错误以 `BookCoverServiceError` 抛出安全文案，
 * 由 MCP handler 映射为 `BridgeOpError` 错误码。不记录 base64 或图片二进制内容。
 */

/** 主进程日志 scope。 */
const log = logger.scope('mcp')

/** 帧大小预检预留余量（容纳 token / op / 响应帧包装等开销）。 */
const FRAME_RESERVE_BYTES = 4 * 1024

/** 合法 Base64 文本长度上限（由字节上限反推，解码前快速拒绝超大字符串）。 */
const MAX_COVER_BASE64_CHARS = Math.ceil(MAX_IMAGE_BYTES / 3) * 4
const MAX_THUMB_BASE64_CHARS = Math.ceil(MAX_THUMB_BYTES / 3) * 4

/** 封面服务对外错误码（与桥接协议错误码子集对齐）。 */
export type BookCoverServiceErrorCode = 'FRAME_TOO_LARGE' | 'INVALID_PARAMS' | 'NOT_FOUND'

/** 封面服务业务错误：携带安全错误码与中文文案，不暴露内部路径 / SQLite 细节。 */
export class BookCoverServiceError extends Error {
  readonly code: BookCoverServiceErrorCode

  constructor(code: BookCoverServiceErrorCode, message: string) {
    super(message)
    this.name = 'BookCoverServiceError'
    this.code = code
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 请求参数帧安全预检：序列化后的字节数须不超过桥接帧上限（留安全余量）。 */
function assertFrameSize(params: Record<string, unknown>): void {
  let serialized: string
  try {
    serialized = JSON.stringify(params)
  } catch {
    throw new BookCoverServiceError('INVALID_PARAMS', '参数非法')
  }
  if (Buffer.byteLength(serialized, 'utf8') > BRIDGE_FRAME_MAX_BYTES - FRAME_RESERVE_BYTES) {
    throw new BookCoverServiceError('FRAME_TOO_LARGE', '请求参数超出大小上限')
  }
}

/** 目标书存在性预检（不存在 → NOT_FOUND，安全文案）。 */
function assertBookExists(bookId: string): void {
  if (!getBook(bookId)) {
    throw new BookCoverServiceError('NOT_FOUND', '书籍不存在')
  }
}

/** 解析并校验封面原图（mime 白名单 + 严格 Base64 + 字节上限）。 */
function readCoverImage(params: Record<string, unknown>): { mime: string; data: Buffer } {
  const mime = params.mime
  if (!isImageMime(mime)) {
    throw new BookCoverServiceError(
      'INVALID_PARAMS',
      '参数 mime 不在白名单内（仅支持 image/png、image/jpeg、image/webp、image/gif）'
    )
  }
  const base64 = params.dataBase64
  if (typeof base64 !== 'string') {
    throw new BookCoverServiceError('INVALID_PARAMS', '参数 dataBase64 须为字符串')
  }
  if (base64.length > MAX_COVER_BASE64_CHARS) {
    throw new BookCoverServiceError('INVALID_PARAMS', `封面超过 ${MAX_IMAGE_BYTES} 字节上限`)
  }
  const data = decodeBase64Strict(base64)
  if (!data) {
    throw new BookCoverServiceError(
      'INVALID_PARAMS',
      '参数 dataBase64 非法（须为非空标准 base64，不接受空白、data URL 或路径）'
    )
  }
  if (data.byteLength > MAX_IMAGE_BYTES) {
    throw new BookCoverServiceError('INVALID_PARAMS', `封面超过 ${MAX_IMAGE_BYTES} 字节上限`)
  }
  return { mime, data }
}

/** 解析并校验缩略图（webp / png + 严格 Base64 + 512 KiB 上限）；未提供返回 undefined。 */
function readCoverThumbInput(params: Record<string, unknown>): CoverThumbInput | undefined {
  const thumb = params.thumb
  if (thumb === undefined) return undefined
  if (!isRecord(thumb)) {
    throw new BookCoverServiceError('INVALID_PARAMS', '参数 thumb 须为 { mime, dataBase64 } 对象')
  }
  const mime = thumb.mime
  if (!isThumbMime(mime)) {
    throw new BookCoverServiceError(
      'INVALID_PARAMS',
      '缩略图 mime 不在白名单内（仅支持 image/webp、image/png）'
    )
  }
  const base64 = thumb.dataBase64
  if (typeof base64 !== 'string') {
    throw new BookCoverServiceError('INVALID_PARAMS', '参数 thumb.dataBase64 须为字符串')
  }
  if (base64.length > MAX_THUMB_BASE64_CHARS) {
    throw new BookCoverServiceError('INVALID_PARAMS', `缩略图超过 ${MAX_THUMB_BYTES} 字节上限`)
  }
  const data = decodeBase64Strict(base64)
  if (!data) {
    throw new BookCoverServiceError(
      'INVALID_PARAMS',
      '参数 thumb.dataBase64 非法（须为非空标准 base64，不接受空白、data URL 或路径）'
    )
  }
  if (data.byteLength > MAX_THUMB_BYTES) {
    throw new BookCoverServiceError('INVALID_PARAMS', `缩略图超过 ${MAX_THUMB_BYTES} 字节上限`)
  }
  return { mime, data }
}

/** 写入 / 覆盖封面原图（可选同事务写入缩略图；不传 thumb 会删除旧缩略图）。 */
export function setBookCover(
  bookId: string,
  params: Record<string, unknown>
): { ok: true; mime: string; bytes: number; thumbBytes?: number } {
  assertFrameSize(params)
  assertBookExists(bookId)
  const cover = readCoverImage(params)
  const thumb = readCoverThumbInput(params)
  try {
    setCover(bookId, cover.mime, cover.data, thumb)
  } catch (error) {
    log.error('bookCoverService: setCover 失败', {
      bookId,
      mime: cover.mime,
      bytes: cover.data.byteLength,
      thumbBytes: thumb?.data.byteLength,
      error
    })
    throw error
  }
  return {
    ok: true,
    mime: cover.mime,
    bytes: cover.data.byteLength,
    ...(thumb ? { thumbBytes: thumb.data.byteLength } : {})
  }
}

/** 回填封面缩略图（`INSERT OR IGNORE` 幂等，不覆盖已有缩略图）。 */
export function setBookCoverThumb(
  bookId: string,
  params: Record<string, unknown>
): { written: boolean } {
  assertFrameSize(params)
  assertBookExists(bookId)
  const mime = params.mime
  if (!isThumbMime(mime)) {
    throw new BookCoverServiceError(
      'INVALID_PARAMS',
      '缩略图 mime 不在白名单内（仅支持 image/webp、image/png）'
    )
  }
  const base64 = params.dataBase64
  if (typeof base64 !== 'string') {
    throw new BookCoverServiceError('INVALID_PARAMS', '参数 dataBase64 须为字符串')
  }
  if (base64.length > MAX_THUMB_BASE64_CHARS) {
    throw new BookCoverServiceError('INVALID_PARAMS', `缩略图超过 ${MAX_THUMB_BYTES} 字节上限`)
  }
  const data = decodeBase64Strict(base64)
  if (!data) {
    throw new BookCoverServiceError(
      'INVALID_PARAMS',
      '参数 dataBase64 非法（须为非空标准 base64，不接受空白、data URL 或路径）'
    )
  }
  if (data.byteLength > MAX_THUMB_BYTES) {
    throw new BookCoverServiceError('INVALID_PARAMS', `缩略图超过 ${MAX_THUMB_BYTES} 字节上限`)
  }
  let written: boolean
  try {
    written = setCoverThumb(bookId, { mime, data })
  } catch (error) {
    log.error('bookCoverService: setCoverThumb 失败', {
      bookId,
      mime,
      bytes: data.byteLength,
      error
    })
    throw error
  }
  return { written }
}

/** 删除封面原图与缩略图（永久，返回是否命中）。 */
export function deleteBookCover(bookId: string): { deleted: boolean } {
  assertBookExists(bookId)
  try {
    return { deleted: deleteCover(bookId) }
  } catch (error) {
    log.error('bookCoverService: deleteCover 失败', { bookId, error })
    throw error
  }
}
