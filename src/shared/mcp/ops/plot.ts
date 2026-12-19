/**
 * MCP 桥接协议 · plot 域操作参数表（只读 / 写入）。
 *
 * 新增本域操作时只改本文件：参数表与 op 名数组同步维护，
 * `src/shared/mcp/ops/index.ts` 会自动聚合进桥接协议。
 */
import type { PlotLineType } from '../../plot'

/** plot 域只读操作参数表。 */
export interface PlotReadOpParamsMap {
  read_plot: { bookId: string; sceneId?: number }
  list_timelines: { bookId: string }
}

/** plot 域只读操作名联合。 */
export type PlotReadOp = keyof PlotReadOpParamsMap

/** plot 域只读操作名白名单。 */
export const PLOT_READ_OPS = [
  'read_plot',
  'list_timelines'
] as const satisfies readonly PlotReadOp[]

/** plot 域写操作参数表。 */
export interface PlotWriteOpParamsMap {
  create_plot_line: {
    bookId: string
    name?: string
    lineType?: PlotLineType
    lineColor?: string
    timelineId?: string
    defaultOrigin?: string
  }
  update_plot_line: {
    lineId: number
    name?: string
    lineType?: PlotLineType
    lineColor?: string
  }
  delete_plot_line: { lineId: number }
  create_plot_scene: {
    bookId: string
    lineId: number
    timeText?: string
    timeYear?: number | null
    timeDesc?: string
    title?: string
    description?: string
    descriptionJson?: string | null
  }
  update_plot_scene: {
    sceneId: number
    timeText?: string
    timeYear?: number | null
    timeDesc?: string
    title?: string
    description?: string
    descriptionJson?: string | null
  }
  delete_plot_scene: { sceneId: number }
  set_plot_scene_entities: {
    sceneId: number
    rows: Array<{ entityId: number; role?: string; sortOrder?: number }>
  }
  create_timeline: {
    bookId: string
    name: string
    description?: string
    descriptionJson?: string | null
  }
  update_timeline: {
    bookId: string
    timelineId: string
    name?: string
    originName?: string
    description?: string
    descriptionJson?: string | null
  }
  select_timeline: { bookId: string; timelineId: string }
  delete_timeline: { bookId: string; timelineId: string }
}

/** plot 域写操作名联合。 */
export type PlotWriteOp = keyof PlotWriteOpParamsMap

/** plot 域写操作名白名单。 */
export const PLOT_WRITE_OPS = [
  'create_plot_line',
  'update_plot_line',
  'delete_plot_line',
  'create_plot_scene',
  'update_plot_scene',
  'delete_plot_scene',
  'set_plot_scene_entities',
  'create_timeline',
  'update_timeline',
  'select_timeline',
  'delete_timeline'
] as const satisfies readonly PlotWriteOp[]
