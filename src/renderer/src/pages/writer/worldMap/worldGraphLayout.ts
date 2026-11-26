/**
 * 四类关系图 · 「势力聚簇 + 货架」确定性布局（纯函数，无 React / IPC / DOM）。
 *
 * 布局口径：
 * 1. 世界观节点单独成簇，排在最顶部：一行放得下就横排，否则收成小环；
 * 2. 每个势力一个簇：势力 hub 在中心，成员角色围环，物品挂在主人外侧的卫星环；
 *    势力层级只决定簇的分组与 DFS 顺序（父势力簇、子势力簇不互相嵌套）；
 * 3. 无势力归属的角色 / 物品进「未归属」簇（网格）；
 * 4. 完全无边节点进底部「未连线」托盘（复用人物关系图的托盘几何）；
 * 5. 势力家族按总尺寸降序、家族内按层级 DFS 顺序做货架排布，超宽换行；
 * 6. 跨簇边不参与布局，只由画布按节点坐标画线。
 *
 * 节点坐标输出**卡片中心点**（画布坐标，原点为左上角）；簇包围盒输出左上角与尺寸。
 * 所有排序均为数值 / 字符串直接比较，同一输入输出完全一致。
 *
 * 簇内几何在 `worldGraphClusters.ts`，层级 / 归属解析在 `worldGraphHierarchy.ts`，
 * 公共选项与内部模型在 `worldGraphLayoutModel.ts`。
 */
import {
  GRAPH_UNLINKED_SECTION_GAP,
  GRAPH_UNLINKED_TITLE_HEIGHT,
  layoutUnlinkedTray,
  packShelf
} from '../graphLayoutPrimitives'
import {
  buildFactionCluster,
  buildUnassignedCluster,
  buildWorldviewCluster
} from './worldGraphClusters'
import {
  buildFactionHierarchy,
  collectItemOwner,
  collectMemberFaction,
  resolveItemFactionId
} from './worldGraphHierarchy'
import { resolveLayoutOptions } from './worldGraphLayoutModel'
import type {
  ClusterBuild,
  WorldGraphClusterKind,
  WorldGraphLayoutOptions
} from './worldGraphLayoutModel'
import { WORLD_GRAPH_ENTITY_TYPE_ORDER } from './worldGraph'
import type { WorldGraph, WorldGraphNode } from './worldGraph'

export { WORLD_GRAPH_NODE_HEIGHT, WORLD_GRAPH_NODE_WIDTH } from './worldGraphLayoutModel'
export type { WorldGraphClusterKind, WorldGraphLayoutOptions } from './worldGraphLayoutModel'

/** 布局后的节点：在数据节点上补充中心坐标、卡片尺寸与所属簇。 */
export interface WorldGraphLayoutNode extends WorldGraphNode {
  /** 卡片中心点 x（画布坐标）。 */
  x: number
  /** 卡片中心点 y（画布坐标）。 */
  y: number
  width: number
  height: number
  /** 所属簇下标；未连线节点为 -1。 */
  clusterId: number
}

/** 簇背景包围盒（左上角 + 尺寸，画布坐标）。 */
export interface WorldGraphClusterLayout {
  /** 与 `clusters` 数组下标一致。 */
  id: number
  kind: WorldGraphClusterKind
  /** 势力 hub id；世界观 / 未归属簇为 null。 */
  hubId: number | null
  /** 势力家族根 id；非势力簇为 null。 */
  familyId: number | null
  /** 主父势力簇 id；根势力 / 非势力簇为 null。 */
  parentClusterId: number | null
  /** 势力层级深度（根为 0）。 */
  depth: number
  /** 势力层级 DFS 序号（父在子前、兄弟按关系行 id）。 */
  hierarchyOrder: number
  /** 簇内节点 id：势力簇 hub 在前，其余按 id / 物品卫星顺序。 */
  nodeIds: number[]
  x: number
  y: number
  width: number
  height: number
}

/** 画布内未连线托盘（标题带 + 卡片行）。 */
export interface WorldGraphUnlinkedArea {
  x: number
  y: number
  width: number
  titleHeight: number
  height: number
}

export interface WorldGraphLayout {
  /** 主画布节点（不含未连线节点），按簇顺序输出。 */
  nodes: WorldGraphLayoutNode[]
  /** 顶部世界观簇 + 按货架顺序排列的势力 / 未归属簇。 */
  clusters: WorldGraphClusterLayout[]
  /** 底部未连线节点（`clusterId` 固定为 -1）。 */
  unlinkedNodes: WorldGraphLayoutNode[]
  /** 未连线托盘几何；没有未连线节点时为 null。 */
  unlinkedArea: WorldGraphUnlinkedArea | null
  width: number
  height: number
}

/** 势力家族分组：家族按总尺寸降序，家族内按层级 DFS 顺序。 */
function orderFactionClusters(clusters: readonly ClusterBuild[]): ClusterBuild[] {
  const byFamily = new Map<number, ClusterBuild[]>()
  for (const cluster of clusters) {
    const familyId = cluster.familyId ?? cluster.hubId ?? 0
    const list = byFamily.get(familyId)
    if (list) list.push(cluster)
    else byFamily.set(familyId, [cluster])
  }

  const groups = [...byFamily.entries()].map(([familyId, list]) => {
    list.sort(
      (left, right) =>
        left.hierarchyOrder - right.hierarchyOrder || (left.hubId ?? 0) - (right.hubId ?? 0)
    )
    const area = list.reduce((sum, cluster) => sum + cluster.width * cluster.height, 0)
    return { familyId, list, area }
  })
  groups.sort((left, right) => right.area - left.area || left.familyId - right.familyId)
  return groups.flatMap((group) => group.list)
}

/** 布局四类关系图（主画布；未连线节点不参与）。 */
export function layoutWorldGraph(
  graph: WorldGraph,
  options: WorldGraphLayoutOptions = {}
): WorldGraphLayout {
  const opts = resolveLayoutOptions(options)
  const nodeById = new Map<number, WorldGraphNode>()
  for (const node of graph.nodes) nodeById.set(node.id, node)
  for (const type of WORLD_GRAPH_ENTITY_TYPE_ORDER) {
    for (const node of graph.unlinked[type]) nodeById.set(node.id, node)
  }

  const connected = graph.nodes
  const worldviewIds = connected
    .filter((node) => node.type === 'worldview')
    .map((node) => node.id)
    .sort((left, right) => left - right)
  const factionIds = connected
    .filter((node) => node.type === 'faction')
    .map((node) => node.id)
    .sort((left, right) => left - right)
  const factionSet = new Set(factionIds)

  const hierarchy = buildFactionHierarchy(factionIds, graph.edges)
  const memberFaction = collectMemberFaction(graph.edges, nodeById)
  const ownerOf = collectItemOwner(graph.edges, nodeById)

  const membersByFaction = new Map<number, number[]>()
  const assignedCharacters = new Set<number>()
  for (const node of connected) {
    if (node.type !== 'character') continue
    const factionId = memberFaction.get(node.id)
    if (factionId === undefined || !factionSet.has(factionId)) continue
    assignedCharacters.add(node.id)
    const list = membersByFaction.get(factionId)
    if (list) list.push(node.id)
    else membersByFaction.set(factionId, [node.id])
  }
  for (const list of membersByFaction.values()) list.sort((left, right) => left - right)

  const itemsByFaction = new Map<number, number[]>()
  const assignedItems = new Set<number>()
  for (const node of connected) {
    if (node.type !== 'item') continue
    const factionId = resolveItemFactionId(
      node.id,
      ownerOf,
      memberFaction,
      nodeById,
      factionSet,
      new Set()
    )
    if (factionId === null) continue
    assignedItems.add(node.id)
    const list = itemsByFaction.get(factionId)
    if (list) list.push(node.id)
    else itemsByFaction.set(factionId, [node.id])
  }
  for (const list of itemsByFaction.values()) list.sort((left, right) => left - right)

  const unassignedIds: number[] = []
  for (const node of connected) {
    if (node.type === 'character' && !assignedCharacters.has(node.id)) {
      unassignedIds.push(node.id)
    } else if (node.type === 'item' && !assignedItems.has(node.id)) {
      unassignedIds.push(node.id)
    }
  }

  const factionClusters: ClusterBuild[] = []
  for (const factionId of factionIds) {
    const hub = nodeById.get(factionId)
    if (!hub) continue
    factionClusters.push(
      buildFactionCluster(
        hub,
        membersByFaction.get(factionId) ?? [],
        itemsByFaction.get(factionId) ?? [],
        nodeById,
        ownerOf,
        hierarchy,
        opts
      )
    )
  }

  const worldviewCluster = buildWorldviewCluster(worldviewIds, nodeById, opts)
  const unassignedCluster = buildUnassignedCluster(unassignedIds, nodeById, ownerOf, opts)
  const shelfClusters = orderFactionClusters(factionClusters)
  if (unassignedCluster) shelfClusters.push(unassignedCluster)

  const worldviewHeight = worldviewCluster?.height ?? 0
  const shelfY = opts.padding + (worldviewCluster ? worldviewHeight + opts.worldviewGap : 0)
  const shelf = packShelf(
    shelfClusters.map((cluster) => ({ width: cluster.width, height: cluster.height })),
    {
      maxWidth: opts.maxWidth,
      minContentWidth: 0,
      gapX: opts.clusterGapX,
      gapY: opts.clusterGapY,
      padding: opts.padding,
      originX: opts.padding,
      originY: shelfY
    }
  )

  const clusters: WorldGraphClusterLayout[] = []
  const nodes: WorldGraphLayoutNode[] = []
  let nextClusterId = 0

  const pushNodes = (
    cluster: ClusterBuild,
    clusterId: number,
    originX: number,
    originY: number
  ): void => {
    for (const local of cluster.nodes) {
      nodes.push({
        ...local.node,
        x: originX + local.x,
        y: originY + local.y,
        width: opts.nodeWidth,
        height: opts.nodeHeight,
        clusterId
      })
    }
  }

  if (worldviewCluster) {
    const clusterId = nextClusterId
    nextClusterId += 1
    clusters.push({
      id: clusterId,
      kind: 'worldview',
      hubId: null,
      familyId: null,
      parentClusterId: null,
      depth: 0,
      hierarchyOrder: 0,
      nodeIds: worldviewCluster.nodes.map((entry) => entry.node.id),
      x: opts.padding,
      y: opts.padding,
      width: worldviewCluster.width,
      height: worldviewCluster.height
    })
    pushNodes(worldviewCluster, clusterId, opts.padding, opts.padding)
  }

  const clusterIdByHub = new Map<number, number>()
  const clusterIds = new Map<ClusterBuild, number>()
  for (const cluster of shelfClusters) {
    const clusterId = nextClusterId
    nextClusterId += 1
    clusterIds.set(cluster, clusterId)
    if (cluster.hubId !== null) clusterIdByHub.set(cluster.hubId, clusterId)
  }

  shelfClusters.forEach((cluster, index) => {
    const clusterId = clusterIds.get(cluster)
    const placement = shelf.placements[index]
    if (clusterId === undefined || !placement) return
    clusters.push({
      id: clusterId,
      kind: cluster.kind,
      hubId: cluster.hubId,
      familyId: cluster.familyId,
      parentClusterId:
        cluster.parentFactionId === null
          ? null
          : (clusterIdByHub.get(cluster.parentFactionId) ?? null),
      depth: cluster.depth,
      hierarchyOrder: cluster.hierarchyOrder,
      nodeIds: cluster.nodes.map((entry) => entry.node.id),
      x: placement.x,
      y: placement.y,
      width: cluster.width,
      height: cluster.height
    })
    pushNodes(cluster, clusterId, placement.x, placement.y)
  })

  const worldviewBottom = worldviewCluster ? opts.padding + worldviewCluster.height : 0
  const shelfBottom = shelfClusters.length > 0 ? shelfY + shelf.contentHeight : 0
  const mainBottom = Math.max(worldviewBottom, shelfBottom)
  const mainWidth = Math.max(worldviewCluster?.width ?? 0, shelf.contentWidth)

  const unlinkedList: WorldGraphNode[] = []
  for (const type of WORLD_GRAPH_ENTITY_TYPE_ORDER) {
    unlinkedList.push(...graph.unlinked[type])
  }

  let unlinkedNodes: WorldGraphLayoutNode[] = []
  let unlinkedArea: WorldGraphUnlinkedArea | null = null
  if (unlinkedList.length > 0) {
    const trayY = mainBottom > 0 ? mainBottom + GRAPH_UNLINKED_SECTION_GAP : opts.padding
    const tray = layoutUnlinkedTray({
      count: unlinkedList.length,
      x: opts.padding,
      y: trayY,
      minWidth: mainWidth,
      maxWidth: opts.maxWidth,
      nodeWidth: opts.nodeWidth,
      nodeHeight: opts.nodeHeight,
      nodeGap: opts.nodeGap,
      titleHeight: GRAPH_UNLINKED_TITLE_HEIGHT
    })
    if (tray) {
      unlinkedArea = tray.area
      unlinkedNodes = unlinkedList.map((node, index) => ({
        ...node,
        ...tray.centers[index],
        width: opts.nodeWidth,
        height: opts.nodeHeight,
        clusterId: -1
      }))
    }
  }

  const contentBottom = unlinkedArea
    ? unlinkedArea.y + unlinkedArea.height
    : mainBottom > 0
      ? mainBottom
      : opts.padding

  return {
    nodes,
    clusters,
    unlinkedNodes,
    unlinkedArea,
    width: Math.max(mainWidth, unlinkedArea?.width ?? 0) + opts.padding * 2,
    height: contentBottom + opts.padding
  }
}
