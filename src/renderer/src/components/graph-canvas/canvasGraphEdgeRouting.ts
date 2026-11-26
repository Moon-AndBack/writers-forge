/**
 * CanvasGraph 边-节点绕行：节点盒（含 padding）空间哈希 + 二次贝塞尔采样，
 * 对与节点相交的边尝试法向 ±24/40 世界坐标候选，选「相交采样最少、偏移最小」
 * 的一个；原始曲线无相交时保持原样。±40 属大偏移，必须至少减少 2 个采样命中
 * 才接受，避免为消除单个擦碰拉出大弯。
 *
 * 重路由只发生在布局稳定后：`CanvasGraphEdgeRouteCache` 用布局版本 + 节点位置
 * 四舍五入签名判断，模拟 / 拖拽进行中沿用上一次路由，避免逐帧做 E×N×候选×采样
 * 的重计算。节点 > 400 或边 > 800 时整体降级为不绕行。
 */
import type { CanvasGraphEdge } from './canvasGraphModel'
import { clampCanvasGraphCurveOffset, computeCanvasGraphEdgeLayout } from './canvasGraphGeometry'
import type {
  CanvasGraphEdgeLayout,
  CanvasGraphNodeBox,
  CanvasGraphNodeVisual,
  CanvasGraphPoint
} from './canvasGraphGeometry'

export interface CanvasGraphEdgeRouteInput {
  edges: readonly CanvasGraphEdge[]
  positions: ReadonlyMap<number, CanvasGraphPoint>
  visuals: ReadonlyMap<number, CanvasGraphNodeVisual>
  /** 平行边等基础曲线偏移；绕行偏移会叠加在它之上。 */
  baseOffsets: ReadonlyMap<number, number>
}

export interface CanvasGraphEdgeRouteCacheInput extends CanvasGraphEdgeRouteInput {
  /** 可见布局版本；变化时清空旧路由。 */
  layoutVersion: number
  /** 模拟是否仍在冷却；true 时不做重路由。 */
  simulationActive: boolean
}

/** 大图降级阈值：超过任一上限即完全跳过绕行。 */
export const CANVAS_GRAPH_ROUTE_NODE_LIMIT = 400
export const CANVAS_GRAPH_ROUTE_EDGE_LIMIT = 800

const OBSTACLE_PADDING = 5
const GRID_CELL = 180
const MIN_EDGE_LENGTH = 130
const CANDIDATE_OFFSETS = [0, 24, -24, 40, -40] as const
const LARGE_OFFSET = 40
const LARGE_OFFSET_MIN_REDUCTION = 2
const SMALL_OFFSET_MIN_REDUCTION = 1
const SAMPLE_TS = [0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85] as const

interface Obstacle {
  nodeId: number
  left: number
  top: number
  right: number
  bottom: number
}

function cellKey(x: number, y: number): string {
  return `${x}:${y}`
}

function cellIndex(value: number): number {
  return Math.floor(value / GRID_CELL)
}

/** 节点障碍矩形网格：按矩形覆盖的网格插入，点查询只读一个格子。 */
class ObstacleGrid {
  private cells = new Map<string, Obstacle[]>()

  insert(obstacle: Obstacle): void {
    const minX = cellIndex(obstacle.left)
    const maxX = cellIndex(obstacle.right)
    const minY = cellIndex(obstacle.top)
    const maxY = cellIndex(obstacle.bottom)
    for (let x = minX; x <= maxX; x += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        const key = cellKey(x, y)
        const list = this.cells.get(key)
        if (list === undefined) this.cells.set(key, [obstacle])
        else list.push(obstacle)
      }
    }
  }

  hitsPoint(x: number, y: number, fromId: number, toId: number): boolean {
    const list = this.cells.get(cellKey(cellIndex(x), cellIndex(y)))
    if (list === undefined) return false
    for (const obstacle of list) {
      if (obstacle.nodeId === fromId || obstacle.nodeId === toId) continue
      if (x >= obstacle.left && x <= obstacle.right && y >= obstacle.top && y <= obstacle.bottom) {
        return true
      }
    }
    return false
  }
}

function buildObstacleGrid(input: CanvasGraphEdgeRouteInput): ObstacleGrid {
  const grid = new ObstacleGrid()
  for (const [nodeId, position] of input.positions) {
    const visual = input.visuals.get(nodeId)
    if (visual === undefined) continue
    const halfWidth = visual.width / 2 + OBSTACLE_PADDING
    const halfHeight = visual.height / 2 + OBSTACLE_PADDING
    grid.insert({
      nodeId,
      left: position.x - halfWidth,
      top: position.y - halfHeight,
      right: position.x + halfWidth,
      bottom: position.y + halfHeight
    })
  }
  return grid
}

function countObstacleHits(
  layout: CanvasGraphEdgeLayout,
  grid: ObstacleGrid,
  fromId: number,
  toId: number
): number {
  let hits = 0
  for (const t of SAMPLE_TS) {
    const inverse = 1 - t
    const x =
      inverse * inverse * layout.start.x + 2 * inverse * t * layout.control.x + t * t * layout.end.x
    const y =
      inverse * inverse * layout.start.y + 2 * inverse * t * layout.control.y + t * t * layout.end.y
    if (grid.hitsPoint(x, y, fromId, toId)) hits += 1
  }
  return hits
}

function visualBox(point: CanvasGraphPoint, visual: CanvasGraphNodeVisual): CanvasGraphNodeBox {
  return {
    x: point.x,
    y: point.y,
    width: visual.width,
    height: visual.height
  }
}

/**
 * 计算每条边需要叠加的法向绕行偏移。返回 edge.id → 偏移量；无相交、无法改善
 * 或超过大图上限的边不出现在结果中（渲染层按 0 处理）。
 */
export function computeCanvasGraphEdgeRoutes(
  input: CanvasGraphEdgeRouteInput
): Map<number, number> {
  const routes = new Map<number, number>()
  if (input.positions.size > CANVAS_GRAPH_ROUTE_NODE_LIMIT) return routes
  if (input.edges.length > CANVAS_GRAPH_ROUTE_EDGE_LIMIT) return routes
  if (input.edges.length === 0) return routes

  const grid = buildObstacleGrid(input)

  for (const edge of input.edges) {
    const fromPoint = input.positions.get(edge.from)
    const toPoint = input.positions.get(edge.to)
    const fromVisual = input.visuals.get(edge.from)
    const toVisual = input.visuals.get(edge.to)
    if (
      fromPoint === undefined ||
      toPoint === undefined ||
      fromVisual === undefined ||
      toVisual === undefined
    ) {
      continue
    }

    const length = Math.hypot(toPoint.x - fromPoint.x, toPoint.y - fromPoint.y)
    if (length < MIN_EDGE_LENGTH) continue

    const fromBox = visualBox(fromPoint, fromVisual)
    const toBox = visualBox(toPoint, toVisual)
    const baseOffset = clampCanvasGraphCurveOffset(input.baseOffsets.get(edge.id) ?? 0)
    const baseLayout = computeCanvasGraphEdgeLayout(
      fromVisual.shape,
      fromBox,
      toVisual.shape,
      toBox,
      baseOffset
    )
    const baselineHits = countObstacleHits(baseLayout, grid, edge.from, edge.to)
    if (baselineHits === 0) continue

    let bestOffset = 0
    let bestHits = baselineHits
    for (const candidate of CANDIDATE_OFFSETS) {
      if (candidate === 0) continue
      if (Math.abs(candidate) > length * 0.6) continue
      const combinedOffset = clampCanvasGraphCurveOffset(baseOffset + candidate)
      const offsetDelta = combinedOffset - baseOffset
      if (offsetDelta === 0) continue
      const layout = computeCanvasGraphEdgeLayout(
        fromVisual.shape,
        fromBox,
        toVisual.shape,
        toBox,
        combinedOffset
      )
      const hits = countObstacleHits(layout, grid, edge.from, edge.to)
      const requiredReduction =
        Math.abs(candidate) >= LARGE_OFFSET
          ? LARGE_OFFSET_MIN_REDUCTION
          : SMALL_OFFSET_MIN_REDUCTION
      if (baselineHits - hits < requiredReduction) continue
      if (hits < bestHits || (hits === bestHits && Math.abs(offsetDelta) < Math.abs(bestOffset))) {
        bestOffset = offsetDelta
        bestHits = hits
      }
    }

    if (bestOffset !== 0) routes.set(edge.id, bestOffset)
  }
  return routes
}

function createPositionSignature(positions: ReadonlyMap<number, CanvasGraphPoint>): string {
  let signature = ''
  for (const [nodeId, point] of positions) {
    signature += `${nodeId}:${Math.round(point.x)},${Math.round(point.y)}|`
  }
  return signature
}

/**
 * 路由缓存：布局版本变化后保留旧路由继续绘制；模拟冷却中不做重路由，只有
 * 「非模拟且节点位置与上一帧一致」时才替换为当前布局的新路由。四舍五入签名
 * 忽略亚像素抖动；首次绘制直接计算一次，避免首帧完全无绕行。
 */
export class CanvasGraphEdgeRouteCache {
  private routes = new Map<number, number>()
  private lastLayoutVersion = -1
  private lastSignature = ''
  private computedSignature = ''
  private initialized = false
  private wasActive = false

  update(input: CanvasGraphEdgeRouteCacheInput): ReadonlyMap<number, number> {
    if (input.layoutVersion !== this.lastLayoutVersion) {
      this.lastLayoutVersion = input.layoutVersion
      this.lastSignature = ''
      this.computedSignature = ''
      // 保留存活边旧路由，同时清掉新布局中已不存在的边，避免跨模型串用。
      const edgeIds = new Set(input.edges.map((edge) => edge.id))
      for (const edgeId of this.routes.keys()) {
        if (!edgeIds.has(edgeId)) this.routes.delete(edgeId)
      }
    }

    const signature = createPositionSignature(input.positions)
    const stable = signature === this.lastSignature
    const becameInactive = this.wasActive && !input.simulationActive
    this.lastSignature = signature
    this.wasActive = input.simulationActive

    const shouldCompute =
      !this.initialized ||
      becameInactive ||
      (!input.simulationActive && stable && signature !== this.computedSignature)
    if (shouldCompute) {
      this.routes = computeCanvasGraphEdgeRoutes(input)
      this.computedSignature = signature
      this.initialized = true
    }
    return this.routes
  }
}
