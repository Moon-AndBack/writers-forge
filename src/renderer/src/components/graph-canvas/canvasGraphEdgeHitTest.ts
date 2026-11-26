/**
 * CanvasGraph 边命中测试：对渲染层实际使用的路由后二次贝塞尔布局做 9 点采样，
 * 取屏幕距离阈值内最近的一条边。指针落在标签 chip 上时只允许命中该标签所属边，
 * 避免隔着标签误命中下面的其他边；节点焦点 / 选中节点的关联边优先于同等距离的普通边。
 *
 * 纯计算，不依赖 React / DOM；阈值按相机 scale 换算为世界坐标，保证不同缩放下
 * 的热区都接近 5 屏幕像素。
 */
import type { CanvasGraphEdge } from './canvasGraphModel'
import { canvasGraphQuadraticPoint } from './canvasGraphGeometry'
import type { CanvasGraphEdgeLayout, CanvasGraphPoint } from './canvasGraphGeometry'
import type { CanvasGraphLabelRect } from './canvasGraphEdgeLabels'

/** 屏幕坐标热区半径（px）。 */
export const CANVAS_GRAPH_EDGE_HIT_SCREEN = 5

/** 二次贝塞尔采样点数；8 段折线足以覆盖长曲线，逐帧只处理命中检测。 */
const EDGE_HIT_SAMPLE_COUNT = 9

/** 已绘制标签的矩形 + 所属边；指针在矩形内时只允许命中该边。 */
export interface CanvasGraphEdgeLabelHitRect extends CanvasGraphLabelRect {
  edgeId: number
}

export interface CanvasGraphEdgeHitParams {
  edges: readonly CanvasGraphEdge[]
  layouts: ReadonlyMap<number, CanvasGraphEdgeLayout>
  labelRects: readonly CanvasGraphEdgeLabelHitRect[]
  /** 节点焦点 / 选中节点的关联边；同等命中距离下优先。 */
  focusEdgeIds?: ReadonlySet<number>
  pointX: number
  pointY: number
  scale: number
  /** 屏幕热区半径，默认 {@link CANVAS_GRAPH_EDGE_HIT_SCREEN}。 */
  screenThreshold?: number
}

function pointInRect(rect: CanvasGraphLabelRect, x: number, y: number): boolean {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
}

function distanceToSegment(
  pointX: number,
  pointY: number,
  startX: number,
  startY: number,
  endX: number,
  endY: number
): number {
  const dx = endX - startX
  const dy = endY - startY
  const lengthSquared = dx * dx + dy * dy
  if (lengthSquared < 0.000001) return Math.hypot(pointX - startX, pointY - startY)
  const projection = ((pointX - startX) * dx + (pointY - startY) * dy) / lengthSquared
  const t = Math.min(1, Math.max(0, projection))
  return Math.hypot(pointX - (startX + dx * t), pointY - (startY + dy * t))
}

function distanceToCurve(layout: CanvasGraphEdgeLayout, pointX: number, pointY: number): number {
  let previous = layout.start
  let nearest = Number.POSITIVE_INFINITY
  for (let index = 1; index < EDGE_HIT_SAMPLE_COUNT; index += 1) {
    const current = canvasGraphQuadraticPoint(
      layout.start,
      layout.control,
      layout.end,
      index / (EDGE_HIT_SAMPLE_COUNT - 1)
    )
    nearest = Math.min(
      nearest,
      distanceToSegment(pointX, pointY, previous.x, previous.y, current.x, current.y)
    )
    previous = current
  }
  return nearest
}

/**
 * 命中最近的一条边。返回 `null` 表示点在所有边热区之外。
 * 同一优先级内按距离取最近；焦点边只要进入热区就压过普通边。
 */
export function hitTestCanvasGraphEdge(params: CanvasGraphEdgeHitParams): CanvasGraphEdge | null {
  const threshold =
    (params.screenThreshold ?? CANVAS_GRAPH_EDGE_HIT_SCREEN) / Math.max(params.scale, 0.0001)
  const point: CanvasGraphPoint = { x: params.pointX, y: params.pointY }
  // 指针落在标签 chip 上时只保留该标签所属边，避免隔着标签命中下面的其他边。
  let labelEdgeId: number | null = null
  for (const rect of params.labelRects) {
    if (pointInRect(rect, point.x, point.y)) {
      labelEdgeId = rect.edgeId
      break
    }
  }

  let best: CanvasGraphEdge | null = null
  let bestDistance = Number.POSITIVE_INFINITY
  let bestFocused = false
  for (const edge of params.edges) {
    const layout = params.layouts.get(edge.id)
    if (layout === undefined) continue
    if (labelEdgeId !== null && edge.id !== labelEdgeId) continue
    const distance = distanceToCurve(layout, point.x, point.y)
    if (distance > threshold) continue
    const focused = params.focusEdgeIds?.has(edge.id) === true
    if (focused && !bestFocused) {
      best = edge
      bestDistance = distance
      bestFocused = true
      continue
    }
    if (focused !== bestFocused) continue
    if (distance < bestDistance) {
      best = edge
      bestDistance = distance
    }
  }
  return best
}
