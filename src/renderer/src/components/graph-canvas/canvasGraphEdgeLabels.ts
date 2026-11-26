/**
 * CanvasGraph 边标签避让：按「焦点 → 视口内 → edge id」排序，只对实际有文案的边
 * 建候选并受上限约束；沿曲线尝试多组 t 与法向垂直偏移，避开节点矩形、已放置标签
 * 与其他边的采样点。非焦点标签全部候选碰撞时省略，焦点标签才回退到曲线中点。
 *
 * 节点与已放置标签用矩形网格索引，其他边用点网格索引，避免逐标签做全量平方级
 * 检测。标签整体放不下时降级为不做边采样避让，保证逐帧开销有上界。
 */
import type { CanvasGraphEdge } from './canvasGraphModel'
import { canvasGraphQuadraticPoint } from './canvasGraphGeometry'
import type { CanvasGraphEdgeLayout, CanvasGraphPoint } from './canvasGraphGeometry'

/** 轴对齐矩形（世界坐标）。 */
export interface CanvasGraphLabelRect {
  left: number
  top: number
  right: number
  bottom: number
}

/** 世界坐标视口；用于给屏幕内标签更高落位优先级。 */
export interface CanvasGraphLabelViewport {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/** 一条边标签的落位结果；`focused` 供渲染层决定绘制顺序。 */
export interface CanvasGraphEdgeLabelPlacement {
  edgeId: number
  text: string
  point: CanvasGraphPoint
  width: number
  height: number
  focused: boolean
}

export interface CanvasGraphEdgeLabelLayoutParams {
  edges: readonly CanvasGraphEdge[]
  layouts: ReadonlyMap<number, CanvasGraphEdgeLayout>
  focusEdgeIds: ReadonlySet<number>
  nodeRects: readonly CanvasGraphLabelRect[]
  scale: number
  microFontSize: number
  viewport?: CanvasGraphLabelViewport
  /** 测量并截断标签；返回 `null` 表示该边不画标签。 */
  resolveLabel: (edge: CanvasGraphEdge) => { text: string; width: number } | null
}

const MIN_SCALE = 0.55
const PLACEMENT_LIMIT = 240
const PADDING_X = 10
const PADDING_Y = 6
const NODE_BUFFER = 4
const LABEL_GAP = 2
const GRID_CELL = 200
const SHIFT_SCREEN = 13
const CANDIDATE_TS = [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78] as const
const SHIFT_STEPS = [0, -1, 1, -2, 2] as const
const EDGE_SAMPLE_TS = [0.2, 0.35, 0.5, 0.65, 0.8] as const
const EDGE_SAMPLE_LABEL_LIMIT = 160
const EDGE_SAMPLE_EDGE_LIMIT = 600

function cellKey(x: number, y: number): string {
  return `${x}:${y}`
}

function gridIndex(value: number): number {
  return Math.floor(value / GRID_CELL)
}

function labelRect(point: CanvasGraphPoint, width: number, height: number): CanvasGraphLabelRect {
  return {
    left: point.x - width / 2,
    top: point.y - height / 2,
    right: point.x + width / 2,
    bottom: point.y + height / 2
  }
}

function expandRect(rect: CanvasGraphLabelRect, padding: number): CanvasGraphLabelRect {
  return {
    left: rect.left - padding,
    top: rect.top - padding,
    right: rect.right + padding,
    bottom: rect.bottom + padding
  }
}

function rectsOverlap(left: CanvasGraphLabelRect, right: CanvasGraphLabelRect): boolean {
  return (
    left.left < right.right &&
    left.right > right.left &&
    left.top < right.bottom &&
    left.bottom > right.top
  )
}

/** 矩形网格：候选标签查询覆盖的格子，命中即停。 */
class RectGrid {
  private cells = new Map<string, CanvasGraphLabelRect[]>()

  insert(rect: CanvasGraphLabelRect): void {
    const minX = gridIndex(rect.left)
    const maxX = gridIndex(rect.right)
    const minY = gridIndex(rect.top)
    const maxY = gridIndex(rect.bottom)
    for (let x = minX; x <= maxX; x += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        const key = cellKey(x, y)
        const list = this.cells.get(key)
        if (list === undefined) this.cells.set(key, [rect])
        else list.push(rect)
      }
    }
  }

  hits(rect: CanvasGraphLabelRect): boolean {
    const minX = gridIndex(rect.left)
    const maxX = gridIndex(rect.right)
    const minY = gridIndex(rect.top)
    const maxY = gridIndex(rect.bottom)
    for (let x = minX; x <= maxX; x += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        const list = this.cells.get(cellKey(x, y))
        if (list === undefined) continue
        for (const existing of list) {
          if (rectsOverlap(rect, existing)) return true
        }
      }
    }
    return false
  }
}

interface EdgeSample {
  x: number
  y: number
  edgeId: number
}

/** 边采样点网格：用于让标签尽量不压在其他边线上。 */
class EdgeSampleGrid {
  private cells = new Map<string, EdgeSample[]>()

  insert(edgeId: number, point: CanvasGraphPoint): void {
    const key = cellKey(gridIndex(point.x), gridIndex(point.y))
    const list = this.cells.get(key)
    const sample = { x: point.x, y: point.y, edgeId }
    if (list === undefined) this.cells.set(key, [sample])
    else list.push(sample)
  }

  hits(rect: CanvasGraphLabelRect, excludedEdgeId: number): boolean {
    const minX = gridIndex(rect.left)
    const maxX = gridIndex(rect.right)
    const minY = gridIndex(rect.top)
    const maxY = gridIndex(rect.bottom)
    for (let x = minX; x <= maxX; x += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        const list = this.cells.get(cellKey(x, y))
        if (list === undefined) continue
        for (const sample of list) {
          if (sample.edgeId === excludedEdgeId) continue
          if (
            sample.x >= rect.left &&
            sample.x <= rect.right &&
            sample.y >= rect.top &&
            sample.y <= rect.bottom
          ) {
            return true
          }
        }
      }
    }
    return false
  }
}

function buildEdgeSampleGrid(layouts: ReadonlyMap<number, CanvasGraphEdgeLayout>): EdgeSampleGrid {
  const grid = new EdgeSampleGrid()
  for (const [edgeId, layout] of layouts) {
    for (const t of EDGE_SAMPLE_TS) {
      grid.insert(edgeId, canvasGraphQuadraticPoint(layout.start, layout.control, layout.end, t))
    }
  }
  return grid
}

function isInViewport(point: CanvasGraphPoint, viewport?: CanvasGraphLabelViewport): boolean {
  if (viewport === undefined) return true
  return (
    point.x >= viewport.minX &&
    point.x <= viewport.maxX &&
    point.y >= viewport.minY &&
    point.y <= viewport.maxY
  )
}

interface LabelCandidate {
  edge: CanvasGraphEdge
  layout: CanvasGraphEdgeLayout
  focused: boolean
  inViewport: boolean
}

/** 曲线在 t 处的单位法线；退化时回退竖直方向。 */
function curveNormal(layout: CanvasGraphEdgeLayout, t: number): CanvasGraphPoint {
  const inverse = 1 - t
  const tangentX =
    2 * inverse * (layout.control.x - layout.start.x) + 2 * t * (layout.end.x - layout.control.x)
  const tangentY =
    2 * inverse * (layout.control.y - layout.start.y) + 2 * t * (layout.end.y - layout.control.y)
  const length = Math.hypot(tangentX, tangentY)
  if (length < 0.0001) return { x: 0, y: 1 }
  return { x: -tangentY / length, y: tangentX / length }
}

/**
 * 计算边标签落位。只处理有文案的边；超过上限的部分直接省略。焦点标签先占位，
 * 其他标签避开节点 / 已放置标签 / 其他边采样，全部失败则省略。
 */
export function computeCanvasGraphEdgeLabelPlacements(
  params: CanvasGraphEdgeLabelLayoutParams
): CanvasGraphEdgeLabelPlacement[] {
  const candidates: LabelCandidate[] = []
  for (const edge of params.edges) {
    const focused = params.focusEdgeIds.has(edge.id)
    if (!focused && params.scale < MIN_SCALE) continue
    if (edge.label === undefined || edge.label === '') continue
    const layout = params.layouts.get(edge.id)
    if (layout === undefined) continue
    candidates.push({
      edge,
      layout,
      focused,
      inViewport: isInViewport(layout.label, params.viewport)
    })
  }
  if (candidates.length === 0) return []

  candidates.sort((left, right) => {
    const leftFocus = left.focused ? 0 : 1
    const rightFocus = right.focused ? 0 : 1
    if (leftFocus !== rightFocus) return leftFocus - rightFocus
    if (left.inViewport !== right.inViewport) return left.inViewport ? -1 : 1
    return left.edge.id - right.edge.id
  })

  const limited = candidates.slice(0, PLACEMENT_LIMIT)
  const resolved: { candidate: LabelCandidate; text: string; width: number }[] = []
  for (const candidate of limited) {
    const measured = params.resolveLabel(candidate.edge)
    if (measured === null || measured.text === '') continue
    resolved.push({ candidate, text: measured.text, width: measured.width + PADDING_X })
  }
  if (resolved.length === 0) return []

  const boxHeight = params.microFontSize + PADDING_Y
  const nodeGrid = new RectGrid()
  for (const rect of params.nodeRects) nodeGrid.insert(expandRect(rect, NODE_BUFFER))
  const occupied = new RectGrid()
  const useEdgeSamples =
    resolved.length <= EDGE_SAMPLE_LABEL_LIMIT && params.layouts.size <= EDGE_SAMPLE_EDGE_LIMIT
  const edgeSamples = useEdgeSamples ? buildEdgeSampleGrid(params.layouts) : null

  const shift = SHIFT_SCREEN / Math.max(params.scale, 0.0001)
  const placements: CanvasGraphEdgeLabelPlacement[] = []

  for (const { candidate, text, width } of resolved) {
    const { layout } = candidate
    let point: CanvasGraphPoint = layout.label
    let rect: CanvasGraphLabelRect | null = null

    for (const t of CANDIDATE_TS) {
      if (rect !== null) break
      const basePoint = canvasGraphQuadraticPoint(layout.start, layout.control, layout.end, t)
      const normal = curveNormal(layout, t)
      for (const step of SHIFT_STEPS) {
        const candidatePoint = {
          x: basePoint.x + normal.x * step * shift,
          y: basePoint.y + normal.y * step * shift
        }
        const candidateRect = labelRect(candidatePoint, width, boxHeight)
        if (nodeGrid.hits(candidateRect)) continue
        if (occupied.hits(candidateRect)) continue
        if (
          edgeSamples !== null &&
          edgeSamples.hits(expandRect(candidateRect, LABEL_GAP), candidate.edge.id)
        ) {
          continue
        }
        point = candidatePoint
        rect = candidateRect
        break
      }
    }

    if (rect === null) {
      // 非焦点标签全碰撞时省略；焦点标签回退到曲线中点，保证悬停关系可读。
      if (!candidate.focused) continue
      point = layout.label
      rect = labelRect(layout.label, width, boxHeight)
    }

    occupied.insert(expandRect(rect, LABEL_GAP))
    placements.push({
      edgeId: candidate.edge.id,
      text,
      point,
      width,
      height: boxHeight,
      focused: candidate.focused
    })
  }
  return placements
}
