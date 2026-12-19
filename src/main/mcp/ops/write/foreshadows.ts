import { getChapter } from '../../../database/chapters'
import {
  attachForeshadowAnchor,
  createForeshadow,
  deleteForeshadow,
  setForeshadowAbandoned,
  updateForeshadow,
  type ForeshadowAnchor,
  type ForeshadowBodyAnchor,
  type ForeshadowOutlineAnchor
} from '../../../database/foreshadows'
import {
  clearForeshadowBodyAnchor,
  clearForeshadowOutlineAnchor,
  clearForeshadowRecoverAnchor
} from '../../../database/foreshadowsClear'
import { getForeshadow } from '../../../database/foreshadowsQuery'
import { getOutlineItem } from '../../../database/outline'
import {
  ATTACH_ANCHOR_KINDS,
  isStrictForeshadowDescriptionJson,
  sanitizeAnchor,
  sanitizeCreatePayload as sanitizeForeshadowCreatePayload,
  sanitizeUpdatePatch as sanitizeForeshadowUpdatePatch
} from '../../../validation/foreshadowInput'
import { RICH_TEXT_JSON_MAX_CHARS } from '../../../../shared/wordCount'
import type { ThreadsWriteOp } from '../../../../shared/mcp/ops/threads'
import { BridgeOpError } from '../../errors'
import { requireBookExists, requireBookId, requireParams, requirePositiveInt } from '../shared'
import type { OpHandler } from '../types'

/** 伏笔写操作子集。 */
export type ForeshadowWriteOp = Extract<
  ThreadsWriteOp,
  | 'create_foreshadow'
  | 'update_foreshadow'
  | 'attach_foreshadow_anchor'
  | 'clear_foreshadow_anchor'
  | 'set_foreshadow_abandoned'
  | 'delete_foreshadow'
>

const UPDATE_FIELDS = [
  'title',
  'description',
  'descriptionJson',
  'recoveryNote',
  'anchor',
  'anchor2',
  'recoverAnchor'
] as const

/**
 * 锚点目标存活预检：目标章 / 大纲条目须未删除且属于同一本书。
 * 数据层 `normalizeAnchor` 只校验存在性与书域（不校验软删），MCP 提前拦截避免写入软删目标。
 */
function requireLiveAnchorTarget(
  bookId: string,
  anchor: ForeshadowAnchor | null | undefined,
  label: string
): void {
  if (!anchor || anchor.kind === 'none') return
  if (anchor.kind === 'chapter') {
    const chapter = getChapter(anchor.chapterId)
    if (!chapter || chapter.deletedAt !== null || chapter.bookId !== bookId) {
      throw new BridgeOpError('NOT_FOUND', `${label}目标章节不存在、已删除或不属于该书`)
    }
    return
  }
  const item = getOutlineItem(anchor.outlineItemId)
  if (!item || item.deletedAt !== null || item.bookId !== bookId) {
    throw new BridgeOpError('NOT_FOUND', `${label}目标大纲条目不存在、已删除或不属于该书`)
  }
}

/** 映射数据层锚点 / 更新业务异常为固定协议码，绝不透出原始异常文案。 */
function mapForeshadowWriteError(error: unknown): never {
  if (error instanceof Error) {
    if (error.message.includes('已回收的伏笔不可移除埋点')) {
      throw new BridgeOpError('CONFLICT', '已回收的伏笔不可移除埋点，请先清除回收点')
    }
    if (
      error.message.startsWith('updateForeshadow:') ||
      error.message.startsWith('createForeshadow:') ||
      error.message.startsWith('foreshadow:')
    ) {
      throw new BridgeOpError('INVALID_PARAMS', '伏笔参数或锚点目标非法')
    }
  }
  throw error
}

function opCreateForeshadow(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)

  if (typeof raw.title !== 'string' || raw.title.trim() === '') {
    throw new BridgeOpError('INVALID_PARAMS', '参数 title 须为非空字符串')
  }
  if (raw.description !== undefined && typeof raw.description !== 'string') {
    throw new BridgeOpError('INVALID_PARAMS', '参数 description 须为字符串')
  }
  if (
    raw.descriptionJson !== undefined &&
    !isStrictForeshadowDescriptionJson(raw.descriptionJson)
  ) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 descriptionJson 须为合法块级富文本 JSON 串且不超过 ${RICH_TEXT_JSON_MAX_CHARS} 字符`
    )
  }
  if (raw.status !== undefined && raw.status !== 'planted' && raw.status !== 'abandoned') {
    throw new BridgeOpError('INVALID_PARAMS', "参数 status 仅允许 'planted' 或 'abandoned'")
  }

  let anchor: ForeshadowBodyAnchor | undefined
  if (raw.anchor !== undefined) {
    const parsed = sanitizeAnchor(raw.anchor, ['chapter'])
    if (!parsed || parsed.kind !== 'chapter') {
      throw new BridgeOpError(
        'INVALID_PARAMS',
        '参数 anchor 须为正文埋点章节锚点（kind=chapter，chapterId 为正整数）'
      )
    }
    anchor = parsed
  }
  let anchor2: ForeshadowOutlineAnchor | undefined
  if (raw.anchor2 !== undefined) {
    const parsed = sanitizeAnchor(raw.anchor2, ['outline'])
    if (!parsed || parsed.kind !== 'outline') {
      throw new BridgeOpError(
        'INVALID_PARAMS',
        '参数 anchor2 须为大纲埋点条目锚点（kind=outline，outlineItemId 为正整数）'
      )
    }
    anchor2 = parsed
  }

  const candidate: Record<string, unknown> = { title: raw.title }
  if (raw.description !== undefined) candidate.description = raw.description
  if (raw.descriptionJson !== undefined) candidate.descriptionJson = raw.descriptionJson
  if (raw.status !== undefined) candidate.status = raw.status
  if (anchor !== undefined) candidate.anchor = anchor
  if (anchor2 !== undefined) candidate.anchor2 = anchor2

  const payload = sanitizeForeshadowCreatePayload(candidate)
  if (!payload) throw new BridgeOpError('INVALID_PARAMS', '创建伏笔参数非法')
  requireBookExists(bookId)
  requireLiveAnchorTarget(bookId, anchor, '正文埋点')
  requireLiveAnchorTarget(bookId, anchor2, '大纲埋点')
  return createForeshadow(bookId, payload)
}

function opUpdateForeshadow(params: unknown): unknown {
  const raw = requireParams(params)
  const id = requirePositiveInt(raw.id, 'id')

  const candidate: Record<string, unknown> = {}
  for (const field of UPDATE_FIELDS) {
    if (raw[field] !== undefined) candidate[field] = raw[field]
  }
  if (Object.keys(candidate).length === 0) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      '至少提供一项要更新的字段（title / description / descriptionJson / recoveryNote / anchor / anchor2 / recoverAnchor）'
    )
  }
  if (
    candidate.descriptionJson !== undefined &&
    !isStrictForeshadowDescriptionJson(candidate.descriptionJson)
  ) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 descriptionJson 须为合法块级富文本 JSON 串且不超过 ${RICH_TEXT_JSON_MAX_CHARS} 字符`
    )
  }

  const patch = sanitizeForeshadowUpdatePatch(candidate)
  if (!patch || Object.keys(patch).length === 0) {
    throw new BridgeOpError('INVALID_PARAMS', '更新伏笔参数非法')
  }

  const existing = getForeshadow(id)
  if (!existing) throw new BridgeOpError('NOT_FOUND', '伏笔不存在')
  requireLiveAnchorTarget(existing.bookId, patch.anchor, '正文埋点')
  requireLiveAnchorTarget(existing.bookId, patch.anchor2, '大纲埋点')
  requireLiveAnchorTarget(existing.bookId, patch.recoverAnchor, '回收点')

  let updated
  try {
    updated = updateForeshadow(id, patch)
  } catch (error) {
    mapForeshadowWriteError(error)
  }
  if (!updated) throw new BridgeOpError('NOT_FOUND', '伏笔不存在')
  return updated
}

function opAttachForeshadowAnchor(params: unknown): unknown {
  const raw = requireParams(params)
  const id = requirePositiveInt(raw.id, 'id')
  const parsed = sanitizeAnchor(raw.anchor, ATTACH_ANCHOR_KINDS)
  if (!parsed || parsed.kind === 'none') {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      '参数 anchor 须为 chapter（chapterId 为正整数）或 outline（outlineItemId 为正整数）锚点'
    )
  }

  const existing = getForeshadow(id)
  if (!existing) throw new BridgeOpError('NOT_FOUND', '伏笔不存在')
  requireLiveAnchorTarget(existing.bookId, parsed, '埋点')

  let result
  try {
    result = attachForeshadowAnchor(id, parsed)
  } catch (error) {
    mapForeshadowWriteError(error)
  }
  if (!result.ok) {
    if (result.reason === 'notFound') throw new BridgeOpError('NOT_FOUND', '伏笔不存在')
    if (result.reason === 'full') {
      throw new BridgeOpError('CONFLICT', '对应埋点槽已满，无法附加锚点')
    }
    throw new BridgeOpError('INVALID_PARAMS', '锚点参数非法')
  }
  return result
}

function opClearForeshadowAnchor(params: unknown): unknown {
  const raw = requireParams(params)
  const id = requirePositiveInt(raw.id, 'id')
  const slot = raw.slot
  if (slot !== 'body' && slot !== 'outline' && slot !== 'recover') {
    throw new BridgeOpError('INVALID_PARAMS', "参数 slot 须为 'body'、'outline' 或 'recover'")
  }

  if (slot === 'recover') {
    const row = clearForeshadowRecoverAnchor(id)
    if (!row) throw new BridgeOpError('NOT_FOUND', '伏笔不存在')
    return { ok: true, row }
  }

  const result = slot === 'body' ? clearForeshadowBodyAnchor(id) : clearForeshadowOutlineAnchor(id)
  if (!result.ok) {
    if (result.reason === 'notFound') throw new BridgeOpError('NOT_FOUND', '伏笔不存在')
    throw new BridgeOpError('CONFLICT', '已回收的伏笔不可移除埋点，请先清除回收点')
  }
  return result
}

function opSetForeshadowAbandoned(params: unknown): unknown {
  const raw = requireParams(params)
  const id = requirePositiveInt(raw.id, 'id')
  if (typeof raw.abandoned !== 'boolean') {
    throw new BridgeOpError('INVALID_PARAMS', '参数 abandoned 须为布尔值')
  }
  const result = setForeshadowAbandoned(id, raw.abandoned)
  if (!result.ok) {
    if (result.reason === 'notFound') throw new BridgeOpError('NOT_FOUND', '伏笔不存在')
    throw new BridgeOpError('CONFLICT', '已回收的伏笔不可废弃，请先清除回收点')
  }
  return result
}

function opDeleteForeshadow(params: unknown): unknown {
  const id = requirePositiveInt(requireParams(params).id, 'id')
  if (!deleteForeshadow(id)) throw new BridgeOpError('NOT_FOUND', '伏笔不存在')
  return { ok: true }
}

/** 伏笔写操作处理表。 */
export const FORESHADOW_WRITE_HANDLERS: Record<ForeshadowWriteOp, OpHandler> = {
  create_foreshadow: opCreateForeshadow,
  update_foreshadow: opUpdateForeshadow,
  attach_foreshadow_anchor: opAttachForeshadowAnchor,
  clear_foreshadow_anchor: opClearForeshadowAnchor,
  set_foreshadow_abandoned: opSetForeshadowAbandoned,
  delete_foreshadow: opDeleteForeshadow
}
