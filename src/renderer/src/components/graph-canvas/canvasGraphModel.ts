/**
 * CanvasGraph 模型层：节点 / 边 / 类型 / 关系组定义，可见集计算（类型过滤、
 * 关系组过滤、隐藏未连线、折叠）与折叠后代计数。纯函数，无 React / DOM / i18n。
 *
 * 可见性口径：
 * - 节点先按类型开关过滤，再隐藏「祖先在 collapsedIds 中」的后代；折叠节点自身
 *   始终可见，并保留可折叠徽标的子节点计数；
 * - 边必须两端节点均可见、关系组开关开启，自环与重复边 id 直接丢弃；
 * - `linkedIds` / `unlinkedIds` 按类型 / 关系组过滤后的可见边判定，忽略折叠；
 *   未连线节点保留在 `nodes` 中，由画布底部托盘承载；
 * - `hideUnlinked` 隐藏整个托盘：`unlinkedIds` 为空，`nodes` 只保留有边节点；
 * - 节点 / 边顺序沿用模型输入顺序，同一输入输出完全一致。
 */

/**
 * 节点形状：世界观 / 势力圆角矩形、人物圆形、物品六边形。
 * `hexagon` / `diamond` 仅为旧模型兼容保留，默认映射不再使用。
 */
export type CanvasGraphNodeShape = 'roundRect' | 'circle' | 'itemHexagon' | 'hexagon' | 'diamond'

/** 画布节点。坐标不在此层，由布局 / 模拟层维护。 */
export interface CanvasGraphNode {
  /** 业务主键；同一模型内必须唯一。 */
  id: number
  /** 业务类型键（worldview / faction / character / item 或其它域）。 */
  type: string
  /** 节点标题（已由调用方 i18n / 数据兜底）。 */
  name: string
  /** 层级父节点；用于折叠与展开种子。 */
  parentId?: number | null
  /** 形状覆盖；缺省取类型定义，再回退默认映射。 */
  shape?: CanvasGraphNodeShape
  /** 类型色（CSS 颜色值或 `var(--x)`）；缺省取类型定义 / `--brand`。 */
  color?: string
  /** 类型色变量名（`--x` 或 `var(--x)`）；`color` 优先。 */
  colorVar?: string
  /**
   * chip 配色类，可同时含模块类与预设类（如 `chip-m-character chip-p-character-lead`）；
   * 解析时取元素上的 `--chip-base`，预设类覆盖模块类。`color` / `colorVar` 优先。
   */
  chipClass?: string
  /** 是否可折叠；缺省仅 `worldview` / `faction` 有后代时可折叠，其它类型需显式 `true`。 */
  collapsible?: boolean
}

/** 边线型（关系组可用于区分归属 / 其他等弱关系）。 */
export type CanvasGraphEdgeDash = 'solid' | 'dashed' | 'dotted'

/** 画布边。 */
export interface CanvasGraphEdge {
  /** 业务主键；同一模型内必须唯一（重复 id 会丢弃后者）。 */
  id: number
  from: number
  to: number
  /** 关系组键；缺省不参与关系组过滤。 */
  group?: string
  /** 边标签；缩放过小时由渲染层隐藏。 */
  label?: string
  /** `true` = 箭头 from → to；缺省无向。 */
  directed?: boolean
  /** 线型覆盖；缺省取关系组，再回退实线。 */
  dash?: CanvasGraphEdgeDash
  /** 边色覆盖（CSS 颜色 / `var(--x)`）。 */
  color?: string
  /** 边色变量名；`color` 优先。 */
  colorVar?: string
}

/** 节点类型定义：形状、默认色、图例文案。 */
export interface CanvasGraphTypeDef {
  key: string
  /** 图例 / 无障碍文案（业务负责 i18n）。 */
  label?: string
  shape?: CanvasGraphNodeShape
  color?: string
  colorVar?: string
  /** 类型级 chip 配色类；节点自身 `chipClass` 优先。 */
  chipClass?: string
}

/** 关系组定义：图例文案与默认边色。 */
export interface CanvasGraphGroupDef {
  key: string
  label?: string
  color?: string
  colorVar?: string
  /** 组默认线型；边自身 `dash` 优先。 */
  dash?: CanvasGraphEdgeDash
}

/** 一张关系图的完整输入。 */
export interface CanvasGraphModel {
  nodes: readonly CanvasGraphNode[]
  edges: readonly CanvasGraphEdge[]
  types?: readonly CanvasGraphTypeDef[]
  groups?: readonly CanvasGraphGroupDef[]
}

/** 可见集计算选项。 */
export interface CanvasGraphViewOptions {
  /** 受控折叠集合；只对可折叠节点生效。 */
  collapsedIds?: ReadonlySet<number>
  /** 可见类型集合；`undefined` = 全部可见。 */
  visibleTypes?: ReadonlySet<string>
  /** 可见关系组集合；`undefined` = 全部可见。 */
  visibleGroups?: ReadonlySet<string>
  /** 隐藏在类型 / 关系组过滤后的基础图中没有任何边的节点（默认 false）。 */
  hideUnlinked?: boolean
}

/** 可见集计算结果（供渲染 / 交互 / 模拟共用）。 */
export interface CanvasGraphViewState {
  /** 可见节点（模型顺序）。 */
  nodes: readonly CanvasGraphNode[]
  /** 可见边（模型顺序、去重后）。 */
  edges: readonly CanvasGraphEdge[]
  /** 所有模型节点（含因折叠 / 过滤隐藏者）。 */
  nodeById: ReadonlyMap<number, CanvasGraphNode>
  typeByKey: ReadonlyMap<string, CanvasGraphTypeDef>
  groupByKey: ReadonlyMap<string, CanvasGraphGroupDef>
  /** 全量父子关系（含隐藏节点），用于折叠徽标与后代计数。 */
  childrenByParent: ReadonlyMap<number, readonly CanvasGraphNode[]>
  /** 每个节点的全部后代数（含隐藏后代）。 */
  childCounts: ReadonlyMap<number, number>
  /** 当前可折叠且确有后代的节点。 */
  collapsibleIds: ReadonlySet<number>
  /** 可见节点 id 集合。 */
  visibleIds: ReadonlySet<number>
  /** 至少有一条可见边（类型 / 关系组过滤后，忽略折叠）的节点 id。 */
  linkedIds: ReadonlySet<number>
  /** 可见但没有可见边的节点 id；`hideUnlinked` 时为空，表示托盘整体隐藏。 */
  unlinkedIds: ReadonlySet<number>
}

/** 四类默认形状；业务类型键命中即使用，否则回退 `roundRect`。 */
export const CANVAS_GRAPH_DEFAULT_SHAPES: Readonly<Record<string, CanvasGraphNodeShape>> = {
  worldview: 'roundRect',
  faction: 'roundRect',
  character: 'circle',
  item: 'itemHexagon'
}

/** 四类默认类型色变量；业务未传 color / colorVar 时按类型键取现有实体令牌。 */
export const CANVAS_GRAPH_DEFAULT_COLOR_VARS: Readonly<Record<string, string>> = {
  worldview: 'var(--entity-worldview)',
  faction: 'var(--entity-faction)',
  character: 'var(--entity-character)',
  item: 'var(--entity-item)'
}

/** 未命中任何形状映射时的兜底。 */
export const CANVAS_GRAPH_FALLBACK_SHAPE: CanvasGraphNodeShape = 'roundRect'

/** 缺省允许折叠的类型（世界观 / 势力）；其它类型需节点显式 `collapsible: true`。 */
export const CANVAS_GRAPH_DEFAULT_COLLAPSIBLE_TYPES: ReadonlySet<string> = new Set([
  'worldview',
  'faction'
])

/** 平行边之间的世界坐标间距（同一无序节点对的多条边错开）。 */
const PARALLEL_EDGE_GAP = 30

const EMPTY_ID_SET: ReadonlySet<number> = new Set<number>()

/** 解析节点形状：节点覆盖 → 类型定义 → 四类默认映射 → roundRect。 */
export function resolveCanvasGraphNodeShape(
  node: CanvasGraphNode,
  typeByKey: ReadonlyMap<string, CanvasGraphTypeDef>
): CanvasGraphNodeShape {
  return (
    node.shape ??
    typeByKey.get(node.type)?.shape ??
    CANVAS_GRAPH_DEFAULT_SHAPES[node.type] ??
    CANVAS_GRAPH_FALLBACK_SHAPE
  )
}

/** 计算每个节点的全部后代数（含隐藏后代）；环形父子数据不会死循环。 */
function countDescendants(
  childrenByParent: ReadonlyMap<number, readonly CanvasGraphNode[]>
): Map<number, number> {
  const counts = new Map<number, number>()
  const visiting = new Set<number>()

  const resolve = (id: number): number => {
    const cached = counts.get(id)
    if (cached !== undefined) return cached
    if (visiting.has(id)) return 0
    visiting.add(id)
    let total = 0
    for (const child of childrenByParent.get(id) ?? []) {
      total += 1 + resolve(child.id)
    }
    visiting.delete(id)
    counts.set(id, total)
    return total
  }

  for (const id of childrenByParent.keys()) resolve(id)
  return counts
}

/**
 * 计算可见节点 / 边、折叠计数与可折叠节点。
 *
 * 折叠语义：`collapsedIds` 中的节点自身保持可见，只隐藏其所有后代；缺省仅
 * `worldview` / `faction` 有后代时可折叠，其它类型需节点 `collapsible: true`。
 * 折叠仅当折叠父节点自身通过类型过滤时生效——父节点被类型过滤隐藏时，其子树
 * 不因折叠状态额外消失。
 */
export function computeCanvasGraphView(
  model: CanvasGraphModel,
  options: CanvasGraphViewOptions = {}
): CanvasGraphViewState {
  const collapsedIds = options.collapsedIds ?? EMPTY_ID_SET
  const { visibleTypes, visibleGroups } = options

  const nodeById = new Map<number, CanvasGraphNode>()
  for (const node of model.nodes) {
    if (!nodeById.has(node.id)) nodeById.set(node.id, node)
  }

  const childrenByParent = new Map<number, CanvasGraphNode[]>()
  const parentById = new Map<number, number>()
  for (const node of model.nodes) {
    const parentId = node.parentId
    if (parentId === undefined || parentId === null) continue
    if (parentId === node.id || !nodeById.has(parentId)) continue
    parentById.set(node.id, parentId)
    const siblings = childrenByParent.get(parentId)
    if (siblings === undefined) childrenByParent.set(parentId, [node])
    else siblings.push(node)
  }

  const childCounts = countDescendants(childrenByParent)
  const collapsibleIds = new Set<number>()
  for (const node of model.nodes) {
    if (node.collapsible === false) continue
    if (node.collapsible !== true && !CANVAS_GRAPH_DEFAULT_COLLAPSIBLE_TYPES.has(node.type)) {
      continue
    }
    const count = childCounts.get(node.id) ?? 0
    if (count > 0) collapsibleIds.add(node.id)
  }

  const hiddenByCollapse = new Set<number>()
  for (const node of model.nodes) {
    let ancestorId = parentById.get(node.id)
    const seen = new Set<number>()
    while (ancestorId !== undefined) {
      if (seen.has(ancestorId)) break
      seen.add(ancestorId)
      const ancestor = nodeById.get(ancestorId)
      const ancestorVisibleByType =
        ancestor !== undefined && (visibleTypes === undefined || visibleTypes.has(ancestor.type))
      if (ancestorVisibleByType && collapsibleIds.has(ancestorId) && collapsedIds.has(ancestorId)) {
        hiddenByCollapse.add(node.id)
        break
      }
      ancestorId = parentById.get(ancestorId)
    }
  }

  const visibleNodes: CanvasGraphNode[] = []
  const visibleIds = new Set<number>()
  for (const node of model.nodes) {
    if (nodeById.get(node.id) !== node) continue
    if (hiddenByCollapse.has(node.id)) continue
    if (visibleTypes !== undefined && !visibleTypes.has(node.type)) continue
    visibleNodes.push(node)
    visibleIds.add(node.id)
  }

  const seenEdgeIds = new Set<number>()
  const visibleEdges: CanvasGraphEdge[] = []
  for (const edge of model.edges) {
    if (edge.from === edge.to) continue
    if (seenEdgeIds.has(edge.id)) continue
    if (!visibleIds.has(edge.from) || !visibleIds.has(edge.to)) continue
    if (visibleGroups !== undefined && edge.group !== undefined && !visibleGroups.has(edge.group)) {
      continue
    }
    seenEdgeIds.add(edge.id)
    visibleEdges.push(edge)
  }

  // 未连线判定看「类型 / 关系组过滤后的基础图」，不因折叠而把仍有子边关系的
  // 父节点误判为孤立；与 old worldMap 的 degree === 0 口径一致。
  const linkedIds = new Set<number>()
  const seenLinkedEdgeIds = new Set<number>()
  for (const edge of model.edges) {
    if (edge.from === edge.to || seenLinkedEdgeIds.has(edge.id)) continue
    if (visibleGroups !== undefined && edge.group !== undefined && !visibleGroups.has(edge.group)) {
      continue
    }
    const fromNode = nodeById.get(edge.from)
    const toNode = nodeById.get(edge.to)
    if (fromNode === undefined || toNode === undefined) continue
    if (
      visibleTypes !== undefined &&
      (!visibleTypes.has(fromNode.type) || !visibleTypes.has(toNode.type))
    ) {
      continue
    }
    seenLinkedEdgeIds.add(edge.id)
    linkedIds.add(edge.from)
    linkedIds.add(edge.to)
  }

  const unlinkedIds = new Set<number>()
  for (const node of visibleNodes) {
    if (!linkedIds.has(node.id)) unlinkedIds.add(node.id)
  }

  const finalNodes = options.hideUnlinked
    ? visibleNodes.filter((node) => linkedIds.has(node.id))
    : visibleNodes
  const finalUnlinkedIds = options.hideUnlinked ? EMPTY_ID_SET : unlinkedIds
  const finalEdges = visibleEdges
  visibleIds.clear()
  for (const node of finalNodes) visibleIds.add(node.id)

  const typeByKey = new Map<string, CanvasGraphTypeDef>()
  for (const type of model.types ?? []) {
    if (!typeByKey.has(type.key)) typeByKey.set(type.key, type)
  }
  const groupByKey = new Map<string, CanvasGraphGroupDef>()
  for (const group of model.groups ?? []) {
    if (!groupByKey.has(group.key)) groupByKey.set(group.key, group)
  }

  return {
    nodes: finalNodes,
    edges: finalEdges,
    nodeById,
    typeByKey,
    groupByKey,
    childrenByParent,
    childCounts,
    collapsibleIds,
    visibleIds,
    linkedIds,
    unlinkedIds: finalUnlinkedIds
  }
}

/** 方向键导航方向。 */
export type CanvasGraphDirection = 'left' | 'right' | 'up' | 'down'

/**
 * 在可见节点中找指定方向上「最接近」的节点：主方向距离 + 2 × 侧向偏移最小者胜，
 * 同分按 id 升序保证确定性。无候选时返回 null。
 */
export function findCanvasGraphDirectionalNeighbor(
  view: CanvasGraphViewState,
  positions: ReadonlyMap<number, { x: number; y: number }>,
  fromId: number,
  direction: CanvasGraphDirection
): number | null {
  const current = positions.get(fromId)
  if (current === undefined) return null
  const unitX = direction === 'left' ? -1 : direction === 'right' ? 1 : 0
  const unitY = direction === 'up' ? -1 : direction === 'down' ? 1 : 0

  let bestId: number | null = null
  let bestScore = Number.POSITIVE_INFINITY
  for (const node of view.nodes) {
    if (node.id === fromId) continue
    const point = positions.get(node.id)
    if (point === undefined) continue
    const dx = point.x - current.x
    const dy = point.y - current.y
    const forward = dx * unitX + dy * unitY
    if (forward <= 2) continue
    const lateral = Math.abs(dx * unitY - dy * unitX)
    const score = forward + lateral * 2
    if (score < bestScore || (score === bestScore && (bestId === null || node.id < bestId))) {
      bestScore = score
      bestId = node.id
    }
  }
  return bestId
}

/**
 * 同一无序节点对之间的平行边偏移：多条边按输入顺序均匀错开，单条返回 0。
 * 返回 edge.id → 世界坐标垂直偏移量。
 */
export function computeCanvasGraphEdgeCurveOffsets(
  edges: readonly CanvasGraphEdge[]
): Map<number, number> {
  const groups = new Map<string, CanvasGraphEdge[]>()
  for (const edge of edges) {
    const min = Math.min(edge.from, edge.to)
    const max = Math.max(edge.from, edge.to)
    const key = `${min}:${max}`
    const group = groups.get(key)
    if (group === undefined) groups.set(key, [edge])
    else group.push(edge)
  }

  const offsets = new Map<number, number>()
  for (const group of groups.values()) {
    if (group.length === 1) {
      offsets.set(group[0].id, 0)
      continue
    }
    for (let index = 0; index < group.length; index += 1) {
      const edge = group[index]
      const offset = (index - (group.length - 1) / 2) * PARALLEL_EDGE_GAP
      // 渲染层以边自身方向取法线；反向边需翻转偏移，才能落在中心线另一侧。
      offsets.set(edge.id, edge.from < edge.to ? offset : -offset)
    }
  }
  return offsets
}
