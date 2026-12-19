import {
  createTimeline,
  deleteTimeline,
  selectTimeline,
  updateTimeline,
  type UpdateTimelinePatch
} from '../../../services/timelineService'
import {
  parseTimelineCreateName,
  parseTimelineDescription,
  parseTimelineId,
  parseTimelineOriginName,
  parseTimelineUpdateName
} from '../../../validation/timelineInput'
import {
  MAX_TIMELINE_ID_CHARS,
  MAX_TIMELINE_NAME_CHARS,
  MAX_TIMELINE_ORIGIN_NAME_CHARS
} from '../../../../shared/timeline'
import type { PlotWriteOp } from '../../../../shared/mcp/ops/plot'
import { BridgeOpError } from '../../errors'
import { requireBookExists, requireBookId, requireParams } from '../shared'
import type { OpHandler } from '../types'

/** plot 域时间线写操作子集。 */
export type PlotTimelineWriteOp = Extract<
  PlotWriteOp,
  'create_timeline' | 'update_timeline' | 'select_timeline' | 'delete_timeline'
>

function requireTimelineId(value: unknown): string {
  const timelineId = parseTimelineId(value)
  if (timelineId === null) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 timelineId 须为非空字符串且不超过 ${MAX_TIMELINE_ID_CHARS} 字符`
    )
  }
  return timelineId
}

function opCreateTimeline(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  const name = parseTimelineCreateName(raw.name)
  if (name === null) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 name 须为非空字符串且不超过 ${MAX_TIMELINE_NAME_CHARS} 字符`
    )
  }
  const description = parseTimelineDescription(raw)
  if (description.kind === 'invalid') {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      '时间线描述参数非法（类型 / 长度 / 富文本 JSON 校验失败）'
    )
  }
  requireBookExists(bookId)
  const result = createTimeline(bookId, {
    name,
    description: description.kind === 'ok' ? description.description : '',
    descriptionJson: description.kind === 'ok' ? description.descriptionJson : ''
  })
  if (!result.ok) {
    throw new BridgeOpError('INVALID_PARAMS', '时间线列表总大小超出上限')
  }
  return { timeline: result.timeline, activeId: result.activeId }
}

function opUpdateTimeline(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  const timelineId = requireTimelineId(raw.timelineId)

  const hasName = raw.name !== undefined
  const hasOriginName = raw.originName !== undefined
  const hasDescription = raw.description !== undefined || raw.descriptionJson !== undefined
  if (!hasName && !hasOriginName && !hasDescription) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      '至少提供一项要更新的字段（name / originName / description / descriptionJson）'
    )
  }

  const patch: UpdateTimelinePatch = {}
  if (hasName) {
    const name = parseTimelineUpdateName(raw.name)
    if (name === null) {
      throw new BridgeOpError(
        'INVALID_PARAMS',
        `参数 name 须为不超过 ${MAX_TIMELINE_NAME_CHARS} 字符的字符串`
      )
    }
    patch.name = name
  }
  if (hasOriginName) {
    const originName = parseTimelineOriginName(raw.originName)
    if (originName === null) {
      throw new BridgeOpError(
        'INVALID_PARAMS',
        `参数 originName 须为不超过 ${MAX_TIMELINE_ORIGIN_NAME_CHARS} 字符的字符串`
      )
    }
    patch.originName = originName
  }
  const description = parseTimelineDescription(raw)
  if (description.kind === 'invalid') {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      '时间线描述参数非法（类型 / 长度 / 富文本 JSON 校验失败）'
    )
  }
  if (description.kind === 'ok') {
    patch.description = description.description
    patch.descriptionJson = description.descriptionJson
  }

  requireBookExists(bookId)
  const result = updateTimeline(bookId, timelineId, patch)
  if (!result.ok) {
    if (result.reason === 'not_found') {
      throw new BridgeOpError('NOT_FOUND', '时间线不存在')
    }
    throw new BridgeOpError('INVALID_PARAMS', '时间线列表总大小超出上限')
  }
  return result.timeline
}

function opSelectTimeline(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  const timelineId = requireTimelineId(raw.timelineId)
  requireBookExists(bookId)
  const result = selectTimeline(bookId, timelineId)
  if (!result.ok) throw new BridgeOpError('NOT_FOUND', '时间线不存在')
  return { activeId: result.activeId }
}

function opDeleteTimeline(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  const timelineId = requireTimelineId(raw.timelineId)
  requireBookExists(bookId)
  const result = deleteTimeline(bookId, timelineId)
  if (!result.ok) {
    if (result.reason === 'not_found') throw new BridgeOpError('NOT_FOUND', '时间线不存在')
    if (result.reason === 'last') {
      throw new BridgeOpError('CONFLICT', '至少保留一条时间线，无法删除最后一条')
    }
    if (result.reason === 'referenced') {
      throw new BridgeOpError('CONFLICT', '该时间线下仍有未删除剧情线，无法删除')
    }
    throw new BridgeOpError('INVALID_PARAMS', '时间线列表总大小超出上限')
  }
  return { ok: true, activeId: result.activeId }
}

/** plot 域时间线写操作处理表。 */
export const PLOT_TIMELINE_WRITE_HANDLERS: Record<PlotTimelineWriteOp, OpHandler> = {
  create_timeline: opCreateTimeline,
  update_timeline: opUpdateTimeline,
  select_timeline: opSelectTimeline,
  delete_timeline: opDeleteTimeline
}
