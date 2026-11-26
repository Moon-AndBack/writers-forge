/**
 * CanvasGraph 边-节点避让（P2）：布局收敛后微调节点位置，减少非端点边穿过节点卡片。
 *
 * - 边按中心到中心的线段做网格索引，用 DDA 逐格栅格化（长边不会占满整个包围盒）；
 * - 节点 AABB（含 padding）扫描覆盖的格子取候选边，再做线段-AABB 精确判定；
 * - 只移动低权重节点：跳过根 / hub（degree 或全量后代数达到阈值）与用户拖拽 pin 的
 *   节点；候选按（权重，id）升序处理，每轮有移动数量上限；
 * - 沿穿透法向推开，单轮位移不超过推进方向的半宽 / 2，并按轮次强度衰减；
 * - 每轮由调用方应用位移后重跑现有碰撞分离，避免微调制造新的节点重叠；
 * - 纯确定性：网格 / 候选顺序固定，共线穿透方向由节点 + 边 id 奇偶决定，无随机数；
 * - 大图降级：N > 400 或 E > 800 时只跑 1 轮，移动数量上限同步收紧。
 *
 * 这里使用直线段近似绘制曲线（平行边 / 绕行偏移由渲染层与路由缓存处理），
 * 残余穿透仍交给 `canvasGraphEdgeRouting` 的小偏移绕行。
 */
import type { CanvasGraphPoint } from './canvasGraphGeometry'

export interface CanvasGraphClearanceNode {
  id: number
  parentId?: number | null
  width: number
  height: number
}

export interface CanvasGraphClearanceEdge {
  id: number
  from: number
  to: number
}

export interface CanvasGraphEdgeClearanceInput {
  nodes: readonly CanvasGraphClearanceNode[]
  edges: readonly CanvasGraphClearanceEdge[]
  positions: ReadonlyMap<number, CanvasGraphPoint>
  /** 模型内全部后代数（含折叠 / 过滤隐藏的后代）；缺省按 0 处理。 */
  descendantCounts?: ReadonlyMap<number, number>
  /** 用户拖拽过的节点：保持原位，不参与微调。 */
  pinnedIds?: ReadonlySet<number>
  /** 本轮位移强度（0–1）；调用方按轮次衰减。 */
  strength?: number
}

/** 施加避让所需的模拟器能力；由 `CanvasGraphForceSimulation` 实现。 */
export interface CanvasGraphClearanceTarget {
  getPositions: () => ReadonlyMap<number, CanvasGraphPoint>
  applyPositions: (positions: ReadonlyMap<number, CanvasGraphPoint>) => void
  /** 重跑现有节点碰撞分离（会同步位置表）。 */
  separateOverlaps: () => void
}

export interface CanvasGraphEdgeClearanceRunOptions {
  /** 期望轮数（默认 3，最多 3）；大图自动降级为 1 轮。 */
  rounds?: number
  pinnedIds?: ReadonlySet<number>
  descendantCounts?: ReadonlyMap<number, number>
}

export interface CanvasGraphEdgeClearanceRunResult {
  rounds: number
  movedNodes: number
}

/** 大图降级阈值：超过任一上限只跑 1 轮。 */
export const CANVAS_GRAPH_CLEARANCE_NODE_LIMIT = 400
export const CANVAS_GRAPH_CLEARANCE_EDGE_LIMIT = 800

const GRID_CELL = 160
/** 节点盒外扩，避免边贴着卡片边缘仍被判定为安全。 */
const BOX_PADDING = 4
/** 单轮位移上限 = 推进方向的盒半宽 × 该比例（即半宽 / 2）。 */
const MAX_STEP_RATIO = 0.5
/** 根 / hub 保护阈值。 */
const HUB_DEGREE = 6
const HUB_DESCENDANTS = 6
const MAX_MOVES = 64
const LARGE_GRAPH_MAX_MOVES = 32
const MIN_STEP = 0.25
/** 病态坐标下单条边的栅格化上限，防止无限循环。 */
const MAX_EDGE_CELLS = 512
/** 逐轮衰减；第 1 轮全量，第 2 / 3 轮收敛。 */
const ROUND_STRENGTHS = [1, 0.7, 0.45] as const
const DEFAULT_ROUNDS = 3

interface EdgeSegment {
  edge: CanvasGraphClearanceEdge
  x1: number
  y1: number
  x2: number
  y2: number
}

interface Push {
  normalX: number
  normalY: number
  depth: number
}

interface CandidateNode {
  definition: CanvasGraphClearanceNode
  x: number
  y: number
  weight: number
}

function gridIndex(value: number): number {
  return Math.floor(value / GRID_CELL)
}

/** 沿线段做 DDA 逐格插入，避免长边包围盒覆盖大量空白格子。 */
class EdgeSegmentGrid {
  private cells = new Map<string, number[]>()

  insert(index: number, segment: EdgeSegment): void {
    let cellX = gridIndex(segment.x1)
    let cellY = gridIndex(segment.y1)
    const endX = gridIndex(segment.x2)
    const endY = gridIndex(segment.y2)
    this.push(cellX, cellY, index)

    const dx = segment.x2 - segment.x1
    const dy = segment.y2 - segment.y1
    const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0
    const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0
    const deltaX = dx === 0 ? Number.POSITIVE_INFINITY : Math.abs(GRID_CELL / dx)
    const deltaY = dy === 0 ? Number.POSITIVE_INFINITY : Math.abs(GRID_CELL / dy)
    const boundaryX = dx > 0 ? (cellX + 1) * GRID_CELL : cellX * GRID_CELL
    const boundaryY = dy > 0 ? (cellY + 1) * GRID_CELL : cellY * GRID_CELL
    let maxX = dx === 0 ? Number.POSITIVE_INFINITY : (boundaryX - segment.x1) / dx
    let maxY = dy === 0 ? Number.POSITIVE_INFINITY : (boundaryY - segment.y1) / dy

    let guard = 0
    while ((cellX !== endX || cellY !== endY) && guard < MAX_EDGE_CELLS) {
      if (maxX < maxY) {
        cellX += stepX
        maxX += deltaX
      } else {
        cellY += stepY
        maxY += deltaY
      }
      this.push(cellX, cellY, index)
      guard += 1
    }
  }

  /** 收集矩形覆盖格子中的边下标；按模型边顺序排序，保证叠加顺序确定。 */
  collect(left: number, top: number, right: number, bottom: number): number[] {
    const indices: number[] = []
    const seen = new Set<number>()
    const minX = gridIndex(left)
    const maxX = gridIndex(right)
    const minY = gridIndex(top)
    const maxY = gridIndex(bottom)
    for (let x = minX; x <= maxX; x += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        const list = this.cells.get(`${x}:${y}`)
        if (list === undefined) continue
        for (const index of list) {
          if (seen.has(index)) continue
          seen.add(index)
          indices.push(index)
        }
      }
    }
    indices.sort((leftIndex, rightIndex) => leftIndex - rightIndex)
    return indices
  }

  private push(x: number, y: number, index: number): void {
    const key = `${x}:${y}`
    const list = this.cells.get(key)
    if (list === undefined) this.cells.set(key, [index])
    else list.push(index)
  }
}

/** Liang-Barsky 线段-AABB 相交（闭合边界）。 */
function segmentHitsBox(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  left: number,
  top: number,
  right: number,
  bottom: number
): boolean {
  const dx = x2 - x1
  const dy = y2 - y1
  let enter = 0
  let exit = 1

  if (Math.abs(dx) < 0.000001) {
    if (x1 < left || x1 > right) return false
  } else {
    let near = (left - x1) / dx
    let far = (right - x1) / dx
    if (near > far) {
      const swap = near
      near = far
      far = swap
    }
    enter = Math.max(enter, near)
    exit = Math.min(exit, far)
    if (enter > exit) return false
  }

  if (Math.abs(dy) < 0.000001) {
    if (y1 < top || y1 > bottom) return false
  } else {
    let near = (top - y1) / dy
    let far = (bottom - y1) / dy
    if (near > far) {
      const swap = near
      near = far
      far = swap
    }
    enter = Math.max(enter, near)
    exit = Math.min(exit, far)
    if (enter > exit) return false
  }
  return true
}

/** 盒中心沿法向到 AABB 边界的支撑距离（无穷方向返回 0）。 */
function boxSupportAlong(
  halfWidth: number,
  halfHeight: number,
  normalX: number,
  normalY: number
): number {
  const extentX =
    Math.abs(normalX) < 0.000001 ? Number.POSITIVE_INFINITY : halfWidth / Math.abs(normalX)
  const extentY =
    Math.abs(normalY) < 0.000001 ? Number.POSITIVE_INFINITY : halfHeight / Math.abs(normalY)
  const extent = Math.min(extentX, extentY)
  return Number.isFinite(extent) ? extent : 0
}

/**
 * 单个节点相对一条非端点边的穿透：法向由边指向节点中心，深度取沿法向到
 * AABB 边界的支撑距离减去中心距。线段恰过中心时取边的垂线，方向由 id 奇偶确定。
 */
function computeEdgePenetration(
  nodeX: number,
  nodeY: number,
  halfWidth: number,
  halfHeight: number,
  segment: EdgeSegment,
  nodeId: number
): Push | null {
  if (
    !segmentHitsBox(
      segment.x1,
      segment.y1,
      segment.x2,
      segment.y2,
      nodeX - halfWidth,
      nodeY - halfHeight,
      nodeX + halfWidth,
      nodeY + halfHeight
    )
  ) {
    return null
  }

  const dx = segment.x2 - segment.x1
  const dy = segment.y2 - segment.y1
  const lengthSq = dx * dx + dy * dy
  let closestX = segment.x1
  let closestY = segment.y1
  if (lengthSq > 0.000001) {
    const projection = ((nodeX - segment.x1) * dx + (nodeY - segment.y1) * dy) / lengthSq
    const t = Math.max(0, Math.min(1, projection))
    closestX = segment.x1 + dx * t
    closestY = segment.y1 + dy * t
  }

  let normalX = nodeX - closestX
  let normalY = nodeY - closestY
  const distance = Math.hypot(normalX, normalY)
  if (distance < 0.5) {
    const length = Math.sqrt(lengthSq)
    if (length < 0.0001) return null
    const side = dx * (nodeY - segment.y1) - dy * (nodeX - segment.x1)
    const sign =
      side > 0.0001 ? 1 : side < -0.0001 ? -1 : (nodeId + segment.edge.id) % 2 === 0 ? 1 : -1
    normalX = (-dy / length) * sign
    normalY = (dx / length) * sign
  } else {
    normalX /= distance
    normalY /= distance
  }

  const extent = boxSupportAlong(halfWidth, halfHeight, normalX, normalY)
  if (extent === 0) return null
  const depth = extent - distance
  if (depth < MIN_STEP) return null
  return { normalX, normalY, depth }
}

/** 汇总一个节点在本轮所有穿透边上的推力；近抵消时回退到最深的一条。 */
function computeNodePush(
  node: CandidateNode,
  segments: readonly EdgeSegment[],
  candidateIndices: readonly number[]
): Push | null {
  const halfWidth = node.definition.width / 2 + BOX_PADDING
  const halfHeight = node.definition.height / 2 + BOX_PADDING
  let sumX = 0
  let sumY = 0
  let deepest: Push | null = null

  for (const index of candidateIndices) {
    const segment = segments[index]
    if (segment.edge.from === node.definition.id || segment.edge.to === node.definition.id) continue
    const penetration = computeEdgePenetration(
      node.x,
      node.y,
      halfWidth,
      halfHeight,
      segment,
      node.definition.id
    )
    if (penetration === null) continue
    sumX += penetration.normalX * penetration.depth
    sumY += penetration.normalY * penetration.depth
    if (deepest === null || penetration.depth > deepest.depth) deepest = penetration
  }

  if (deepest === null) return null
  const magnitude = Math.hypot(sumX, sumY)
  if (magnitude < deepest.depth * 0.35) return deepest
  return { normalX: sumX / magnitude, normalY: sumY / magnitude, depth: magnitude }
}

/**
 * 单轮计算：返回需要移动的节点 id → 新坐标。候选按（权重，id）升序，最多移动
 * `MAX_MOVES`（大图 32）个节点；根 / hub / pinned 直接跳过。同一输入输出一致。
 */
export function computeCanvasGraphEdgeClearance(
  input: CanvasGraphEdgeClearanceInput
): Map<number, CanvasGraphPoint> {
  const moved = new Map<number, CanvasGraphPoint>()
  const { nodes, edges, positions } = input
  if (nodes.length === 0 || edges.length === 0) return moved

  const nodeById = new Map<number, CanvasGraphClearanceNode>()
  for (const node of nodes) nodeById.set(node.id, node)

  // 直接子节点数：未提供全量后代数时作为权重 / 根判定的兜底。
  const directChildren = new Map<number, number>()
  for (const node of nodes) {
    const parentId = node.parentId ?? null
    if (parentId === null || !nodeById.has(parentId)) continue
    directChildren.set(parentId, (directChildren.get(parentId) ?? 0) + 1)
  }

  const degree = new Map<number, number>()
  const segments: EdgeSegment[] = []
  for (const edge of edges) {
    if (edge.from === edge.to) continue
    const from = positions.get(edge.from)
    const to = positions.get(edge.to)
    if (from === undefined || to === undefined) continue
    // 重合端点没有方向，视为无穿透，避免点状边反复推动节点。
    if (Math.hypot(to.x - from.x, to.y - from.y) < 0.0001) continue
    segments.push({ edge, x1: from.x, y1: from.y, x2: to.x, y2: to.y })
    degree.set(edge.from, (degree.get(edge.from) ?? 0) + 1)
    degree.set(edge.to, (degree.get(edge.to) ?? 0) + 1)
  }
  if (segments.length === 0) return moved

  const strength = Math.max(0, Math.min(1, input.strength ?? 1))
  if (strength === 0) return moved

  const moveLimit =
    nodes.length > CANVAS_GRAPH_CLEARANCE_NODE_LIMIT ||
    edges.length > CANVAS_GRAPH_CLEARANCE_EDGE_LIMIT
      ? LARGE_GRAPH_MAX_MOVES
      : MAX_MOVES

  const candidates: CandidateNode[] = []
  for (const node of nodes) {
    const position = positions.get(node.id)
    if (position === undefined) continue
    if (input.pinnedIds?.has(node.id) === true) continue
    const parentId = node.parentId ?? null
    const hasVisibleParent = parentId !== null && nodeById.has(parentId)
    const descendants = input.descendantCounts?.get(node.id) ?? directChildren.get(node.id) ?? 0
    // 层级根（无父且有后代）视为布局锚点；无父的平铺图叶子仍可微调。
    if (!hasVisibleParent && descendants > 0) continue
    const nodeDegree = degree.get(node.id) ?? 0
    if (nodeDegree >= HUB_DEGREE) continue
    if (descendants >= HUB_DESCENDANTS) continue
    candidates.push({
      definition: node,
      x: position.x,
      y: position.y,
      weight: nodeDegree * 2 + descendants * 3
    })
  }
  candidates.sort(
    (left, right) => left.weight - right.weight || left.definition.id - right.definition.id
  )
  if (candidates.length === 0) return moved

  const grid = new EdgeSegmentGrid()
  for (let index = 0; index < segments.length; index += 1) {
    grid.insert(index, segments[index])
  }

  for (const candidate of candidates) {
    if (moved.size >= moveLimit) break
    const halfWidth = candidate.definition.width / 2 + BOX_PADDING
    const halfHeight = candidate.definition.height / 2 + BOX_PADDING
    const indices = grid.collect(
      candidate.x - halfWidth,
      candidate.y - halfHeight,
      candidate.x + halfWidth,
      candidate.y + halfHeight
    )
    if (indices.length === 0) continue
    const push = computeNodePush(candidate, segments, indices)
    if (push === null) continue
    const support = boxSupportAlong(halfWidth, halfHeight, push.normalX, push.normalY)
    const maxStep = support * MAX_STEP_RATIO * strength
    const step = Math.min(push.depth, maxStep)
    if (step < MIN_STEP) continue
    moved.set(candidate.definition.id, {
      x: candidate.x + push.normalX * step,
      y: candidate.y + push.normalY * step
    })
  }
  return moved
}

/**
 * 应用 2–3 轮避让：每轮计算位移 → 应用 → 重跑碰撞分离。大图只跑 1 轮。
 * 返回实际完成轮数与移动节点次数，便于调用方诊断；不参与渲染。
 */
export function runCanvasGraphEdgeClearance(
  target: CanvasGraphClearanceTarget,
  nodes: readonly CanvasGraphClearanceNode[],
  edges: readonly CanvasGraphClearanceEdge[],
  options: CanvasGraphEdgeClearanceRunOptions = {}
): CanvasGraphEdgeClearanceRunResult {
  const requested = Math.round(options.rounds ?? DEFAULT_ROUNDS)
  const rounds = Math.max(0, Math.min(ROUND_STRENGTHS.length, requested))
  const large =
    nodes.length > CANVAS_GRAPH_CLEARANCE_NODE_LIMIT ||
    edges.length > CANVAS_GRAPH_CLEARANCE_EDGE_LIMIT
  const planned = large ? Math.min(rounds, 1) : rounds

  let completed = 0
  let movedNodes = 0
  for (let round = 0; round < planned; round += 1) {
    const next = computeCanvasGraphEdgeClearance({
      nodes,
      edges,
      positions: target.getPositions(),
      descendantCounts: options.descendantCounts,
      pinnedIds: options.pinnedIds,
      strength: ROUND_STRENGTHS[round]
    })
    completed += 1
    if (next.size === 0) break
    target.applyPositions(next)
    target.separateOverlaps()
    movedNodes += next.size
  }
  return { rounds: completed, movedNodes }
}
