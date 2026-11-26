/**
 * CanvasGraph 模拟的碰撞分离与包围盒计算（纯函数，无 React / DOM）。
 *
 * 圆节点保持圆碰撞，圆与非圆混合或双方均为非圆时退化为 AABB 最小平移向量；
 * fixed 节点不参与碰撞；pinned 节点不可移动，由对方承担全部位移。包围盒按是否
 * 包含 fixed 节点分档，供主图 fit 与「主图 + 未连线托盘」内容包围盒分别取用。
 */
import type { CanvasGraphNodeShape } from './canvasGraphModel'
import type { CanvasGraphBounds } from './canvasGraphGeometry'

export interface CanvasGraphCollisionNode {
  id: number
  shape: CanvasGraphNodeShape
  width: number
  height: number
  radius: number
  x: number
  y: number
  fixed: boolean
  pinned: boolean
}

function separateCircleNodes(
  a: CanvasGraphCollisionNode,
  b: CanvasGraphCollisionNode,
  padding: number
): void {
  let dx = b.x - a.x
  let dy = b.y - a.y
  let distance = Math.hypot(dx, dy)
  const minimum = a.radius + b.radius + padding
  if (distance >= minimum) return
  if (distance < 0.0001) {
    const angle = ((a.id * 29 + b.id * 13) % 360) * (Math.PI / 180)
    dx = Math.cos(angle)
    dy = Math.sin(angle)
    distance = 1
  }
  const overlap = minimum - distance
  const unitX = dx / distance
  const unitY = dy / distance
  if (a.pinned) {
    b.x += unitX * overlap
    b.y += unitY * overlap
    return
  }
  if (b.pinned) {
    a.x -= unitX * overlap
    a.y -= unitY * overlap
    return
  }
  a.x -= unitX * overlap * 0.5
  a.y -= unitY * overlap * 0.5
  b.x += unitX * overlap * 0.5
  b.y += unitY * overlap * 0.5
}

/** 非圆节点用 AABB 最小平移向量分离，避免宽卡按外接圆过度占位。 */
function separateBoxNodes(
  a: CanvasGraphCollisionNode,
  b: CanvasGraphCollisionNode,
  padding: number
): void {
  const halfWidth = a.width / 2 + padding / 2
  const halfHeight = a.height / 2 + padding / 2
  const otherHalfWidth = b.width / 2 + padding / 2
  const otherHalfHeight = b.height / 2 + padding / 2
  const dx = b.x - a.x
  const dy = b.y - a.y
  const overlapX = halfWidth + otherHalfWidth - Math.abs(dx)
  const overlapY = halfHeight + otherHalfHeight - Math.abs(dy)
  if (overlapX <= 0 || overlapY <= 0) return

  if (overlapX < overlapY) {
    const direction = dx < 0 ? -1 : 1
    if (a.pinned) {
      b.x += overlapX * direction
      return
    }
    if (b.pinned) {
      a.x -= overlapX * direction
      return
    }
    const shift = (overlapX / 2) * direction
    a.x -= shift
    b.x += shift
    return
  }
  const direction = dy < 0 ? -1 : 1
  if (a.pinned) {
    b.y += overlapY * direction
    return
  }
  if (b.pinned) {
    a.y -= overlapY * direction
    return
  }
  const shift = (overlapY / 2) * direction
  a.y -= shift
  b.y += shift
}

export function separateCanvasGraphNodePair(
  a: CanvasGraphCollisionNode,
  b: CanvasGraphCollisionNode,
  padding: number
): void {
  if (a.pinned && b.pinned) return
  if (a.shape === 'circle' && b.shape === 'circle') {
    separateCircleNodes(a, b, padding)
    return
  }
  separateBoxNodes(a, b, padding)
}

/** 全量两两分离；任一节点 fixed 时整对跳过。 */
export function separateCanvasGraphNodePairs(
  nodes: readonly CanvasGraphCollisionNode[],
  padding: number
): void {
  for (let first = 0; first < nodes.length; first += 1) {
    const a = nodes[first]
    if (a.fixed) continue
    for (let second = first + 1; second < nodes.length; second += 1) {
      const b = nodes[second]
      if (b.fixed) continue
      separateCanvasGraphNodePair(a, b, padding)
    }
  }
}

/** 节点包围盒；`includeFixed = false` 时只统计非 fixed 的主图节点。 */
export function computeCanvasGraphNodeBounds(
  nodes: readonly Pick<CanvasGraphCollisionNode, 'x' | 'y' | 'width' | 'height' | 'fixed'>[],
  includeFixed: boolean
): CanvasGraphBounds | null {
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  let count = 0
  for (const node of nodes) {
    if (!includeFixed && node.fixed) continue
    count += 1
    minX = Math.min(minX, node.x - node.width / 2)
    minY = Math.min(minY, node.y - node.height / 2)
    maxX = Math.max(maxX, node.x + node.width / 2)
    maxY = Math.max(maxY, node.y + node.height / 2)
  }
  return count === 0 ? null : { minX, minY, maxX, maxY }
}
