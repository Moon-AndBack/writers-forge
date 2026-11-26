/**
 * 世界观四类图 · 筛选 / 搜索的纯计算（无 React / IPC / DOM）。
 *
 * 可见性口径：
 * - 类型开关只影响节点（含未连线托盘）；关系开关只影响边，不把节点移入托盘；
 * - 边必须两端节点均可见才显示；
 * - 未连线节点额外受「显示未连线节点」开关控制（默认显示）；
 * - 筛选只产生可见集合，不修改布局坐标，因此不会触发重新布局 / fit。
 */
import type {
  WorldGraphEdge,
  WorldGraphEntityType,
  WorldGraphGroup,
  WorldGraphNode
} from './worldGraph'

export type WorldMapTypeVisibility = Record<WorldGraphEntityType, boolean>
export type WorldMapGroupVisibility = Record<WorldGraphGroup, boolean>

export interface WorldMapFilterState {
  types: WorldMapTypeVisibility
  groups: WorldMapGroupVisibility
  showUnlinked: boolean
}

/** 默认全开：四类节点、四组关系、未连线托盘均显示。 */
export function createDefaultWorldMapFilters(): WorldMapFilterState {
  return {
    types: { worldview: true, faction: true, character: true, item: true },
    groups: { hierarchy: true, belonging: true, character: true, other: true },
    showUnlinked: true
  }
}

/** 节点可见性：类型开关 + 未连线开关；关系开关不参与节点可见性。 */
export function isWorldMapNodeVisible(
  node: Pick<WorldGraphNode, 'type' | 'degree'>,
  filters: WorldMapFilterState
): boolean {
  if (!filters.types[node.type]) return false
  return node.degree > 0 || filters.showUnlinked
}

/** 边可见性：所属关系组开启，且两端节点都在可见集合内。 */
export function filterWorldMapEdges(
  edges: readonly WorldGraphEdge[],
  visibleNodeIds: ReadonlySet<number>,
  groups: WorldMapGroupVisibility
): WorldGraphEdge[] {
  return edges.filter(
    (edge) => groups[edge.group] && visibleNodeIds.has(edge.from) && visibleNodeIds.has(edge.to)
  )
}

/** 名称 + 别名 + 子类的大小写不敏感子串匹配；空查询返回空结果。 */
export function searchWorldMapNodes<T extends Pick<WorldGraphNode, 'name' | 'subType' | 'aliases'>>(
  nodes: readonly T[],
  query: string
): T[] {
  const needle = query.trim().toLowerCase()
  if (needle === '') return []
  return nodes.filter((node) => {
    if (node.name.trim().toLowerCase().includes(needle)) return true
    if (node.subType.trim().toLowerCase().includes(needle)) return true
    return node.aliases.some((alias) => alias.trim().toLowerCase().includes(needle))
  })
}
