import { useMemo } from 'react'
import type { BookRefRow, WorldEntityRow } from '../../../../../preload/types/worldEntity'
import { buildWorldGraph } from './worldGraph'
import type { WorldGraph } from './worldGraph'

export interface WorldMapGraphState {
  graph: WorldGraph
}

/**
 * 数据 → 四类关系图：`buildWorldGraph` 按 rows / refs memo。
 *
 * 旧「势力聚簇 + 货架」布局已从本视图退出，节点坐标由共享 `CanvasGraph`
 * 力导向引擎在画布内维护；页面只消费归一后的节点 / 边与统计。
 */
export function useWorldMapGraph(
  rows: readonly WorldEntityRow[],
  refs: readonly BookRefRow[]
): WorldMapGraphState {
  const graph = useMemo(() => buildWorldGraph(rows, refs), [rows, refs])
  return { graph }
}
