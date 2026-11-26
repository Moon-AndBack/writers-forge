/**
 * 人物关系图 · 确定性布局（纯函数，无 React / DOM / 第三方依赖）。
 *
 * 布局分三步：
 * 1. 按弱连通把节点分成若干分量；
 * 2. 分量内用「贪心邻接」排序：从最小 id 出发，优先沿未访问邻居前进，走不通时回到已访问
 *    链上最近的扩展点，保证相邻节点在环上尽量靠近；
 * 3. 每个分量均匀铺在圆环上，再按大小降序做货架排布（超宽换行）。
 *
 * 节点坐标输出**卡片中心点**（画布局部坐标，原点为左上角）；分量包围盒输出左上角与尺寸。
 * 孤立角色（`graph.unlinked`）在主图下方单独成区（标题带 + 多行卡片），坐标同为画布局部
 * 坐标，随画布一起缩放 / 平移。所有排序均为数值 / 字符串直接比较，同一输入输出完全一致。
 *
 * 环半径 / 货架排布 / 未连线托盘几何已抽到 `../graphLayoutPrimitives.ts`，与世界观四类图
 * 共用；抽取只搬运公式，本文件输出与抽取前逐字等价。
 */
import {
  GRAPH_NODE_HEIGHT,
  GRAPH_NODE_WIDTH,
  GRAPH_UNLINKED_SECTION_GAP,
  GRAPH_UNLINKED_TITLE_HEIGHT,
  layoutUnlinkedTray,
  packShelf,
  ringRadius
} from '../graphLayoutPrimitives'
import type { CharacterGraph, CharacterGraphEdge, CharacterGraphNode } from './characterGraph'

/** 节点卡假设尺寸（与设定档案卡密度约束一致）。 */
export const CHARACTER_GRAPH_NODE_WIDTH = GRAPH_NODE_WIDTH
export const CHARACTER_GRAPH_NODE_HEIGHT = GRAPH_NODE_HEIGHT

/** 布局默认值；调用方通常只需要覆盖 `maxWidth`（实测视口宽）。 */
const DEFAULT_NODE_GAP = 28
const DEFAULT_COMPONENT_GAP_X = 64
const DEFAULT_COMPONENT_GAP_Y = 64
const DEFAULT_PADDING = 48
const DEFAULT_MAX_WIDTH = 1600
const DEFAULT_MIN_RING_RADIUS = 96

export interface CharacterGraphLayoutOptions {
  nodeWidth?: number
  nodeHeight?: number
  /** 环上相邻卡片的净间距（按卡片长边估算弦长）。 */
  nodeGap?: number
  componentGapX?: number
  componentGapY?: number
  /** 画布四缘留白。 */
  padding?: number
  /** 画布可用总宽（含留白）；分量本身超宽时独占一行并允许横向溢出。 */
  maxWidth?: number
  /** 环半径下限。 */
  minRingRadius?: number
}

/** 布局后的节点：在数据节点上补充中心坐标、卡片尺寸与所属分量。 */
export interface CharacterGraphLayoutNode extends CharacterGraphNode {
  /** 卡片中心点 x（画布坐标）。 */
  x: number
  /** 卡片中心点 y（画布坐标）。 */
  y: number
  width: number
  height: number
  /** 所属连通分量（`components` 数组下标）；未连线角色为 -1。 */
  componentId: number
}

/** 连通分量包围盒（左上角 + 尺寸，画布坐标）。 */
export interface CharacterGraphComponentLayout {
  id: number
  /** 分量内节点 id（环上顺序）。 */
  nodeIds: number[]
  edgeCount: number
  x: number
  y: number
  width: number
  height: number
  /** 环半径；单节点分量为 0。 */
  radius: number
}

/** 画布内未连线区（标题带 + 卡片行，画布坐标）。 */
export interface CharacterGraphUnlinkedArea {
  /** 标题带左缘（内容区左缘）。 */
  x: number
  /** 标题带顶部。 */
  y: number
  /** 标题带与分隔线宽度（覆盖整块内容区）。 */
  width: number
  /** 标题带高度（含底部分隔线）。 */
  titleHeight: number
  /** 标题带 + 全部卡片行总高。 */
  height: number
}

export interface CharacterGraphLayout {
  /** 主画布节点（不含孤立角色）。 */
  nodes: CharacterGraphLayoutNode[]
  /** 主图下方的未连线角色节点（`componentId` 固定为 -1）。 */
  unlinkedNodes: CharacterGraphLayoutNode[]
  /** 未连线区几何；没有孤立角色时为 null。 */
  unlinkedArea: CharacterGraphUnlinkedArea | null
  /** 按货架顺序排列的分量。 */
  components: CharacterGraphComponentLayout[]
  /** 画布总宽（含留白）。 */
  width: number
  /** 画布总高（含留白）。 */
  height: number
}

interface SizedComponent {
  ids: number[]
  edgeCount: number
  radius: number
  width: number
  height: number
}

/** 取第一个未访问邻居（邻接表已按 id 升序）。 */
function firstUnvisited(
  neighbors: readonly number[] | undefined,
  visited: ReadonlySet<number>
): number | undefined {
  if (!neighbors) return undefined
  for (const id of neighbors) {
    if (!visited.has(id)) return id
  }
  return undefined
}

/**
 * 分量内贪心邻接排序：沿当前节点未访问邻居走，走不通时回到已访问链上
 * 最近的扩展点；仍无扩展点时取剩余最小 id（正常连通分量不会走到）。
 */
function orderComponent(
  members: readonly number[],
  adjacency: ReadonlyMap<number, readonly number[]>
): number[] {
  const visited = new Set<number>()
  const order: number[] = []
  let current: number | undefined = members[0]

  while (order.length < members.length && current !== undefined) {
    visited.add(current)
    order.push(current)

    let next = firstUnvisited(adjacency.get(current), visited)
    if (next === undefined) {
      for (const visitedId of order) {
        next = firstUnvisited(adjacency.get(visitedId), visited)
        if (next !== undefined) break
      }
    }
    if (next === undefined) next = members.find((id) => !visited.has(id))
    current = next
  }

  return order
}

/** 按弱连通分组，并对每个分量做确定性环序。 */
function buildComponentOrders(
  nodeIds: readonly number[],
  edges: readonly CharacterGraphEdge[]
): number[][] {
  const neighborSets = new Map<number, Set<number>>()
  for (const id of nodeIds) neighborSets.set(id, new Set<number>())
  for (const edge of edges) {
    if (edge.from === edge.to) continue
    neighborSets.get(edge.from)?.add(edge.to)
    neighborSets.get(edge.to)?.add(edge.from)
  }

  const adjacency = new Map<number, number[]>()
  for (const [id, neighbors] of neighborSets) {
    adjacency.set(
      id,
      [...neighbors].sort((left, right) => left - right)
    )
  }

  const visited = new Set<number>()
  const components: number[][] = []
  for (const start of nodeIds) {
    if (visited.has(start)) continue
    const members: number[] = []
    const queue: number[] = [start]
    visited.add(start)
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const id = queue[cursor]
      members.push(id)
      for (const neighbor of adjacency.get(id) ?? []) {
        if (visited.has(neighbor)) continue
        visited.add(neighbor)
        queue.push(neighbor)
      }
    }
    members.sort((left, right) => left - right)
    components.push(orderComponent(members, adjacency))
  }
  return components
}

/** 布局人物关系图（主画布；孤立节点不参与）。 */
export function layoutCharacterGraph(
  graph: CharacterGraph,
  options: CharacterGraphLayoutOptions = {}
): CharacterGraphLayout {
  const nodeWidth = options.nodeWidth ?? CHARACTER_GRAPH_NODE_WIDTH
  const nodeHeight = options.nodeHeight ?? CHARACTER_GRAPH_NODE_HEIGHT
  const nodeGap = options.nodeGap ?? DEFAULT_NODE_GAP
  const componentGapX = options.componentGapX ?? DEFAULT_COMPONENT_GAP_X
  const componentGapY = options.componentGapY ?? DEFAULT_COMPONENT_GAP_Y
  const padding = options.padding ?? DEFAULT_PADDING
  const maxWidth = options.maxWidth ?? DEFAULT_MAX_WIDTH
  const minRingRadius = options.minRingRadius ?? DEFAULT_MIN_RING_RADIUS

  const nodeIds = graph.nodes.map((node) => node.id)
  const orders = buildComponentOrders(nodeIds, graph.edges)

  const componentOf = new Map<number, number>()
  orders.forEach((ids, index) => {
    for (const id of ids) componentOf.set(id, index)
  })
  const edgeCounts = new Array<number>(orders.length).fill(0)
  for (const edge of graph.edges) {
    const index = componentOf.get(edge.from)
    if (index !== undefined && index === componentOf.get(edge.to)) edgeCounts[index] += 1
  }

  const sized: SizedComponent[] = orders.map((ids, index) => {
    const radius = ringRadius(
      ids.length,
      edgeCounts[index],
      nodeWidth,
      nodeHeight,
      nodeGap,
      minRingRadius
    )
    return {
      ids,
      edgeCount: edgeCounts[index],
      radius,
      width: radius * 2 + nodeWidth,
      height: radius * 2 + nodeHeight
    }
  })
  // 大分量在前；同大小按分量内最小 id，保证书架顺序稳定。
  sized.sort((left, right) => right.ids.length - left.ids.length || left.ids[0] - right.ids[0])

  const shelf = packShelf(
    sized.map((component) => ({ width: component.width, height: component.height })),
    {
      maxWidth,
      minContentWidth: nodeWidth,
      gapX: componentGapX,
      gapY: componentGapY,
      padding
    }
  )
  const nodes: CharacterGraphLayoutNode[] = []
  const components: CharacterGraphComponentLayout[] = []
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]))

  sized.forEach((component, componentId) => {
    const placement = shelf.placements[componentId]
    const x = placement.x
    const y = placement.y
    components.push({
      id: componentId,
      nodeIds: component.ids,
      edgeCount: component.edgeCount,
      x,
      y,
      width: component.width,
      height: component.height,
      radius: component.radius
    })

    const centerX = x + component.width / 2
    const centerY = y + component.height / 2
    const step = (Math.PI * 2) / component.ids.length
    component.ids.forEach((id, index) => {
      const node = nodeById.get(id)
      if (!node) return
      const angle = -Math.PI / 2 + index * step
      nodes.push({
        ...node,
        x: centerX + component.radius * Math.cos(angle),
        y: centerY + component.radius * Math.sin(angle),
        width: nodeWidth,
        height: nodeHeight,
        componentId
      })
    })
  })

  const hasComponents = components.length > 0
  const mainHeight = shelf.contentHeight
  const contentWidth = shelf.contentWidth

  let unlinkedNodes: CharacterGraphLayoutNode[] = []
  let unlinkedArea: CharacterGraphUnlinkedArea | null = null
  if (graph.unlinked.length > 0) {
    const areaY = padding + mainHeight + (hasComponents ? GRAPH_UNLINKED_SECTION_GAP : 0)
    const tray = layoutUnlinkedTray({
      count: graph.unlinked.length,
      x: padding,
      y: areaY,
      minWidth: contentWidth,
      maxWidth,
      nodeWidth,
      nodeHeight,
      nodeGap,
      titleHeight: GRAPH_UNLINKED_TITLE_HEIGHT
    })
    if (tray) {
      unlinkedArea = tray.area
      unlinkedNodes = graph.unlinked.map((node, index) => ({
        ...node,
        ...tray.centers[index],
        width: nodeWidth,
        height: nodeHeight,
        componentId: -1
      }))
    }
  }

  return {
    nodes,
    unlinkedNodes,
    unlinkedArea,
    components,
    width: Math.max(contentWidth, unlinkedArea?.width ?? 0) + padding * 2,
    height:
      mainHeight +
      (unlinkedArea ? (hasComponents ? GRAPH_UNLINKED_SECTION_GAP : 0) + unlinkedArea.height : 0) +
      padding * 2
  }
}
