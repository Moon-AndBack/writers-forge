import type { ForeshadowRow } from '../../../database/foreshadows'
import {
  getForeshadow,
  listForeshadows,
  listForeshadowsByChapter,
  listForeshadowsByOutlineItem,
  listForeshadowsByRecoverAnchorChapter,
  listForeshadowsByRecoverAnchorOutlineItem
} from '../../../database/foreshadowsQuery'
import {
  MAX_INSPIRATION_TAG_CHARS,
  listInspirationTags,
  listInspirations
} from '../../../database/inspirations'
import { deriveForeshadowStatus } from '../../../../shared/foreshadowStatus'
import type { ThreadsReadOp } from '../../../../shared/mcp/ops/threads'
import { BridgeOpError } from '../../errors'
import {
  optionalPositiveInt,
  requireBookExists,
  requireBookId,
  requireParams,
  requirePositiveInt
} from '../shared'
import type { OpHandler } from '../types'

/** 附加只读派生字段 `displayStatus`（不改动原始伏笔行字段）。 */
function withDisplayStatus(
  row: ForeshadowRow
): ForeshadowRow & { displayStatus: ReturnType<typeof deriveForeshadowStatus> } {
  return { ...row, displayStatus: deriveForeshadowStatus(row) }
}

function opListForeshadows(params: unknown): unknown {
  const bookId = requireBookId(requireParams(params))
  return listForeshadows(bookId)
}

function opGetForeshadow(params: unknown): unknown {
  const raw = requireParams(params)
  const id = requirePositiveInt(raw.id, 'id')
  const row = getForeshadow(id)
  if (!row) throw new BridgeOpError('NOT_FOUND', '伏笔不存在')
  return withDisplayStatus(row)
}

function opListForeshadowsByAnchor(params: unknown): unknown {
  const raw = requireParams(params)
  const chapterId = optionalPositiveInt(raw.chapterId, 'chapterId')
  const outlineItemId = optionalPositiveInt(raw.outlineItemId, 'outlineItemId')
  const role = raw.role === undefined ? 'anchor' : raw.role
  if (role !== 'anchor' && role !== 'recover') {
    throw new BridgeOpError('INVALID_PARAMS', "参数 role 仅允许 'anchor' 或 'recover'")
  }
  const category = role

  if (chapterId !== undefined) {
    if (category === 'anchor') {
      return listForeshadowsByChapter(chapterId).map((hit) => ({
        slot: hit.slot,
        row: withDisplayStatus(hit.row)
      }))
    }
    return listForeshadowsByRecoverAnchorChapter(chapterId).map(withDisplayStatus)
  }
  if (outlineItemId !== undefined) {
    if (category === 'anchor') {
      return listForeshadowsByOutlineItem(outlineItemId).map((hit) => ({
        slot: hit.slot,
        row: withDisplayStatus(hit.row)
      }))
    }
    return listForeshadowsByRecoverAnchorOutlineItem(outlineItemId).map(withDisplayStatus)
  }
  throw new BridgeOpError('INVALID_PARAMS', '至少提供 chapterId 或 outlineItemId 之一')
}

function opListInspirationTags(params: unknown): unknown {
  const bookId = requireBookId(requireParams(params))
  requireBookExists(bookId)
  return listInspirationTags(bookId)
}

function opListInspirations(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)

  let tag: string | undefined
  if (raw.tag !== undefined) {
    if (typeof raw.tag !== 'string') {
      throw new BridgeOpError('INVALID_PARAMS', '参数 tag 须为字符串')
    }
    const trimmed = raw.tag.trim()
    if (trimmed.length > MAX_INSPIRATION_TAG_CHARS) {
      throw new BridgeOpError(
        'INVALID_PARAMS',
        `参数 tag 长度不能超过 ${MAX_INSPIRATION_TAG_CHARS} 字符`
      )
    }
    if (trimmed !== '') tag = trimmed
  }
  return listInspirations(bookId, tag)
}

/** threads 域（伏笔 + 灵感）只读操作处理表。 */
export const THREADS_READ_HANDLERS: Record<ThreadsReadOp, OpHandler> = {
  list_foreshadows: opListForeshadows,
  list_inspirations: opListInspirations,
  get_foreshadow: opGetForeshadow,
  list_foreshadows_by_anchor: opListForeshadowsByAnchor,
  list_inspiration_tags: opListInspirationTags
}
