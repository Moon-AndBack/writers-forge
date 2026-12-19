import type { PlotWriteOp } from '../../../../shared/mcp/ops/plot'
import type { OpHandler } from '../types'
import { PLOT_LINE_WRITE_HANDLERS } from './plotLines'
import { PLOT_SCENE_WRITE_HANDLERS } from './plotScenes'
import { PLOT_TIMELINE_WRITE_HANDLERS } from './plotTimeline'

/** plot 域写操作处理表（剧情线 / 场景 / 时间线子模块合并）。 */
export const PLOT_WRITE_HANDLERS: Record<PlotWriteOp, OpHandler> = {
  ...PLOT_LINE_WRITE_HANDLERS,
  ...PLOT_SCENE_WRITE_HANDLERS,
  ...PLOT_TIMELINE_WRITE_HANDLERS
}
