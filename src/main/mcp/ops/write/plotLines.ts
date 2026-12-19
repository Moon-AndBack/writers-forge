import { getDb } from '../../../database/index'
import { createPlotLine, deletePlotLine, updatePlotLine } from '../../../database/plot'
import { listTimelineState } from '../../../services/timelineService'
import {
  MAX_ORIGIN_CHARS,
  MAX_TIMELINE_ID_CHARS,
  MAX_TITLE_CHARS,
  isPlotLineColor,
  isPlotLineType,
  sanitizeLineOptions,
  sanitizeLinePatch
} from '../../../validation/plotInput'
import type { PlotWriteOp } from '../../../../shared/mcp/ops/plot'
import { BridgeOpError } from '../../errors'
import { requireBookExists, requireBookId, requireParams, requirePositiveInt } from '../shared'
import type { OpHandler } from '../types'

/** plot 线写操作子集。 */
export type PlotLineWriteOp = Extract<
  PlotWriteOp,
  'create_plot_line' | 'update_plot_line' | 'delete_plot_line'
>

/** 预检剧情线存在且未软删（数据层 updatePlotLine 不按 deleted_at 过滤，须先校验）。 */
function requireLivePlotLine(lineId: number): void {
  const row = getDb()
    .prepare('SELECT 1 AS live FROM plot_lines WHERE id = ? AND deleted_at IS NULL')
    .get(lineId) as { live: number } | undefined
  if (!row) throw new BridgeOpError('NOT_FOUND', '剧情线不存在或已删除')
}

function opCreatePlotLine(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)

  if (
    raw.name !== undefined &&
    (typeof raw.name !== 'string' || raw.name.length > MAX_TITLE_CHARS)
  ) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 name 须为不超过 ${MAX_TITLE_CHARS} 字符的字符串`
    )
  }
  if (raw.lineType !== undefined && !isPlotLineType(raw.lineType)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 lineType 须为合法剧情线类型枚举值')
  }
  if (raw.lineColor !== undefined && !isPlotLineColor(raw.lineColor)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 lineColor 须为预设剧情线颜色 key 之一')
  }
  if (
    raw.defaultOrigin !== undefined &&
    (typeof raw.defaultOrigin !== 'string' || raw.defaultOrigin.length > MAX_ORIGIN_CHARS)
  ) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 defaultOrigin 须为不超过 ${MAX_ORIGIN_CHARS} 字符的字符串`
    )
  }

  let timelineId: string | undefined
  if (raw.timelineId !== undefined) {
    if (
      typeof raw.timelineId !== 'string' ||
      raw.timelineId.length > MAX_TIMELINE_ID_CHARS ||
      raw.timelineId.trim() === ''
    ) {
      throw new BridgeOpError(
        'INVALID_PARAMS',
        `参数 timelineId 须为非空字符串且不超过 ${MAX_TIMELINE_ID_CHARS} 字符`
      )
    }
    timelineId = raw.timelineId.trim()
  }

  requireBookExists(bookId)
  if (timelineId !== undefined) {
    const { timelines } = listTimelineState(bookId)
    if (!timelines.some((entry) => entry.id === timelineId)) {
      throw new BridgeOpError('INVALID_PARAMS', '参数 timelineId 不存在于该书时间线列表')
    }
  }

  const candidate: Record<string, unknown> = {}
  if (raw.lineType !== undefined) candidate.lineType = raw.lineType
  if (raw.lineColor !== undefined) candidate.lineColor = raw.lineColor
  if (timelineId !== undefined) candidate.timelineId = timelineId
  if (raw.defaultOrigin !== undefined) candidate.defaultOrigin = raw.defaultOrigin
  const options = sanitizeLineOptions(candidate)
  if (options === undefined || options === null) {
    throw new BridgeOpError('INVALID_PARAMS', '创建剧情线参数非法')
  }
  const name = typeof raw.name === 'string' ? raw.name : undefined
  return createPlotLine(bookId, name, options)
}

function opUpdatePlotLine(params: unknown): unknown {
  const raw = requireParams(params)
  const lineId = requirePositiveInt(raw.lineId, 'lineId')

  const hasName = raw.name !== undefined
  const hasLineType = raw.lineType !== undefined
  const hasLineColor = raw.lineColor !== undefined
  if (!hasName && !hasLineType && !hasLineColor) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      '至少提供一项要更新的字段（name / lineType / lineColor）'
    )
  }
  if (hasName && (typeof raw.name !== 'string' || raw.name.length > MAX_TITLE_CHARS)) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 name 须为不超过 ${MAX_TITLE_CHARS} 字符的字符串`
    )
  }
  if (hasLineType && !isPlotLineType(raw.lineType)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 lineType 须为合法剧情线类型枚举值')
  }
  if (hasLineColor && !isPlotLineColor(raw.lineColor)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 lineColor 须为预设剧情线颜色 key 之一')
  }

  const candidate: Record<string, unknown> = {}
  if (hasName) candidate.name = raw.name
  if (hasLineType) candidate.lineType = raw.lineType
  if (hasLineColor) candidate.lineColor = raw.lineColor
  const patch = sanitizeLinePatch(candidate)
  if (patch === undefined || patch === null) {
    throw new BridgeOpError('INVALID_PARAMS', '更新剧情线参数非法')
  }

  requireLivePlotLine(lineId)
  const updated = updatePlotLine(lineId, patch)
  if (!updated) throw new BridgeOpError('NOT_FOUND', '剧情线不存在或已删除')
  return updated
}

function opDeletePlotLine(params: unknown): unknown {
  const lineId = requirePositiveInt(requireParams(params).lineId, 'lineId')
  const ok = deletePlotLine(lineId)
  if (!ok) throw new BridgeOpError('NOT_FOUND', '剧情线不存在或已删除')
  return { ok: true }
}

/** plot 线写操作处理表。 */
export const PLOT_LINE_WRITE_HANDLERS: Record<PlotLineWriteOp, OpHandler> = {
  create_plot_line: opCreatePlotLine,
  update_plot_line: opUpdatePlotLine,
  delete_plot_line: opDeletePlotLine
}
