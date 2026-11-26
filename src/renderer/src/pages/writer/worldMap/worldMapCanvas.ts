/**
 * 全书关系大图 → CanvasGraph 适配器（纯函数，无 React / DOM / i18n）。
 *
 * 口径：
 * - 节点保留四类实体，形状固定为世界观圆角矩形 / 势力圆角矩形 / 人物圆形 / 物品六边形；
 *   节点 `chipClass` 优先按 `presetKey` 取预设子类色（自定义 / 未分类回退
 *   `.chip-m-<type>` 模块色），由 CanvasGraph 的 chip 解析器读取。
 * - `parentId` 先取层级边（`superior` / `subordinate` 归一后的 parent → child），
 *   再取归属边（角色 → 势力、物品 → 主人、成员 → 世界观等）；同一 child 多候选时
 *   按类型优先级 + 关系行 id 取一条，并跳过会成环的候选。
 * - 世界观 / 势力显式可折叠；人物 / 物品不因拥有下属而获得折叠徽标。
 * - 边保留四组关系：层级 / 归属 / 人物 / 其他；线型由组定义提供，归属与其余边
 *   沿用数据方向画箭头；可判长幼的兄弟姐妹（存储仍对称）也按 `from → to` 画单向箭头。
 *
 * 模型只描述业务数据，不包含坐标 / 相机 / 筛选；可见集由 CanvasGraph 统一计算。
 */
import type {
  CanvasGraphEdge,
  CanvasGraphEdgeDash,
  CanvasGraphGroupDef,
  CanvasGraphModel,
  CanvasGraphNode,
  CanvasGraphNodeShape,
  CanvasGraphTypeDef
} from '../../../components/graph-canvas'
import { entityChipClass } from '../dossier/relationChip'
import { hasKnownSiblingOrder } from '../dossier/relationKin'
import { WORLD_GRAPH_ENTITY_TYPE_ORDER, WORLD_GRAPH_GROUP_ORDER } from './worldGraph'
import type {
  WorldGraph,
  WorldGraphEdge,
  WorldGraphEntityType,
  WorldGraphGroup,
  WorldGraphNode
} from './worldGraph'

/** 适配器需要的界面文案（由调用方通过 i18n / 关系标签 hook 提供）。 */
export interface WorldMapCanvasLabels {
  typeLabel: (type: WorldGraphEntityType) => string
  groupLabel: (group: WorldGraphGroup) => string
  /** 人物 / 其他关系的语义标签：亲缘称谓优先，其次关系类型名；未知码返回空串。 */
  relationLabel: (edge: WorldGraphEdge, from: WorldGraphNode, to: WorldGraphNode) => string
  /** 层级边名：按原始码取发起方称谓（`superior` → 上级，`subordinate` → 下级）。 */
  edgeSuperior: string
  edgeSubordinate: string
  /** 平级边名。 */
  edgePeer: string
  /** 归属边名。 */
  edgeBelonging: string
  /** 其他组兜底：类型名与原始码都为空时使用。 */
  edgeOther: string
  /** 空名称兜底（`worldMap.unnamed`）。 */
  unnamed: string
}

/** 四类节点的固定形状。 */
const WORLD_MAP_NODE_SHAPES: Readonly<Record<WorldGraphEntityType, CanvasGraphNodeShape>> = {
  worldview: 'roundRect',
  faction: 'roundRect',
  character: 'circle',
  item: 'itemHexagon'
}

/** 四组关系的线型，沿用旧画布 / 左栏图例口径。 */
const WORLD_MAP_GROUP_DASHES: Readonly<Record<WorldGraphGroup, CanvasGraphEdgeDash>> = {
  hierarchy: 'solid',
  belonging: 'dashed',
  character: 'solid',
  other: 'dotted'
}

/** 可折叠类型：只允许世界观 / 势力。 */
const WORLD_MAP_COLLAPSIBLE_TYPES: ReadonlySet<WorldGraphEntityType> = new Set([
  'worldview',
  'faction'
])

interface ParentCandidate {
  parentId: number
  edgeId: number
  priority: number
}

/** 层级边优先级：同类层级（势力 → 势力 / 世界观 → 世界观）优先于跨类型层级。 */
function hierarchyPriority(
  childType: WorldGraphEntityType,
  parentType: WorldGraphEntityType
): number {
  if (childType === parentType && (childType === 'faction' || childType === 'worldview')) {
    return 0
  }
  return 1
}

/** 归属边优先级：角色优先挂势力，物品按 角色 → 势力 → 物品 → 世界观 取主人。 */
function belongingPriority(
  memberType: WorldGraphEntityType,
  ownerType: WorldGraphEntityType
): number {
  if (memberType === 'character') {
    if (ownerType === 'faction') return 0
    if (ownerType === 'worldview') return 1
    return 2
  }
  if (memberType === 'item') {
    if (ownerType === 'character') return 0
    if (ownerType === 'faction') return 1
    if (ownerType === 'item') return 2
    if (ownerType === 'worldview') return 3
    return 4
  }
  if (memberType === 'faction') {
    if (ownerType === 'worldview') return 0
    if (ownerType === 'faction') return 1
    return 2
  }
  return 0
}

/** 把 `childId` 挂到 `parentId` 是否会形成环（沿已确定的父链回溯）。 */
function wouldCreateCycle(
  childId: number,
  parentId: number,
  parentOf: ReadonlyMap<number, number>
): boolean {
  let cursor: number | undefined = parentId
  const seen = new Set<number>()
  while (cursor !== undefined && !seen.has(cursor)) {
    if (cursor === childId) return true
    seen.add(cursor)
    cursor = parentOf.get(cursor)
  }
  return false
}

/** 在候选父节点中按优先级 / 边 id 取第一个不成环者。 */
function pickParent(
  childId: number,
  candidates: readonly ParentCandidate[],
  parentOf: ReadonlyMap<number, number>
): number | null {
  const sorted = [...candidates].sort(
    (left, right) => left.priority - right.priority || left.edgeId - right.edgeId
  )
  for (const candidate of sorted) {
    if (candidate.parentId === childId) continue
    if (wouldCreateCycle(childId, candidate.parentId, parentOf)) continue
    return candidate.parentId
  }
  return null
}

function pushCandidate(
  groups: Map<number, ParentCandidate[]>,
  childId: number,
  candidate: ParentCandidate
): void {
  const list = groups.get(childId)
  if (list === undefined) groups.set(childId, [candidate])
  else list.push(candidate)
}

/** 四类节点平铺：已连线节点在前，未连线节点按类型 / id 顺序接在后面。 */
export function collectWorldMapNodes(graph: WorldGraph): WorldGraphNode[] {
  const nodes: WorldGraphNode[] = [...graph.nodes]
  for (const type of WORLD_GRAPH_ENTITY_TYPE_ORDER) {
    nodes.push(...graph.unlinked[type])
  }
  return nodes
}

/**
 * 计算节点 → 父节点映射。
 *
 * 层级边（parent → child）先于归属边；多候选按类型优先级和关系行 id 稳定取一条，
 * 环候选跳过。页面搜索定位时也复用该映射展开折叠祖先。
 */
export function buildWorldMapParentMap(graph: WorldGraph): ReadonlyMap<number, number> {
  const nodeById = new Map<number, WorldGraphNode>()
  for (const node of collectWorldMapNodes(graph)) nodeById.set(node.id, node)

  const hierarchyByChild = new Map<number, ParentCandidate[]>()
  const belongingByChild = new Map<number, ParentCandidate[]>()

  for (const edge of graph.edges) {
    if (edge.from === edge.to) continue
    const from = nodeById.get(edge.from)
    const to = nodeById.get(edge.to)
    if (from === undefined || to === undefined) continue

    if (edge.group === 'hierarchy' && edge.directed) {
      // 层级边已归一为 parent → child（subordinate 也已翻转）。
      pushCandidate(hierarchyByChild, edge.to, {
        parentId: edge.from,
        edgeId: edge.id,
        priority: hierarchyPriority(to.type, from.type)
      })
      continue
    }

    if (edge.group === 'belonging') {
      // 归属边已归一为成员 → 主人（角色 → 势力 / 物品 → 持有者等）。
      pushCandidate(belongingByChild, edge.from, {
        parentId: edge.to,
        edgeId: edge.id,
        priority: belongingPriority(from.type, to.type)
      })
    }
  }

  const parentOf = new Map<number, number>()
  const childIds = new Set<number>()
  for (const id of hierarchyByChild.keys()) childIds.add(id)
  for (const id of belongingByChild.keys()) childIds.add(id)

  for (const childId of [...childIds].sort((left, right) => left - right)) {
    const hierarchyParent = pickParent(childId, hierarchyByChild.get(childId) ?? [], parentOf)
    if (hierarchyParent !== null) {
      parentOf.set(childId, hierarchyParent)
      continue
    }
    const belongingParent = pickParent(childId, belongingByChild.get(childId) ?? [], parentOf)
    if (belongingParent !== null) parentOf.set(childId, belongingParent)
  }

  return parentOf
}

/**
 * 展开指定节点的全部折叠祖先：返回去掉祖先后的集合；无变化时返回原集合，
 * 便于受控 state 直接做引用比较。
 */
export function revealWorldMapNode(
  parentById: ReadonlyMap<number, number>,
  collapsedIds: ReadonlySet<number>,
  id: number
): ReadonlySet<number> {
  if (collapsedIds.size === 0) return collapsedIds

  let next: Set<number> | null = null
  let parentId = parentById.get(id)
  const seen = new Set<number>()
  while (parentId !== undefined && !seen.has(parentId)) {
    seen.add(parentId)
    if (collapsedIds.has(parentId)) {
      if (next === null) next = new Set(collapsedIds)
      next.delete(parentId)
    }
    parentId = parentById.get(parentId)
  }
  return next ?? collapsedIds
}

/**
 * 关系边名：层级按原始码取发起方称谓，归属 / 平级取固定组名，人物关系取
 * 亲缘称谓或类型名；其他组依次回退类型名、原始码、自定义关系。统一 trim，
 * 空串不写入模型。
 */
function resolveWorldMapEdgeLabel(
  edge: WorldGraphEdge,
  from: WorldGraphNode,
  to: WorldGraphNode,
  labels: WorldMapCanvasLabels
): string | undefined {
  const relationLabel = labels.relationLabel(edge, from, to).trim()
  let label: string
  switch (edge.labelKind) {
    case 'hierarchy':
      // 按存储行原始码，不按归一后的 from → to 猜方向。
      label = edge.sourceCode === 'subordinate' ? labels.edgeSubordinate : labels.edgeSuperior
      break
    case 'peer':
      label = labels.edgePeer
      break
    case 'belongs':
      label = labels.edgeBelonging
      break
    case 'kin':
    case 'character':
      label = relationLabel
      break
    default:
      label = relationLabel || edge.code.trim() || labels.edgeOther
  }
  const trimmed = label.trim()
  return trimmed === '' ? undefined : trimmed
}

/** 构建 CanvasGraph 模型（节点 / 边 / 类型 / 关系组）。 */
export function buildWorldMapCanvasModel(
  graph: WorldGraph,
  labels: WorldMapCanvasLabels
): CanvasGraphModel {
  const nodes = collectWorldMapNodes(graph)
  const nodeById = new Map(nodes.map((node) => [node.id, node]))
  const parentOf = buildWorldMapParentMap(graph)

  const modelNodes: CanvasGraphNode[] = nodes.map((node) => ({
    id: node.id,
    type: node.type,
    name: node.name.trim() === '' ? labels.unnamed : node.name,
    parentId: parentOf.get(node.id) ?? null,
    shape: WORLD_MAP_NODE_SHAPES[node.type],
    chipClass: entityChipClass(node.type, node.presetKey),
    collapsible: WORLD_MAP_COLLAPSIBLE_TYPES.has(node.type)
  }))

  const modelEdges: CanvasGraphEdge[] = []
  for (const edge of graph.edges) {
    const from = nodeById.get(edge.from)
    const to = nodeById.get(edge.to)
    if (from === undefined || to === undefined) continue
    // 归属边保留数据方向并画箭头（成员 / 物品 → 组织 / 主人）；兄弟姐妹能判断长幼时
    // 也按 from → to 画单向箭头，存储仍是对称一条。
    const siblingDirected =
      edge.code === 'sibling_of' && hasKnownSiblingOrder(from.births, to.births)
    const label = resolveWorldMapEdgeLabel(edge, from, to, labels)
    modelEdges.push({
      id: edge.id,
      from: edge.from,
      to: edge.to,
      group: edge.group,
      ...(label === undefined ? {} : { label }),
      directed: edge.directed || siblingDirected
    })
  }

  const types: CanvasGraphTypeDef[] = WORLD_GRAPH_ENTITY_TYPE_ORDER.map((type) => ({
    key: type,
    label: labels.typeLabel(type),
    shape: WORLD_MAP_NODE_SHAPES[type],
    chipClass: `chip-m-${type}`
  }))

  const groups: CanvasGraphGroupDef[] = WORLD_GRAPH_GROUP_ORDER.map((group) => ({
    key: group,
    label: labels.groupLabel(group),
    colorVar: 'var(--text-mute)',
    dash: WORLD_MAP_GROUP_DASHES[group]
  }))

  return { nodes: modelNodes, edges: modelEdges, types, groups }
}
