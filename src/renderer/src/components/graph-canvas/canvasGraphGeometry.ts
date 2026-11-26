/**
 * CanvasGraph 几何层：四类形状的 Path2D、命中测试、从中心指向目标的边缘交点、
 * 二次贝塞尔边布局与箭头、同源近共线边扇出偏移、边标签避让落位。纯计算 / Canvas
 * 路径，无 React 依赖。
 *
 * 所有形状路径以 (0, 0) 为中心构建，绘制时由调用方 `translate` 到节点坐标；
 * 同一 shape + 尺寸的 Path2D 会被缓存，避免每帧重建。
 */
import type { CanvasGraphEdge, CanvasGraphNodeShape } from './canvasGraphModel'

export interface CanvasGraphPoint {
  x: number
  y: number
}

/** 以中心点定位的节点盒。 */
export interface CanvasGraphNodeBox {
  x: number
  y: number
  width: number
  height: number
}

/** 形状 + 实测尺寸（由主题令牌决定，模拟 / 渲染 / 命中测试共用）。 */
export interface CanvasGraphNodeVisual {
  shape: CanvasGraphNodeShape
  width: number
  height: number
}

export interface CanvasGraphBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/** 折叠徽标半径（世界坐标）；徽标圆心由形状决定。 */
export const CANVAS_GRAPH_BADGE_RADIUS = 10

/** 边曲线总偏移上限（世界坐标）：平行边基础偏移 + 绕行 + 扇出之和。 */
export const CANVAS_GRAPH_MAX_CURVE_OFFSET = 64

export function clampCanvasGraphCurveOffset(offset: number): number {
  return Math.max(-CANVAS_GRAPH_MAX_CURVE_OFFSET, Math.min(CANVAS_GRAPH_MAX_CURVE_OFFSET, offset))
}

const ROUND_RECT_RADIUS = 12
const PATH_CACHE = new Map<string, Path2D>()

/** 六边形（含物品六边形）/ 菱形 / 矩形的多边形顶点（相对中心）。 */
function shapePoints(
  shape: CanvasGraphNodeShape,
  width: number,
  height: number
): CanvasGraphPoint[] {
  const halfWidth = width / 2
  const halfHeight = height / 2
  if (shape === 'hexagon' || shape === 'itemHexagon') {
    const inset = Math.min(halfWidth, halfHeight)
    return [
      { x: -halfWidth, y: 0 },
      { x: -halfWidth + inset, y: -halfHeight },
      { x: halfWidth - inset, y: -halfHeight },
      { x: halfWidth, y: 0 },
      { x: halfWidth - inset, y: halfHeight },
      { x: -halfWidth + inset, y: halfHeight }
    ]
  }
  if (shape === 'diamond') {
    return [
      { x: 0, y: -halfHeight },
      { x: halfWidth, y: 0 },
      { x: 0, y: halfHeight },
      { x: -halfWidth, y: 0 }
    ]
  }
  return [
    { x: -halfWidth, y: -halfHeight },
    { x: halfWidth, y: -halfHeight },
    { x: halfWidth, y: halfHeight },
    { x: -halfWidth, y: halfHeight }
  ]
}

/** 以中心为原点的形状 Path2D（缓存）。 */
export function canvasGraphNodePath(
  shape: CanvasGraphNodeShape,
  width: number,
  height: number
): Path2D {
  const key = `${shape}:${width}:${height}`
  const cached = PATH_CACHE.get(key)
  if (cached !== undefined) return cached

  const path = new Path2D()
  if (shape === 'circle') {
    path.arc(0, 0, Math.min(width, height) / 2, 0, Math.PI * 2)
  } else if (shape === 'roundRect') {
    const radius = Math.min(ROUND_RECT_RADIUS, width / 2, height / 2)
    const left = -width / 2
    const top = -height / 2
    const right = width / 2
    const bottom = height / 2
    path.moveTo(left + radius, top)
    path.lineTo(right - radius, top)
    path.quadraticCurveTo(right, top, right, top + radius)
    path.lineTo(right, bottom - radius)
    path.quadraticCurveTo(right, bottom, right - radius, bottom)
    path.lineTo(left + radius, bottom)
    path.quadraticCurveTo(left, bottom, left, bottom - radius)
    path.lineTo(left, top + radius)
    path.quadraticCurveTo(left, top, left + radius, top)
    path.closePath()
  } else {
    const points = shapePoints(shape, width, height)
    path.moveTo(points[0].x, points[0].y)
    for (let index = 1; index < points.length; index += 1) {
      path.lineTo(points[index].x, points[index].y)
    }
    path.closePath()
  }

  PATH_CACHE.set(key, path)
  return path
}

function pointInPolygon(point: CanvasGraphPoint, polygon: readonly CanvasGraphPoint[]): boolean {
  let inside = false
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const currentPoint = polygon[index]
    const previousPoint = polygon[previous]
    const intersects =
      currentPoint.y > point.y !== previousPoint.y > point.y &&
      point.x <
        ((previousPoint.x - currentPoint.x) * (point.y - currentPoint.y)) /
          (previousPoint.y - currentPoint.y) +
          currentPoint.x
    if (intersects) inside = !inside
  }
  return inside
}

/** 世界坐标命中测试（盒为节点中心与尺寸）。 */
export function hitTestCanvasGraphNode(
  shape: CanvasGraphNodeShape,
  box: CanvasGraphNodeBox,
  pointX: number,
  pointY: number
): boolean {
  const dx = pointX - box.x
  const dy = pointY - box.y
  if (shape === 'circle') {
    const radius = Math.min(box.width, box.height) / 2
    return dx * dx + dy * dy <= radius * radius
  }
  if (shape === 'diamond') {
    return Math.abs(dx) / (box.width / 2) + Math.abs(dy) / (box.height / 2) <= 1
  }
  if (shape === 'roundRect') {
    const radius = Math.min(ROUND_RECT_RADIUS, box.width / 2, box.height / 2)
    const innerX = Math.abs(dx) - (box.width / 2 - radius)
    const innerY = Math.abs(dy) - (box.height / 2 - radius)
    const outside = Math.hypot(Math.max(innerX, 0), Math.max(innerY, 0))
    const inside = Math.min(Math.max(innerX, innerY), 0)
    return outside + inside - radius <= 0
  }
  return pointInPolygon({ x: dx, y: dy }, shapePoints(shape, box.width, box.height))
}

/** 从节点中心沿 `toward` 方向与形状边缘的交点（世界坐标）。 */
export function canvasGraphNodeBoundaryPoint(
  shape: CanvasGraphNodeShape,
  box: CanvasGraphNodeBox,
  toward: CanvasGraphPoint
): CanvasGraphPoint {
  const dx = toward.x - box.x
  const dy = toward.y - box.y
  const length = Math.hypot(dx, dy)
  if (length < 0.0001) return { x: box.x, y: box.y }

  if (shape === 'circle') {
    const radius = Math.min(box.width, box.height) / 2
    return { x: box.x + (dx / length) * radius, y: box.y + (dy / length) * radius }
  }

  const unitX = dx / length
  const unitY = dy / length
  const points = shapePoints(shape, box.width, box.height)
  let nearest = length
  for (let index = 0; index < points.length; index += 1) {
    const start = points[index]
    const end = points[(index + 1) % points.length]
    const edgeX = end.x - start.x
    const edgeY = end.y - start.y
    const denominator = unitX * edgeY - unitY * edgeX
    if (Math.abs(denominator) < 0.000001) continue
    const offsetX = start.x
    const offsetY = start.y
    const t = (offsetX * edgeY - offsetY * edgeX) / denominator
    const s = (offsetX * unitY - offsetY * unitX) / denominator
    if (t > 0.0001 && s >= -0.0001 && s <= 1.0001 && t < nearest) nearest = t
  }
  return { x: box.x + unitX * nearest, y: box.y + unitY * nearest }
}

/** 折叠徽标圆心（世界坐标）：按形状贴在右上边缘。 */
export function canvasGraphBadgeCenter(
  shape: CanvasGraphNodeShape,
  box: CanvasGraphNodeBox
): CanvasGraphPoint {
  if (shape === 'circle') {
    return { x: box.x + box.width * 0.3, y: box.y - box.height * 0.3 }
  }
  if (shape === 'diamond') {
    return { x: box.x + box.width * 0.32, y: box.y - box.height * 0.34 }
  }
  if (shape === 'hexagon' || shape === 'itemHexagon') {
    return { x: box.x + box.width * 0.3, y: box.y - box.height * 0.34 }
  }
  return {
    x: box.x + box.width / 2 - 6,
    y: box.y - box.height / 2 + 6
  }
}

/** 命中折叠徽标（含 2px 热区外扩）。 */
export function hitTestCanvasGraphBadge(
  shape: CanvasGraphNodeShape,
  box: CanvasGraphNodeBox,
  pointX: number,
  pointY: number
): boolean {
  const center = canvasGraphBadgeCenter(shape, box)
  const radius = CANVAS_GRAPH_BADGE_RADIUS + 2
  return Math.hypot(pointX - center.x, pointY - center.y) <= radius
}

/** 二次贝塞尔边布局。`curveOffset` 为 0 时退化为直线。 */
export interface CanvasGraphEdgeLayout {
  start: CanvasGraphPoint
  control: CanvasGraphPoint
  end: CanvasGraphPoint
  label: CanvasGraphPoint
  arrowAngle: number
}

export function computeCanvasGraphEdgeLayout(
  fromShape: CanvasGraphNodeShape,
  fromBox: CanvasGraphNodeBox,
  toShape: CanvasGraphNodeShape,
  toBox: CanvasGraphNodeBox,
  curveOffset: number
): CanvasGraphEdgeLayout {
  const dx = toBox.x - fromBox.x
  const dy = toBox.y - fromBox.y
  const length = Math.hypot(dx, dy)
  if (length < 0.0001) {
    const center = { x: fromBox.x, y: fromBox.y }
    return { start: center, control: center, end: center, label: center, arrowAngle: 0 }
  }

  const normalX = -dy / length
  const normalY = dx / length
  const control = {
    x: (fromBox.x + toBox.x) / 2 + normalX * curveOffset * 2,
    y: (fromBox.y + toBox.y) / 2 + normalY * curveOffset * 2
  }
  const start = canvasGraphNodeBoundaryPoint(fromShape, fromBox, control)
  const end = canvasGraphNodeBoundaryPoint(toShape, toBox, control)
  const label = canvasGraphQuadraticPoint(start, control, end, 0.5)
  const arrowAngle = Math.atan2(end.y - control.y, end.x - control.x)
  return { start, control, end, label, arrowAngle }
}

/** 二次贝塞尔曲线上 t（0–1）处的点；标签沿曲线换位时复用。 */
export function canvasGraphQuadraticPoint(
  start: CanvasGraphPoint,
  control: CanvasGraphPoint,
  end: CanvasGraphPoint,
  t: number
): CanvasGraphPoint {
  const inverse = 1 - t
  return {
    x: inverse * inverse * start.x + 2 * inverse * t * control.x + t * t * end.x,
    y: inverse * inverse * start.y + 2 * inverse * t * control.y + t * t * end.y
  }
}

/** 在边的终点绘制实心箭头（使用当前 fillStyle）。 */
export function drawCanvasGraphArrow(
  ctx: CanvasRenderingContext2D,
  tip: CanvasGraphPoint,
  angle: number,
  size: number,
  halfWidth = size * 0.45
): void {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const baseX = tip.x - cos * size
  const baseY = tip.y - sin * size
  ctx.beginPath()
  ctx.moveTo(tip.x, tip.y)
  ctx.lineTo(baseX - sin * halfWidth, baseY + cos * halfWidth)
  ctx.lineTo(baseX + sin * halfWidth, baseY - cos * halfWidth)
  ctx.closePath()
  ctx.fill()
}

const FAN_ANGLE_EPSILON = 0.1
const FAN_CLUSTER_SPAN = 0.35
const FAN_GAP_SCREEN = 10
const FAN_GAP_MIN = 6
/** 低缩放最多 50 世界单位：0.2x 时约 10 屏幕 px，仍保持可辨间距。 */
const FAN_GAP_MAX = 50
const FAN_EDGE_LIMIT = 500
const TWO_PI = Math.PI * 2

interface FanEntry {
  edgeId: number
  angle: number
}

interface FanChoice {
  offset: number
  weight: number
}

function normalizeFanAngle(angle: number): number {
  const wrapped = angle % TWO_PI
  return wrapped < 0 ? wrapped + TWO_PI : wrapped
}

/** 按最大间隔旋转并展开角度，跨 ±π 的同簇边不再被分支边界拆开。 */
function orderFanEntries(entries: FanEntry[]): FanEntry[] {
  if (entries.length < 2) return entries
  let largestGap = -1
  let rotateAt = 0
  for (let index = 0; index < entries.length; index += 1) {
    const current = entries[index]
    const next = entries[(index + 1) % entries.length]
    const gap = normalizeFanAngle(next.angle - current.angle)
    if (gap > largestGap) {
      largestGap = gap
      rotateAt = (index + 1) % entries.length
    }
  }
  const rotated = entries.slice(rotateAt).concat(entries.slice(0, rotateAt))
  let previous = rotated[0].angle
  for (let index = 1; index < rotated.length; index += 1) {
    while (rotated[index].angle < previous) rotated[index].angle += TWO_PI
    previous = rotated[index].angle
  }
  return rotated
}

/**
 * 把同端边按角度排序分簇，给近共线簇按索引分配扇形偏移。出边在起点正向旋转、
 * 入边在终点反向旋转（同一方向的法线在到达端指向相反），因此 `sign` 区分两端。
 */
function collectFanCluster(
  entries: FanEntry[],
  gap: number,
  sign: number,
  choices: Map<number, FanChoice>
): void {
  if (entries.length < 2) return
  entries.sort((left, right) => left.angle - right.angle || left.edgeId - right.edgeId)
  const ordered = orderFanEntries(entries)
  let start = 0
  while (start < ordered.length) {
    let end = start + 1
    while (
      end < ordered.length &&
      ordered[end].angle - ordered[end - 1].angle <= FAN_ANGLE_EPSILON
    ) {
      end += 1
    }
    const count = end - start
    const span = ordered[end - 1].angle - ordered[start].angle
    if (count > 1 && span <= FAN_CLUSTER_SPAN) {
      for (let index = start; index < end; index += 1) {
        const entry = ordered[index]
        const existing = choices.get(entry.edgeId)
        const offset = (index - start - (count - 1) / 2) * gap * sign
        if (
          existing === undefined ||
          existing.weight < count ||
          (existing.weight === count && Math.abs(offset) > Math.abs(existing.offset))
        ) {
          choices.set(entry.edgeId, { offset, weight: count })
        }
      }
    }
    start = end
  }
}

/**
 * 同端近共线边扇出微偏移：同时按起点（出边）与终点（入边）分组，成员汇入同一
 * 势力等收敛端也会散开；角度排序先按最大间隔旋转再展开，避免跨 ±π 的簇被拆散。
 * 间距按相机 scale 换算为屏幕接近恒定的世界值并 clamp。平行边 / 大图直接跳过，
 * 保证逐帧计算有上界。
 */
export function computeCanvasGraphEdgeFanOffsets(
  edges: readonly CanvasGraphEdge[],
  positions: ReadonlyMap<number, CanvasGraphPoint>,
  scale = 1
): Map<number, number> {
  const offsets = new Map<number, number>()
  if (edges.length === 0 || edges.length > FAN_EDGE_LIMIT) return offsets

  const pairCounts = new Map<string, number>()
  for (const edge of edges) {
    const key = `${Math.min(edge.from, edge.to)}:${Math.max(edge.from, edge.to)}`
    pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1)
  }

  const outgoing = new Map<number, FanEntry[]>()
  const incoming = new Map<number, FanEntry[]>()
  for (const edge of edges) {
    const key = `${Math.min(edge.from, edge.to)}:${Math.max(edge.from, edge.to)}`
    if ((pairCounts.get(key) ?? 0) > 1) continue
    const fromPoint = positions.get(edge.from)
    const toPoint = positions.get(edge.to)
    if (fromPoint === undefined || toPoint === undefined) continue

    const outAngle = Math.atan2(toPoint.y - fromPoint.y, toPoint.x - fromPoint.x)
    const outList = outgoing.get(edge.from)
    if (outList === undefined) outgoing.set(edge.from, [{ edgeId: edge.id, angle: outAngle }])
    else outList.push({ edgeId: edge.id, angle: outAngle })

    const inAngle = Math.atan2(fromPoint.y - toPoint.y, fromPoint.x - toPoint.x)
    const inList = incoming.get(edge.to)
    if (inList === undefined) incoming.set(edge.to, [{ edgeId: edge.id, angle: inAngle }])
    else inList.push({ edgeId: edge.id, angle: inAngle })
  }

  const gap = Math.min(FAN_GAP_MAX, Math.max(FAN_GAP_MIN, FAN_GAP_SCREEN / Math.max(scale, 0.0001)))
  const choices = new Map<number, FanChoice>()
  for (const list of outgoing.values()) collectFanCluster(list, gap, 1, choices)
  for (const list of incoming.values()) collectFanCluster(list, gap, -1, choices)
  for (const [edgeId, choice] of choices) offsets.set(edgeId, choice.offset)
  return offsets
}
