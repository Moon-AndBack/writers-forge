import { logger } from '../../../logger'
import {
  ensurePlotLineBackfill,
  getPlotSceneContent,
  listPlotLines,
  listPlotScenes
} from '../../../database/plot'
import { listPlotSceneEntities } from '../../../database/plotSceneEntities'
import { listTimelineState } from '../../../services/timelineService'
import type { PlotReadOp } from '../../../../shared/mcp/ops/plot'
import { BridgeOpError } from '../../errors'
import { optionalPositiveInt, requireBookExists, requireBookId, requireParams } from '../shared'
import type { OpHandler } from '../types'

const log = logger.scope('mcp')

function opReadPlot(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  const sceneId = optionalPositiveInt(raw.sceneId, 'sceneId')

  if (sceneId !== undefined) {
    const scene = getPlotSceneContent(sceneId)
    if (!scene) throw new BridgeOpError('NOT_FOUND', '剧情场景不存在')
    // 场景正文查询不带 bookId：借书籍未删场景投影确认归属，避免跨书读取。
    const inBook = listPlotScenes(bookId).some((item) => item.id === sceneId)
    if (!inBook) throw new BridgeOpError('NOT_FOUND', '剧情场景不存在')
    return { scene, entities: listPlotSceneEntities(sceneId) }
  }

  // 与 plot:listLines IPC 同口径：老库剧情线懒回填缺省字段；失败只记日志继续读取。
  try {
    ensurePlotLineBackfill(bookId)
  } catch (error) {
    log.error('read_plot 剧情线回填失败', { bookId, error })
  }
  return { lines: listPlotLines(bookId), scenes: listPlotScenes(bookId) }
}

function opListTimelines(params: unknown): unknown {
  const bookId = requireBookId(requireParams(params))
  requireBookExists(bookId)
  return listTimelineState(bookId)
}

/** plot 域只读操作处理表。 */
export const PLOT_READ_HANDLERS: Record<PlotReadOp, OpHandler> = {
  read_plot: opReadPlot,
  list_timelines: opListTimelines
}
