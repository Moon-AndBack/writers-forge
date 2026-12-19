import {
  MAX_INSPIRATION_TAGS,
  createInspiration,
  deleteInspiration,
  updateInspiration
} from '../../../database/inspirations'
import {
  MAX_INSPIRATION_CONTENT_CHARS,
  isStrictInspirationContentJson,
  sanitizeCreatePayload as sanitizeInspirationCreatePayload,
  sanitizeUpdatePatch as sanitizeInspirationUpdatePatch
} from '../../../validation/inspirationInput'
import { RICH_TEXT_JSON_MAX_CHARS } from '../../../../shared/wordCount'
import type { ThreadsWriteOp } from '../../../../shared/mcp/ops/threads'
import { BridgeOpError } from '../../errors'
import { requireBookExists, requireBookId, requireParams, requirePositiveInt } from '../shared'
import type { OpHandler } from '../types'

/** 灵感写操作子集。 */
export type InspirationWriteOp = Extract<
  ThreadsWriteOp,
  'create_inspiration' | 'update_inspiration' | 'delete_inspiration'
>

const INSPIRATION_UPDATE_FIELDS = ['title', 'content', 'contentJson', 'tags'] as const

function assertStrictContentJson(value: unknown): void {
  if (value === undefined) return
  if (!isStrictInspirationContentJson(value)) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 contentJson 须为合法块级富文本 JSON 串且不超过 ${RICH_TEXT_JSON_MAX_CHARS} 字符`
    )
  }
}

function opCreateInspiration(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  assertStrictContentJson(raw.contentJson)

  const candidate: Record<string, unknown> = {}
  if (raw.title !== undefined) candidate.title = raw.title
  if (raw.content !== undefined) candidate.content = raw.content
  if (raw.contentJson !== undefined) candidate.contentJson = raw.contentJson
  if (raw.tags !== undefined) candidate.tags = raw.tags
  const payload = sanitizeInspirationCreatePayload(candidate)
  if (!payload) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `创建灵感参数非法（title 须为字符串；content ≤ ${MAX_INSPIRATION_CONTENT_CHARS} 字符；contentJson 须为合法块级富文本 JSON 且 ≤ ${RICH_TEXT_JSON_MAX_CHARS} 字符；tags 须为最多 ${MAX_INSPIRATION_TAGS} 个字符串）`
    )
  }
  requireBookExists(bookId)
  return createInspiration(bookId, payload)
}

function opUpdateInspiration(params: unknown): unknown {
  const raw = requireParams(params)
  const id = requirePositiveInt(raw.id, 'id')

  const candidate: Record<string, unknown> = {}
  for (const field of INSPIRATION_UPDATE_FIELDS) {
    if (raw[field] !== undefined) candidate[field] = raw[field]
  }
  if (Object.keys(candidate).length === 0) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      '至少提供一项要更新的字段（title / content / contentJson / tags）'
    )
  }
  if (
    candidate.content !== undefined &&
    (typeof candidate.content !== 'string' ||
      candidate.content.length > MAX_INSPIRATION_CONTENT_CHARS)
  ) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 content 须为不超过 ${MAX_INSPIRATION_CONTENT_CHARS} 字符的字符串`
    )
  }
  assertStrictContentJson(candidate.contentJson)
  if (candidate.tags !== undefined) {
    if (
      !Array.isArray(candidate.tags) ||
      candidate.tags.length > MAX_INSPIRATION_TAGS ||
      candidate.tags.some((tag) => typeof tag !== 'string')
    ) {
      throw new BridgeOpError(
        'INVALID_PARAMS',
        `参数 tags 须为字符串数组且最多 ${MAX_INSPIRATION_TAGS} 个`
      )
    }
  }

  const patch = sanitizeInspirationUpdatePatch(candidate)
  if (!patch || Object.keys(patch).length === 0) {
    throw new BridgeOpError('INVALID_PARAMS', '更新灵感参数非法')
  }
  const updated = updateInspiration(id, patch)
  if (!updated) throw new BridgeOpError('NOT_FOUND', '灵感不存在')
  return updated
}

function opDeleteInspiration(params: unknown): unknown {
  const id = requirePositiveInt(requireParams(params).id, 'id')
  if (!deleteInspiration(id)) throw new BridgeOpError('NOT_FOUND', '灵感不存在')
  return { ok: true }
}

/** 灵感写操作处理表。 */
export const INSPIRATION_WRITE_HANDLERS: Record<InspirationWriteOp, OpHandler> = {
  create_inspiration: opCreateInspiration,
  update_inspiration: opUpdateInspiration,
  delete_inspiration: opDeleteInspiration
}
