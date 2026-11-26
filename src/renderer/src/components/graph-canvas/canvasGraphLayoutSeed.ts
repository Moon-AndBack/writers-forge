/**
 * CanvasGraph 布局种子：父节点优先的径向簇 + 类型容量环。
 *
 * - 无父根节点按类型分环，环半径取 `max(基准 + 类型序号 × 间距, 容量半径)`；
 *   容量半径由同环节点数与最大节点尺寸决定，外层环至少落在内层之外；
 * - 有父节点的节点围绕父节点均匀播种，半径随直接子节点数量扩容
 *   `max(100, childCount × spacing / 2π)`；
 * - 人物图等无 parentId 的平铺图按邻接顺序（低度确定性贪心）排环，让相关角色相邻，
 *   减少跨圆心的长弦；
 * - 纯确定性：同一输入（节点 / 边 / 既有坐标）产生同一输出，不使用随机数。
 *
 * 父链先于子节点计算，环用 visited 守卫；既有节点保留坐标，只为新节点补种。
 */
import type { CanvasGraphPoint } from './canvasGraphGeometry'

export interface CanvasGraphSeedNode {
  id: number
  type: string
  parentId?: number | null
  width: number
  height: number
}

export interface CanvasGraphSeedEdge {
  from: number
  to: number
}

interface ChildSlot {
  index: number
  count: number
  radius: number
  phase: number
}

const TYPE_RING_BASE = 160
const TYPE_RING_GAP = 130
const CHILD_BASE_RADIUS = 100
const MIN_SPACING = 120
const NODE_PADDING = 32
const TWO_PI = Math.PI * 2
const GOLDEN_RATIO = 0.6180339887498949

function nodeExtent(node: CanvasGraphSeedNode): number {
  return Math.max(node.width, node.height)
}

/** 以 id 的黄金比例小数部分确定环上相位，避免所有父节点的首个子节点同向。 */
function seedPhase(id: number): number {
  const fractional = (((id * GOLDEN_RATIO) % 1) + 1) % 1
  return fractional * TWO_PI
}

/** 只接受模型中真实存在且非自身的父节点。 */
function buildParentById(nodes: readonly CanvasGraphSeedNode[]): Map<number, number> {
  const nodeById = new Map<number, CanvasGraphSeedNode>()
  for (const node of nodes) nodeById.set(node.id, node)
  const parentById = new Map<number, number>()
  for (const node of nodes) {
    const parentId = node.parentId
    if (parentId === undefined || parentId === null) continue
    if (parentId === node.id || !nodeById.has(parentId)) continue
    parentById.set(node.id, parentId)
  }
  return parentById
}

/** 同类型根节点之间的邻接表（仅用于无 parentId 的平铺图）。 */
function buildRootAdjacency(
  edges: readonly CanvasGraphSeedEdge[],
  rootIds: ReadonlySet<number>
): Map<number, number[]> {
  const sets = new Map<number, Set<number>>()
  const connect = (from: number, to: number): void => {
    if (!rootIds.has(from) || !rootIds.has(to)) return
    const fromSet = sets.get(from)
    if (fromSet === undefined) sets.set(from, new Set([to]))
    else fromSet.add(to)
    const toSet = sets.get(to)
    if (toSet === undefined) sets.set(to, new Set([from]))
    else toSet.add(from)
  }
  for (const edge of edges) {
    if (edge.from === edge.to) continue
    connect(edge.from, edge.to)
  }

  const adjacency = new Map<number, number[]>()
  for (const [id, set] of sets)
    adjacency.set(
      id,
      [...set].sort((left, right) => left - right)
    )
  return adjacency
}

function degreeOf(
  id: number,
  groupIds: ReadonlySet<number>,
  adjacency: Map<number, number[]>
): number {
  let degree = 0
  for (const neighbor of adjacency.get(id) ?? []) {
    if (groupIds.has(neighbor)) degree += 1
  }
  return degree
}

function lowerDegree(
  left: number,
  right: number,
  groupIds: ReadonlySet<number>,
  adjacency: Map<number, number[]>
): number {
  return degreeOf(left, groupIds, adjacency) - degreeOf(right, groupIds, adjacency) || left - right
}

/**
 * 低度、确定性贪心排环：从度数最低的未访问节点起步，优先走向度数最低的未访问邻居；
 * 连通分量因此连续落在环上相邻位置。
 */
function orderRootsByAdjacency(
  group: readonly CanvasGraphSeedNode[],
  adjacency: Map<number, number[]>
): CanvasGraphSeedNode[] {
  if (group.length < 3) return [...group]

  const byId = new Map<number, CanvasGraphSeedNode>()
  for (const node of group) byId.set(node.id, node)
  const groupIds = new Set(byId.keys())
  const remaining = new Set(groupIds)
  const ordered: CanvasGraphSeedNode[] = []

  const pickStart = (): number | null => {
    let best: number | null = null
    for (const id of remaining) {
      if (best === null || lowerDegree(id, best, groupIds, adjacency) < 0) best = id
    }
    return best
  }

  while (remaining.size > 0) {
    let current = pickStart()
    while (current !== null) {
      remaining.delete(current)
      const node = byId.get(current)
      if (node !== undefined) ordered.push(node)

      let next: number | null = null
      for (const neighbor of adjacency.get(current) ?? []) {
        if (!remaining.has(neighbor)) continue
        if (next === null || lowerDegree(neighbor, next, groupIds, adjacency) < 0) next = neighbor
      }
      current = next
    }
  }
  return ordered
}

/** 父链先于子节点；环上的节点由 visiting 守卫跳过，避免无限递归。 */
function collectParentFirstOrder(
  nodes: readonly CanvasGraphSeedNode[],
  parentById: ReadonlyMap<number, number>
): CanvasGraphSeedNode[] {
  const byId = new Map<number, CanvasGraphSeedNode>()
  for (const node of nodes) byId.set(node.id, node)

  const order: CanvasGraphSeedNode[] = []
  const visited = new Set<number>()
  const visiting = new Set<number>()

  const visit = (node: CanvasGraphSeedNode): void => {
    if (visited.has(node.id) || visiting.has(node.id)) return
    visiting.add(node.id)
    const parentId = parentById.get(node.id)
    const parent = parentId === undefined ? undefined : byId.get(parentId)
    if (parent !== undefined) visit(parent)
    visiting.delete(node.id)
    visited.add(node.id)
    order.push(node)
  }

  for (const node of nodes) visit(node)
  return order
}

/** 每个父节点的直接子节点槽位：数量决定半径，索引决定均匀角度。 */
function buildChildSlots(
  nodes: readonly CanvasGraphSeedNode[],
  parentById: ReadonlyMap<number, number>
): Map<number, ChildSlot> {
  const childrenByParent = new Map<number, CanvasGraphSeedNode[]>()
  for (const node of nodes) {
    const parentId = parentById.get(node.id)
    if (parentId === undefined) continue
    const siblings = childrenByParent.get(parentId)
    if (siblings === undefined) childrenByParent.set(parentId, [node])
    else siblings.push(node)
  }

  const slots = new Map<number, ChildSlot>()
  for (const [parentId, children] of childrenByParent) {
    let maxExtent = 0
    for (const child of children) maxExtent = Math.max(maxExtent, nodeExtent(child))
    const spacing = Math.max(MIN_SPACING, maxExtent + NODE_PADDING)
    const radius = Math.max(CHILD_BASE_RADIUS, (children.length * spacing) / TWO_PI)
    const phase = seedPhase(parentId)
    for (let index = 0; index < children.length; index += 1) {
      slots.set(children[index].id, {
        index,
        count: children.length,
        radius,
        phase
      })
    }
  }
  return slots
}

function fallbackSeed(node: CanvasGraphSeedNode): CanvasGraphPoint {
  const angle = seedPhase(node.id)
  return {
    x: Math.cos(angle) * TYPE_RING_BASE,
    y: Math.sin(angle) * TYPE_RING_BASE
  }
}

/**
 * 计算当前可见节点的种子坐标。`existingPositions` 中的节点保留原坐标；
 * 只为缺失节点补种，返回全部可见节点的坐标。
 */
export function computeCanvasGraphSeedPositions(
  nodes: readonly CanvasGraphSeedNode[],
  edges: readonly CanvasGraphSeedEdge[],
  existingPositions: ReadonlyMap<number, CanvasGraphPoint>
): Map<number, CanvasGraphPoint> {
  const positions = new Map(existingPositions)
  if (nodes.length === 0) return positions

  const parentById = buildParentById(nodes)
  const roots = nodes.filter((node) => !parentById.has(node.id))
  const flat = parentById.size === 0

  let maxExtent = 0
  for (const node of nodes) maxExtent = Math.max(maxExtent, nodeExtent(node))
  const globalSpacing = Math.max(MIN_SPACING, maxExtent + NODE_PADDING)

  const rootTypeOrder: string[] = []
  const rootGroups = new Map<string, CanvasGraphSeedNode[]>()
  for (const root of roots) {
    const group = rootGroups.get(root.type)
    if (group === undefined) {
      rootTypeOrder.push(root.type)
      rootGroups.set(root.type, [root])
    } else group.push(root)
  }

  const rootIds = new Set(roots.map((root) => root.id))
  const adjacency = flat ? buildRootAdjacency(edges, rootIds) : null

  let previousRadius = 0
  for (let typeIndex = 0; typeIndex < rootTypeOrder.length; typeIndex += 1) {
    const group = rootGroups.get(rootTypeOrder[typeIndex]) ?? []
    if (group.length === 0) continue

    let groupExtent = 0
    for (const node of group) groupExtent = Math.max(groupExtent, nodeExtent(node))
    const spacing = Math.max(MIN_SPACING, groupExtent + NODE_PADDING)
    const capacityRadius = group.length > 1 ? spacing / (2 * Math.sin(Math.PI / group.length)) : 0
    const ringRadius = Math.max(
      TYPE_RING_BASE + typeIndex * TYPE_RING_GAP,
      capacityRadius,
      previousRadius > 0 ? previousRadius + globalSpacing : 0
    )
    const ordered = adjacency === null ? group : orderRootsByAdjacency(group, adjacency)

    for (let index = 0; index < ordered.length; index += 1) {
      const node = ordered[index]
      if (positions.has(node.id)) continue
      const angle = (index / ordered.length) * TWO_PI + typeIndex * 0.73
      positions.set(node.id, {
        x: Math.cos(angle) * ringRadius,
        y: Math.sin(angle) * ringRadius
      })
    }
    previousRadius = ringRadius
  }

  // 父节点优先：先保证父链位置，再让子节点围绕父节点均匀铺开。
  const childSlots = buildChildSlots(nodes, parentById)
  const order = collectParentFirstOrder(nodes, parentById)
  for (const node of order) {
    if (positions.has(node.id)) continue

    const parentId = parentById.get(node.id)
    const parentPosition = parentId === undefined ? undefined : positions.get(parentId)
    const slot = childSlots.get(node.id)
    if (parentPosition !== undefined && slot !== undefined) {
      const angle = (slot.index / slot.count) * TWO_PI + slot.phase
      positions.set(node.id, {
        x: parentPosition.x + Math.cos(angle) * slot.radius,
        y: parentPosition.y + Math.sin(angle) * slot.radius
      })
      continue
    }
    positions.set(node.id, fallbackSeed(node))
  }

  return positions
}
