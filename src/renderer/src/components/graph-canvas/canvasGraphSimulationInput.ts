/**
 * CanvasGraph 模拟输入构建：节点定义 + 主题实测尺寸 → 模拟节点。
 */
import type { CanvasGraphNodeVisual } from './canvasGraphGeometry'
import type { CanvasGraphSimulationNode } from './canvasGraphSimulationTypes'

/** 由节点定义与主题尺寸构建模拟输入（供 hook 复用）。 */
export function toSimulationNodes(
  nodes: readonly {
    id: number
    type: string
    parentId?: number | null
  }[],
  visuals: ReadonlyMap<number, CanvasGraphNodeVisual | undefined>
): CanvasGraphSimulationNode[] {
  const result: CanvasGraphSimulationNode[] = []
  for (const node of nodes) {
    const visual = visuals.get(node.id)
    if (visual === undefined) continue
    result.push({
      id: node.id,
      type: node.type,
      parentId: node.parentId,
      shape: visual.shape,
      width: visual.width,
      height: visual.height
    })
  }
  return result
}
