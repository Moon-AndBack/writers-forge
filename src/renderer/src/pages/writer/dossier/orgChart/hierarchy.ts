import type { BookRefRow } from '../../../../../../preload/types/worldEntity'
import type { OrgChartConflict, OrgEntityRow } from './types'

/**
 * 势力组织架构 · 渲染层纯函数（无 React、无副作用、不读库）。
 *
 * 只画势力：从 `faction` 实体的上下级关系（`superior` / `subordinate`）推导树，世界观
 * 不参与层级与成员；`belongs_to` 按两端实体类型认定角色成员，`peer` 单独成列不进树。
 * 已知脏数据在此统一收口：
 * - 同一逻辑边常双向各存一条（`A superior B` + `B subordinate A`）→ 归一后按方向去重，
 *   但保留该条存储行的原始码与发起方，供边名写「上级 / 下级」；
 * - 同一对实体出现相反父子方向 → 保留 `sortOrder` 小的一条，另一方向记入 `conflicts`；
 * - 多父合法（DAG 不是树）→ 取主父（`sortOrder` 最小，其次 `id` 最小），其余进
 *   `extraParentIds` 并记入 `conflicts`；
 * - 环 → DFS 三色标记删回边并记入 `conflicts`；
 * - `belongs_to` 方向可能写反 → 按两端类型判定归属，反向存储标 `reversed`。
 *
 * 关系行来自 refs-only 通道，实体精简行与 `WorldEntityRow` 兼容，可直接传入。
 */

/** 组织节点类型（只画势力；世界观与其余实体类型只参与成员 / 端点过滤）。 */
const ORG_ENTITY_TYPES: ReadonlySet<string> = new Set(['faction'])

/** 参与父子推导的层级码（`peer` 与 `belongs_to` 另行处理）。 */
const HIERARCHY_CODES: ReadonlySet<string> = new Set(['superior', 'subordinate'])

/** 归一后的父边：`superior(A→B)` ⇒ parentId=A；`subordinate(A→B)` ⇒ parentId=B。 */
export interface ParentEdge {
  refId: number
  parentId: number
  childId: number
  sortOrder: number
  /** 存储行原始层级码（未归一）。 */
  sourceCode: 'superior' | 'subordinate'
  /** 存储行原始 `from`（发起方）。 */
  sourceFromId: number
}

/** 是否组织节点（势力 / 世界观）。 */
export function isOrgEntity(row: OrgEntityRow): boolean {
  return ORG_ENTITY_TYPES.has(row.entityType)
}

/** 关系行排序口径：`sort_order` 优先，其次行 id。 */
function compareEdges(left: ParentEdge, right: ParentEdge): number {
  return left.sortOrder - right.sortOrder || left.refId - right.refId
}

/** 取排序最小的一条；空数组返回 undefined。 */
function bestEdge(edges: readonly ParentEdge[]): ParentEdge | undefined {
  let best: ParentEdge | undefined
  for (const edge of edges) {
    if (!best || compareEdges(edge, best) < 0) best = edge
  }
  return best
}

/** 无向对键（用于「同一对实体」去重与方向冲突判定）。 */
function unorderedPairKey(left: number, right: number): string {
  return left < right ? `${left}:${right}` : `${right}:${left}`
}

/** 归一父子边：只保留两端都是组织节点的层级行。 */
function normalizeHierarchyEdges(
  refs: readonly BookRefRow[],
  orgIds: ReadonlySet<number>
): ParentEdge[] {
  const edges: ParentEdge[] = []
  for (const ref of refs) {
    if (!HIERARCHY_CODES.has(ref.semanticCode)) continue
    if (!orgIds.has(ref.fromId) || !orgIds.has(ref.toId)) continue
    if (ref.fromId === ref.toId) continue
    const superior = ref.semanticCode === 'superior'
    edges.push({
      refId: ref.id,
      parentId: superior ? ref.fromId : ref.toId,
      childId: superior ? ref.toId : ref.fromId,
      sortOrder: ref.sortOrder,
      sourceCode: superior ? 'superior' : 'subordinate',
      sourceFromId: ref.fromId
    })
  }
  return edges
}

/**
 * 去重 + 方向冲突：按无向对分组，同向只留 `sort_order, id` 最小的一条；
 * 两向并存时保留整体更小的一条，另一方向全部记入 `conflicts`。
 */
function resolveDirectionConflicts(edges: readonly ParentEdge[]): {
  edges: ParentEdge[]
  conflicts: OrgChartConflict[]
} {
  const byPair = new Map<string, ParentEdge[]>()
  for (const edge of edges) {
    const key = unorderedPairKey(edge.parentId, edge.childId)
    const list = byPair.get(key)
    if (list) list.push(edge)
    else byPair.set(key, [edge])
  }

  const kept: ParentEdge[] = []
  const conflicts: OrgChartConflict[] = []
  for (const list of byPair.values()) {
    const first = list[0]
    const forward: ParentEdge[] = []
    const backward: ParentEdge[] = []
    for (const edge of list) {
      if (edge.parentId === first.parentId) forward.push(edge)
      else backward.push(edge)
    }
    const forwardBest = bestEdge(forward)
    const backwardBest = bestEdge(backward)
    if (forwardBest && backwardBest) {
      const winner = compareEdges(forwardBest, backwardBest) <= 0 ? forwardBest : backwardBest
      const losers = winner === forwardBest ? backward : forward
      kept.push(winner)
      conflicts.push({
        kind: 'direction',
        entityIds: [winner.parentId, winner.childId],
        refIds: losers.map((edge) => edge.refId).sort((left, right) => left - right)
      })
    } else {
      const only = forwardBest ?? backwardBest
      if (only) kept.push(only)
    }
  }
  return { edges: kept, conflicts }
}

/**
 * 环检测与删边：父边方向 DFS 三色标记（白 / 灰 / 黑），指向灰色节点的边即回边。
 * 迭代实现，避免深树递归爆栈；节点按 id 升序起搜保证结果确定。
 */
function breakCycles(
  edges: readonly ParentEdge[],
  nodeIds: ReadonlySet<number>
): { edges: ParentEdge[]; conflicts: OrgChartConflict[] } {
  const WHITE = 0
  const GREY = 1
  const BLACK = 2

  const adjacency = new Map<number, ParentEdge[]>()
  for (const edge of edges) {
    const list = adjacency.get(edge.parentId)
    if (list) list.push(edge)
    else adjacency.set(edge.parentId, [edge])
  }
  for (const list of adjacency.values()) list.sort(compareEdges)

  const colors = new Map<number, number>()
  const removedRefIds = new Set<number>()
  const conflicts: OrgChartConflict[] = []
  const path: number[] = []

  for (const start of [...nodeIds].sort((left, right) => left - right)) {
    if ((colors.get(start) ?? WHITE) !== WHITE) continue
    const frames: Array<{ id: number; index: number }> = [{ id: start, index: 0 }]
    colors.set(start, GREY)
    path.push(start)

    while (frames.length > 0) {
      const frame = frames[frames.length - 1]
      const children = adjacency.get(frame.id)
      if (!children || frame.index >= children.length) {
        colors.set(frame.id, BLACK)
        path.pop()
        frames.pop()
        continue
      }
      const edge = children[frame.index]
      frame.index += 1
      const state = colors.get(edge.childId) ?? WHITE
      if (state === GREY) {
        removedRefIds.add(edge.refId)
        const cycleStart = path.indexOf(edge.childId)
        conflicts.push({
          kind: 'cycle',
          entityIds: cycleStart === -1 ? [frame.id, edge.childId] : path.slice(cycleStart),
          refIds: [edge.refId]
        })
        continue
      }
      if (state === BLACK) continue
      colors.set(edge.childId, GREY)
      path.push(edge.childId)
      frames.push({ id: edge.childId, index: 0 })
    }
  }

  return { edges: edges.filter((edge) => !removedRefIds.has(edge.refId)), conflicts }
}

/** 多父：每个子节点取主父（`sort_order, id` 最小），其余进副父表并记冲突。 */
function assignPrimaryParents(edges: readonly ParentEdge[]): {
  primary: Map<number, ParentEdge>
  extra: Map<number, ParentEdge[]>
  conflicts: OrgChartConflict[]
} {
  const grouped = new Map<number, ParentEdge[]>()
  for (const edge of edges) {
    const list = grouped.get(edge.childId)
    if (list) list.push(edge)
    else grouped.set(edge.childId, [edge])
  }

  const primary = new Map<number, ParentEdge>()
  const extra = new Map<number, ParentEdge[]>()
  const conflicts: OrgChartConflict[] = []
  for (const [childId, list] of grouped) {
    list.sort(compareEdges)
    primary.set(childId, list[0])
    if (list.length === 1) continue
    const rest = list.slice(1)
    extra.set(childId, rest)
    conflicts.push({
      kind: 'multi-parent',
      entityIds: [childId, ...rest.map((edge) => edge.parentId)],
      refIds: rest.map((edge) => edge.refId).sort((left, right) => left - right)
    })
  }
  return { primary, extra, conflicts }
}

/** 层级骨架：主父 / 副父 / 父到子的主父边索引 / 全部冲突。 */
export interface DerivedHierarchy {
  primary: Map<number, ParentEdge>
  extra: Map<number, ParentEdge[]>
  childEdges: Map<number, ParentEdge[]>
  conflicts: OrgChartConflict[]
}

/** 推导层级骨架（纯函数）：归一 → 方向去重 → 删环 → 选主父。 */
export function deriveHierarchy(
  refs: readonly BookRefRow[],
  orgIds: ReadonlySet<number>
): DerivedHierarchy {
  const direction = resolveDirectionConflicts(normalizeHierarchyEdges(refs, orgIds))
  const cycle = breakCycles(direction.edges, orgIds)
  const hierarchy = assignPrimaryParents(cycle.edges)

  const childEdges = new Map<number, ParentEdge[]>()
  for (const edge of hierarchy.primary.values()) {
    const list = childEdges.get(edge.parentId)
    if (list) list.push(edge)
    else childEdges.set(edge.parentId, [edge])
  }
  for (const list of childEdges.values()) list.sort(compareEdges)

  return {
    primary: hierarchy.primary,
    extra: hierarchy.extra,
    childEdges,
    conflicts: [...direction.conflicts, ...cycle.conflicts, ...hierarchy.conflicts]
  }
}
