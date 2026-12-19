import { listPlotLines } from '../../database/plot'
import { getSetting } from '../../database/settings'
import { parseTimelineList } from '../../database/timeline'
import { timelineActiveKey, timelineListKey } from '../../../shared/timeline'
import { PLOT_LINE_COLORS, PLOT_LINE_TYPES } from '../../../shared/plot'
import type { PlotWriteOp } from '../../../shared/mcp/ops/plot'
import { MAX_BOOK_ID_CHARS } from '../../validation/bookInput'
import {
  clipText,
  formatCount,
  formatLength,
  formatNumber,
  type ConfirmDetailBuilder
} from './shared'

function lineTypeLabel(value: unknown): string {
  if (value === undefined) return '默认（main）'
  return typeof value === 'string' && (PLOT_LINE_TYPES as readonly string[]).includes(value)
    ? value
    : '非法值'
}

function lineColorLabel(value: unknown): string {
  if (value === undefined) return '默认（purple）'
  return typeof value === 'string' && PLOT_LINE_COLORS.some((option) => option.key === value)
    ? value
    : '非法值'
}

function queryableBookId(raw: Record<string, unknown>): string | null {
  return typeof raw.bookId === 'string' &&
    raw.bookId.trim() !== '' &&
    raw.bookId.length <= MAX_BOOK_ID_CHARS
    ? raw.bookId
    : null
}

function queryableTimelineId(raw: Record<string, unknown>): string | null {
  return typeof raw.timelineId === 'string' && raw.timelineId.trim() !== ''
    ? raw.timelineId.trim()
    : null
}

interface TimelineDeleteSummary {
  name: string | null
  active: boolean | null
  refCount: number | null
}

/** 删除时间线确认摘要的只读查询（失败降级 —，不阻断确认流程，也不触发写入）。 */
function lookupTimelineDeleteSummary(raw: Record<string, unknown>): TimelineDeleteSummary {
  const bookId = queryableBookId(raw)
  const timelineId = queryableTimelineId(raw)
  if (bookId === null || timelineId === null) {
    return { name: null, active: null, refCount: null }
  }
  let name: string | null = null
  let active: boolean | null = null
  try {
    const list = parseTimelineList(getSetting(timelineListKey(bookId)))
    const entry = list.find((item) => item.id === timelineId)
    if (entry) name = entry.name
    active = getSetting(timelineActiveKey(bookId)) === timelineId
  } catch {
    // 摘要查询失败降级显示 —，不阻断确认流程。
  }
  let refCount: number | null = null
  try {
    refCount = listPlotLines(bookId).filter((line) => line.timelineId === timelineId).length
  } catch {
    // 摘要查询失败降级显示 —，不阻断确认流程。
  }
  return { name, active, refCount }
}

const buildCreatePlotLine: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    `名称：${raw.name === undefined ? '（空 / 默认空名）' : formatLength(raw.name)}`,
    `类型：${lineTypeLabel(raw.lineType)}`,
    `颜色：${lineColorLabel(raw.lineColor)}`,
    `时间线 id：${raw.timelineId === undefined ? 'default（默认）' : clipText(raw.timelineId, 64)}`,
    `默认起点：${raw.defaultOrigin === undefined ? '（空）' : formatLength(raw.defaultOrigin)}`
  )
}

const buildUpdatePlotLine: ConfirmDetailBuilder = (raw, lines) => {
  const changed: string[] = []
  if (raw.name !== undefined) changed.push(`名称（${formatLength(raw.name)}）`)
  if (raw.lineType !== undefined) changed.push(`类型（${lineTypeLabel(raw.lineType)}）`)
  if (raw.lineColor !== undefined) changed.push(`颜色（${lineColorLabel(raw.lineColor)}）`)
  lines.push(
    `剧情线 id：${formatNumber(raw.lineId)}`,
    `更新字段：${changed.length > 0 ? changed.join('、') : '—'}`,
    '说明：timelineId / defaultOrigin 不可经本工具修改'
  )
}

const buildDeletePlotLine: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `剧情线 id：${formatNumber(raw.lineId)}`,
    '注意：软删除剧情线并级联软删除其下全部未删场景；本域无回收站 / 恢复入口，删除后不可恢复'
  )
}

const buildCreatePlotScene: ConfirmDetailBuilder = (raw, lines) => {
  const timeFields: string[] = []
  if (raw.timeText !== undefined) timeFields.push(`timeText（${formatLength(raw.timeText)}）`)
  if (raw.timeYear !== undefined) {
    timeFields.push(`timeYear（${raw.timeYear === null ? '未定年' : formatNumber(raw.timeYear)}）`)
  }
  if (raw.timeDesc !== undefined) timeFields.push(`timeDesc（${formatLength(raw.timeDesc)}）`)
  let bodyLine: string
  if (raw.descriptionJson !== undefined) {
    bodyLine =
      raw.descriptionJson === null
        ? '正文：富文本 JSON 清空（null）'
        : `正文：富文本 JSON（${formatLength(raw.descriptionJson)}）`
  } else if (raw.description !== undefined) {
    bodyLine = `正文：纯文本（${formatLength(raw.description)}）`
  } else {
    bodyLine = '正文：（空）'
  }
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    `剧情线 id：${formatNumber(raw.lineId)}`,
    `时间字段：${timeFields.length > 0 ? timeFields.join('、') : '未提供（沿用剧情线默认起点）'}`,
    `标题：${raw.title === undefined ? '（空）' : formatLength(raw.title)}`,
    bodyLine
  )
}

const buildUpdatePlotScene: ConfirmDetailBuilder = (raw, lines) => {
  const changed: string[] = []
  if (raw.timeText !== undefined) changed.push(`timeText（${formatLength(raw.timeText)}）`)
  if (raw.timeYear !== undefined) {
    changed.push(`timeYear（${raw.timeYear === null ? '未定年' : formatNumber(raw.timeYear)}）`)
  }
  if (raw.timeDesc !== undefined) changed.push(`timeDesc（${formatLength(raw.timeDesc)}）`)
  if (raw.title !== undefined) changed.push(`标题（${formatLength(raw.title)}）`)
  if (raw.descriptionJson !== undefined) {
    changed.push(
      raw.descriptionJson === null
        ? '正文富文本 JSON（清空）'
        : `正文富文本 JSON（${formatLength(raw.descriptionJson)}，优先并派生 description）`
    )
  }
  if (raw.description !== undefined) {
    changed.push(`正文纯文本（${formatLength(raw.description)}）`)
  }
  lines.push(
    `场景 id：${formatNumber(raw.sceneId)}`,
    `更新字段：${changed.length > 0 ? changed.join('、') : '—'}`
  )
}

const buildDeletePlotScene: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `场景 id：${formatNumber(raw.sceneId)}`,
    '注意：软删除场景；本域无回收站 / 恢复入口，删除后不可恢复'
  )
}

const buildSetPlotSceneEntities: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `场景 id：${formatNumber(raw.sceneId)}`,
    `关联设定：${formatCount(raw.rows)}`,
    '注意：整体替换该场景的关联实体；被过滤的非法 / 跨书 / 已删实体不会生效'
  )
}

const buildCreateTimeline: ConfirmDetailBuilder = (raw, lines) => {
  let descriptionJsonLine: string
  if (raw.descriptionJson === undefined) {
    descriptionJsonLine = '富文本 JSON：未提供'
  } else if (raw.descriptionJson === null) {
    descriptionJsonLine = '富文本 JSON：清空（null）'
  } else {
    descriptionJsonLine = `富文本 JSON：提供（${formatLength(raw.descriptionJson)}）`
  }
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    `名称长度：${formatLength(raw.name)}`,
    `描述：${raw.description === undefined ? '未提供' : formatLength(raw.description)}`,
    descriptionJsonLine,
    '说明：新时间线自动选中；descriptionJson 提供时优先并派生 description，仅 description 时清空 descriptionJson'
  )
}

const buildUpdateTimeline: ConfirmDetailBuilder = (raw, lines) => {
  const changed: string[] = []
  if (raw.name !== undefined) changed.push(`名称（${formatLength(raw.name)}）`)
  if (raw.originName !== undefined) {
    changed.push(`起点标题（${formatLength(raw.originName)}）`)
  }
  if (raw.descriptionJson !== undefined) {
    changed.push(
      raw.descriptionJson === null
        ? '描述富文本 JSON（清空）'
        : `描述富文本 JSON（${formatLength(raw.descriptionJson)}）`
    )
  }
  if (raw.description !== undefined) {
    changed.push(`描述纯文本（${formatLength(raw.description)}）`)
  }
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    `时间线 id：${clipText(raw.timelineId, 64)}`,
    `更新字段：${changed.length > 0 ? changed.join('、') : '—'}`,
    '说明：origin 不可经本工具修改；descriptionJson 优先并派生 description，仅 description 时清空 descriptionJson'
  )
}

const buildSelectTimeline: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    `时间线 id：${clipText(raw.timelineId, 64)}`,
    '说明：切换当前选中时间线（仅写 timeline:active，目标须存在于该书时间线列表）'
  )
}

const buildDeleteTimeline: ConfirmDetailBuilder = (raw, lines) => {
  const summary = lookupTimelineDeleteSummary(raw)
  const nameLine = summary.name === null ? '名称：—' : `名称：${clipText(summary.name, 80)}`
  const activeLine =
    summary.active === null ? '是否当前选中：—' : `是否当前选中：${summary.active ? '是' : '否'}`
  const refLine =
    summary.refCount === null
      ? '未删剧情线引用：—（查询失败或入参非法）'
      : `未删剧情线引用：${summary.refCount} 条`
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    `时间线 id：${clipText(raw.timelineId, 64)}`,
    nameLine,
    activeLine,
    refLine,
    '注意：删除后不可恢复（无回收站）；至少保留一条时间线，仍有未删剧情线引用时拒绝删除；若删除当前选中项则自动切换到剩余第一条'
  )
}

/** plot 域写操作确认摘要构建表。 */
export const PLOT_CONFIRM_DETAIL_BUILDERS: Record<PlotWriteOp, ConfirmDetailBuilder> = {
  create_plot_line: buildCreatePlotLine,
  update_plot_line: buildUpdatePlotLine,
  delete_plot_line: buildDeletePlotLine,
  create_plot_scene: buildCreatePlotScene,
  update_plot_scene: buildUpdatePlotScene,
  delete_plot_scene: buildDeletePlotScene,
  set_plot_scene_entities: buildSetPlotSceneEntities,
  create_timeline: buildCreateTimeline,
  update_timeline: buildUpdateTimeline,
  select_timeline: buildSelectTimeline,
  delete_timeline: buildDeleteTimeline
}
