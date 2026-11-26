/**
 * 四类关系图布局 · 势力层级与归属解析（纯函数，无 React / IPC / DOM）。
 *
 * 从归一边中提取：
 * - 势力 → 势力的层级森林（多父取关系行 id 最小、环候选跳过、DFS 序号）；
 * - 角色 → 主势力成员关系；
 * - 物品 → 主人链（角色优先于势力，势力优先于物品，最后才是世界观）；
 * - 物品沿主人链归到势力 / 未归属角色。
 */
import type { WorldGraphEdge, WorldGraphEntityType, WorldGraphNode } from './worldGraph'

/** 势力层级森林：父映射 + DFS 顺序 / 深度 / 家族根。 */
export interface FactionHierarchy {
  parentOf: Map<number, number>
  parentEdgeIdOf: Map<number, number>
  rootOf: Map<number, number>
  depthOf: Map<number, number>
  orderOf: Map<number, number>
}

/** 父链回溯：把 `parentId` 设为 `childId` 的父是否会形成环。 */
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

/**
 * 势力层级森林：只取势力 → 势力的 `superior` / `subordinate` 边（平级不算层级）。
 * 多父取关系行 id 最小的父，环上的候选父跳过；DFS 序号决定簇在家族内的顺序。
 */
export function buildFactionHierarchy(
  factionIds: readonly number[],
  edges: readonly WorldGraphEdge[]
): FactionHierarchy {
  const factionSet = new Set(factionIds)
  const candidates = new Map<number, WorldGraphEdge[]>()
  for (const edge of edges) {
    if (edge.labelKind !== 'hierarchy') continue
    if (!factionSet.has(edge.from) || !factionSet.has(edge.to)) continue
    const list = candidates.get(edge.to)
    if (list) list.push(edge)
    else candidates.set(edge.to, [edge])
  }

  const parentOf = new Map<number, number>()
  const parentEdgeIdOf = new Map<number, number>()
  for (const childId of [...factionIds].sort((left, right) => left - right)) {
    const list = (candidates.get(childId) ?? []).slice().sort((left, right) => left.id - right.id)
    for (const edge of list) {
      if (wouldCreateCycle(childId, edge.from, parentOf)) continue
      parentOf.set(childId, edge.from)
      parentEdgeIdOf.set(childId, edge.id)
      break
    }
  }

  const childrenOf = new Map<number, number[]>()
  for (const [childId, parentId] of parentOf) {
    const list = childrenOf.get(parentId)
    if (list) list.push(childId)
    else childrenOf.set(parentId, [childId])
  }
  for (const list of childrenOf.values()) {
    list.sort(
      (left, right) =>
        (parentEdgeIdOf.get(left) ?? 0) - (parentEdgeIdOf.get(right) ?? 0) || left - right
    )
  }

  const roots = factionIds.filter((id) => !parentOf.has(id)).sort((left, right) => left - right)
  const rootOf = new Map<number, number>()
  const depthOf = new Map<number, number>()
  const orderOf = new Map<number, number>()
  let order = 0

  const stack: Array<{ id: number; depth: number; root: number }> = []
  for (let index = roots.length - 1; index >= 0; index -= 1) {
    const id = roots[index]
    stack.push({ id, depth: 0, root: id })
  }
  while (stack.length > 0) {
    const frame = stack.pop()
    if (!frame || orderOf.has(frame.id)) continue
    orderOf.set(frame.id, order)
    order += 1
    depthOf.set(frame.id, frame.depth)
    rootOf.set(frame.id, frame.root)
    const children = childrenOf.get(frame.id) ?? []
    for (let index = children.length - 1; index >= 0; index -= 1) {
      stack.push({ id: children[index], depth: frame.depth + 1, root: frame.root })
    }
  }
  // 兜底：理论上不会走到；若父映射异常成环，剩余势力按 id 各自成根。
  for (const id of [...factionIds].sort((left, right) => left - right)) {
    if (orderOf.has(id)) continue
    orderOf.set(id, order)
    order += 1
    depthOf.set(id, 0)
    rootOf.set(id, id)
  }

  return { parentOf, parentEdgeIdOf, rootOf, depthOf, orderOf }
}

/** 角色 → 主势力（`belongs_to` 归一后角色 → 势力；多归属取关系行 id 最小）。 */
export function collectMemberFaction(
  edges: readonly WorldGraphEdge[],
  nodeById: ReadonlyMap<number, WorldGraphNode>
): Map<number, number> {
  const best = new Map<number, { factionId: number; edgeId: number }>()
  for (const edge of edges) {
    if (edge.group !== 'belonging') continue
    const from = nodeById.get(edge.from)
    const to = nodeById.get(edge.to)
    if (!from || !to) continue
    if (from.type !== 'character' || to.type !== 'faction') continue
    const existing = best.get(from.id)
    if (!existing || edge.id < existing.edgeId) {
      best.set(from.id, { factionId: to.id, edgeId: edge.id })
    }
  }
  const result = new Map<number, number>()
  for (const [characterId, entry] of best) result.set(characterId, entry.factionId)
  return result
}

/** 物品 → 主人：角色优先于势力，势力优先于物品链，最后才是世界观。 */
export function collectItemOwner(
  edges: readonly WorldGraphEdge[],
  nodeById: ReadonlyMap<number, WorldGraphNode>
): Map<number, number> {
  const priorityOf = (type: WorldGraphEntityType): number => {
    if (type === 'character') return 0
    if (type === 'faction') return 1
    if (type === 'item') return 2
    return 3
  }
  const best = new Map<number, { ownerId: number; priority: number; edgeId: number }>()
  for (const edge of edges) {
    if (edge.group !== 'belonging') continue
    const from = nodeById.get(edge.from)
    const to = nodeById.get(edge.to)
    if (!from || !to || from.type !== 'item') continue
    const priority = priorityOf(to.type)
    const existing = best.get(from.id)
    if (
      !existing ||
      priority < existing.priority ||
      (priority === existing.priority && edge.id < existing.edgeId)
    ) {
      best.set(from.id, { ownerId: to.id, priority, edgeId: edge.id })
    }
  }
  const result = new Map<number, number>()
  for (const [itemId, entry] of best) result.set(itemId, entry.ownerId)
  return result
}

/** 物品沿主人链归到哪个势力；归不到（无主 / 主人是世界观或非势力角色）返回 null。 */
export function resolveItemFactionId(
  itemId: number,
  ownerOf: ReadonlyMap<number, number>,
  memberFaction: ReadonlyMap<number, number>,
  nodeById: ReadonlyMap<number, WorldGraphNode>,
  factionSet: ReadonlySet<number>,
  visiting: Set<number>
): number | null {
  if (visiting.has(itemId)) return null
  visiting.add(itemId)

  const ownerId = ownerOf.get(itemId)
  if (ownerId === undefined) return null
  const owner = nodeById.get(ownerId)
  if (!owner) return null
  if (owner.type === 'faction') return factionSet.has(owner.id) ? owner.id : null
  if (owner.type === 'character') {
    const factionId = memberFaction.get(owner.id)
    return factionId !== undefined && factionSet.has(factionId) ? factionId : null
  }
  if (owner.type === 'item') {
    return resolveItemFactionId(owner.id, ownerOf, memberFaction, nodeById, factionSet, visiting)
  }
  return null
}

/** 未归属物品沿主人链找到所属角色；找不到返回 null（作为散装物品排）。 */
export function resolveUnassignedOwnerCharacter(
  itemId: number,
  ownerOf: ReadonlyMap<number, number>,
  nodeById: ReadonlyMap<number, WorldGraphNode>,
  visiting: Set<number>
): number | null {
  if (visiting.has(itemId)) return null
  visiting.add(itemId)
  const ownerId = ownerOf.get(itemId)
  if (ownerId === undefined) return null
  const owner = nodeById.get(ownerId)
  if (!owner) return null
  if (owner.type === 'character') return owner.id
  if (owner.type === 'item') {
    return resolveUnassignedOwnerCharacter(owner.id, ownerOf, nodeById, visiting)
  }
  return null
}
