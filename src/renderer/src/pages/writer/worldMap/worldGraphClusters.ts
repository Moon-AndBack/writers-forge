/**
 * 四类关系图布局 · 簇内几何（纯函数，无 React / IPC / DOM）。
 *
 * - 势力簇：hub 居中，成员环 + 物品卫星环；卫星按主人角度扇出，碰撞时逐步扩环；
 * - 世界观簇：横排优先，放不下收成小环；
 * - 未归属簇：无 hub，按「角色 + 其物品、散装物品」铺网格。
 *
 * 所有输出均为簇局部坐标（左上角原点），由 `worldGraphLayout.ts` 平移到画布坐标。
 */
import { ringRadius } from '../graphLayoutPrimitives'
import type { FactionHierarchy } from './worldGraphHierarchy'
import { resolveUnassignedOwnerCharacter } from './worldGraphHierarchy'
import type { ClusterBuild, LocalNode, Point, ResolvedLayoutOptions } from './worldGraphLayoutModel'
import type { WorldGraphNode } from './worldGraph'

/** 物品卫星环碰撞重试上限；超过后改用均匀大环兜底。 */
const ITEM_RING_MAX_ATTEMPTS = 32
/** 浮点比较容差：避免「恰好等于间距」被误判为重叠。 */
const COLLISION_EPSILON = 0.5

/**
 * 成员围环半径：既保证成员之间弦长不小于卡片长边 + 间距，又保证每张成员卡
 * 都不压到中心 hub（按角度取水平 / 垂直分离所需半径的较小值）。
 */
function hubClearanceRadius(
  angles: readonly number[],
  nodeWidth: number,
  nodeHeight: number,
  gap: number
): number {
  let radius = 0
  for (const angle of angles) {
    const cos = Math.abs(Math.cos(angle))
    const sin = Math.abs(Math.sin(angle))
    const horizontal = cos > 1e-9 ? (nodeWidth + gap) / cos : Number.POSITIVE_INFINITY
    const vertical = sin > 1e-9 ? (nodeHeight + gap) / sin : Number.POSITIVE_INFINITY
    radius = Math.max(radius, Math.min(horizontal, vertical))
  }
  return radius
}

/** 同尺寸卡片的矩形重叠判定（含净间距，留浮点容差）。 */
function cardsOverlap(
  left: Point,
  right: Point,
  width: number,
  height: number,
  gap: number
): boolean {
  return (
    Math.abs(left.x - right.x) < width + gap - COLLISION_EPSILON &&
    Math.abs(left.y - right.y) < height + gap - COLLISION_EPSILON
  )
}

/** 主人角度：hub 取正上方；成员取其环角；物品主人沿链回溯。 */
function resolveOwnerAngle(
  ownerId: number,
  hubId: number,
  memberAngles: ReadonlyMap<number, number>,
  ownerOf: ReadonlyMap<number, number>,
  visiting: Set<number>
): number {
  if (ownerId === hubId) return -Math.PI / 2
  const angle = memberAngles.get(ownerId)
  if (angle !== undefined) return angle
  if (visiting.has(ownerId)) return -Math.PI / 2
  visiting.add(ownerId)
  const next = ownerOf.get(ownerId)
  if (next === undefined) return -Math.PI / 2
  return resolveOwnerAngle(next, hubId, memberAngles, ownerOf, visiting)
}

/** 势力簇：hub 中心 + 成员环 + 物品卫星环；返回簇内局部坐标与包围盒。 */
export function buildFactionCluster(
  hub: WorldGraphNode,
  memberIds: readonly number[],
  itemIds: readonly number[],
  nodeById: ReadonlyMap<number, WorldGraphNode>,
  ownerOf: ReadonlyMap<number, number>,
  hierarchy: FactionHierarchy,
  options: ResolvedLayoutOptions
): ClusterBuild {
  const { nodeWidth, nodeHeight, nodeGap, clusterPadding, minRingRadius } = options
  const memberNodes = memberIds
    .map((id) => nodeById.get(id))
    .filter((node): node is WorldGraphNode => node !== undefined)
    .sort((left, right) => left.id - right.id)

  const memberAngles = new Map<number, number>()
  const angles: number[] = []
  const step = memberNodes.length > 0 ? (Math.PI * 2) / memberNodes.length : 0
  memberNodes.forEach((node, index) => {
    const angle = -Math.PI / 2 + index * step
    memberAngles.set(node.id, angle)
    angles.push(angle)
  })

  const memberRadius =
    memberNodes.length === 0
      ? 0
      : Math.max(
          ringRadius(memberNodes.length, 0, nodeWidth, nodeHeight, nodeGap, minRingRadius),
          hubClearanceRadius(angles, nodeWidth, nodeHeight, nodeGap)
        )

  const placed: LocalNode[] = [{ node: hub, x: 0, y: 0 }]
  memberNodes.forEach((node, index) => {
    const angle = angles[index]
    placed.push({
      node,
      x: memberRadius * Math.cos(angle),
      y: memberRadius * Math.sin(angle)
    })
  })

  const itemNodes = itemIds
    .map((id) => nodeById.get(id))
    .filter((node): node is WorldGraphNode => node !== undefined)
    .sort((left, right) => left.id - right.id)

  if (itemNodes.length > 0) {
    const entries = itemNodes
      .map((node) => {
        const ownerId = ownerOf.get(node.id) ?? hub.id
        return {
          node,
          ownerId,
          ownerAngle: resolveOwnerAngle(ownerId, hub.id, memberAngles, ownerOf, new Set())
        }
      })
      .sort((left, right) => left.ownerAngle - right.ownerAngle || left.node.id - right.node.id)

    const ownerGroups = new Map<number, number[]>()
    for (const entry of entries) {
      const list = ownerGroups.get(entry.ownerId)
      if (list) list.push(entry.node.id)
      else ownerGroups.set(entry.ownerId, [entry.node.id])
    }
    const offsets = new Map<number, number>()
    for (const ids of ownerGroups.values()) {
      const count = ids.length
      const fanStep = count > 1 ? Math.min(Math.PI / 6, (Math.PI * 2) / 3 / (count - 1)) : 0
      ids.forEach((id, index) => {
        offsets.set(id, (index - (count - 1) / 2) * fanStep)
      })
    }

    // 不同主人可能落在同一角度（典型：hub 与正上方成员）。给同角主人加确定性的
    // 微角偏移，避免两件物品完全重合导致扩环永远解不开；不同角度的碰撞仍交给扩环。
    const ownerAngles = new Map<number, number>()
    for (const entry of entries) {
      if (!ownerAngles.has(entry.ownerId)) ownerAngles.set(entry.ownerId, entry.ownerAngle)
    }
    const ownersByAngle = new Map<string, number[]>()
    for (const [ownerId, angle] of ownerAngles) {
      const key = angle.toFixed(9)
      const list = ownersByAngle.get(key)
      if (list) list.push(ownerId)
      else ownersByAngle.set(key, [ownerId])
    }
    const tieOffsets = new Map<number, number>()
    for (const ownerIds of ownersByAngle.values()) {
      if (ownerIds.length < 2) continue
      ownerIds.sort((left, right) => left - right)
      const tieStep = Math.PI / 12
      ownerIds.forEach((ownerId, index) => {
        tieOffsets.set(ownerId, (index - (ownerIds.length - 1) / 2) * tieStep)
      })
    }

    const innerPoints: Point[] = placed.map((entry) => ({ x: entry.x, y: entry.y }))
    const itemPointsAt = (radius: number): Point[] =>
      entries.map((entry) => {
        const angle =
          entry.ownerAngle +
          (tieOffsets.get(entry.ownerId) ?? 0) +
          (offsets.get(entry.node.id) ?? 0)
        return {
          x: radius * Math.cos(angle),
          y: radius * Math.sin(angle)
        }
      })
    const overlapsExisting = (points: readonly Point[]): boolean => {
      const existing = innerPoints.slice()
      for (const point of points) {
        for (const other of existing) {
          if (cardsOverlap(point, other, nodeWidth, nodeHeight, nodeGap)) return true
        }
        existing.push(point)
      }
      return false
    }

    let itemRadius = memberRadius + nodeHeight + nodeGap
    let itemPoints: Point[] = []
    for (let attempt = 0; attempt < ITEM_RING_MAX_ATTEMPTS; attempt += 1) {
      itemPoints = itemPointsAt(itemRadius)
      if (!overlapsExisting(itemPoints)) break
      itemRadius += nodeHeight + nodeGap
    }
    if (overlapsExisting(itemPoints)) {
      // 兜底：均匀大环，半径差与环内弦长都远大于卡片尺寸。
      itemRadius = memberRadius + nodeWidth + nodeGap + itemNodes.length * (nodeWidth + nodeGap)
      itemPoints = entries.map((entry, index) => {
        const angle = -Math.PI / 2 + (index * Math.PI * 2) / entries.length
        return {
          x: itemRadius * Math.cos(angle),
          y: itemRadius * Math.sin(angle)
        }
      })
    }
    entries.forEach((entry, index) => {
      placed.push({ node: entry.node, ...itemPoints[index] })
    })
  }

  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const entry of placed) {
    minX = Math.min(minX, entry.x - nodeWidth / 2)
    maxX = Math.max(maxX, entry.x + nodeWidth / 2)
    minY = Math.min(minY, entry.y - nodeHeight / 2)
    maxY = Math.max(maxY, entry.y + nodeHeight / 2)
  }

  return {
    kind: 'faction',
    hubId: hub.id,
    familyId: hierarchy.rootOf.get(hub.id) ?? hub.id,
    parentFactionId: hierarchy.parentOf.get(hub.id) ?? null,
    depth: hierarchy.depthOf.get(hub.id) ?? 0,
    hierarchyOrder: hierarchy.orderOf.get(hub.id) ?? 0,
    nodes: placed.map((entry) => ({
      node: entry.node,
      x: entry.x - minX + clusterPadding,
      y: entry.y - minY + clusterPadding
    })),
    width: maxX - minX + clusterPadding * 2,
    height: maxY - minY + clusterPadding * 2
  }
}

/** 顶部世界观簇：一行放得下就横排，否则收成小环。 */
export function buildWorldviewCluster(
  ids: readonly number[],
  nodeById: ReadonlyMap<number, WorldGraphNode>,
  options: ResolvedLayoutOptions
): ClusterBuild | null {
  const nodes = ids
    .map((id) => nodeById.get(id))
    .filter((node): node is WorldGraphNode => node !== undefined)
    .sort((left, right) => left.id - right.id)
  if (nodes.length === 0) return null

  const { nodeWidth, nodeHeight, nodeGap, clusterPadding, padding, maxWidth, minRingRadius } =
    options
  const available = Math.max(nodeWidth, maxWidth - padding * 2)
  const rowWidth = nodes.length * nodeWidth + (nodes.length - 1) * nodeGap
  const useRow = nodes.length === 1 || rowWidth <= available

  if (useRow) {
    const width = rowWidth + clusterPadding * 2
    const height = nodeHeight + clusterPadding * 2
    return {
      kind: 'worldview',
      hubId: null,
      familyId: null,
      parentFactionId: null,
      depth: 0,
      hierarchyOrder: 0,
      nodes: nodes.map((node, index) => ({
        node,
        x: clusterPadding + nodeWidth / 2 + index * (nodeWidth + nodeGap),
        y: clusterPadding + nodeHeight / 2
      })),
      width,
      height
    }
  }

  const radius = ringRadius(nodes.length, 0, nodeWidth, nodeHeight, nodeGap, minRingRadius)
  const contentWidth = radius * 2 + nodeWidth
  const contentHeight = radius * 2 + nodeHeight
  const centerX = clusterPadding + contentWidth / 2
  const centerY = clusterPadding + contentHeight / 2
  const step = (Math.PI * 2) / nodes.length
  return {
    kind: 'worldview',
    hubId: null,
    familyId: null,
    parentFactionId: null,
    depth: 0,
    hierarchyOrder: 0,
    nodes: nodes.map((node, index) => {
      const angle = -Math.PI / 2 + index * step
      return {
        node,
        x: centerX + radius * Math.cos(angle),
        y: centerY + radius * Math.sin(angle)
      }
    }),
    width: contentWidth + clusterPadding * 2,
    height: contentHeight + clusterPadding * 2
  }
}

/** 未归属簇：无 hub，按角色 + 其物品、散装物品的顺序铺网格。 */
export function buildUnassignedCluster(
  ids: readonly number[],
  nodeById: ReadonlyMap<number, WorldGraphNode>,
  ownerOf: ReadonlyMap<number, number>,
  options: ResolvedLayoutOptions
): ClusterBuild | null {
  const { nodeWidth, nodeHeight, nodeGap, clusterPadding } = options
  const selected = ids
    .map((id) => nodeById.get(id))
    .filter((node): node is WorldGraphNode => node !== undefined)
  if (selected.length === 0) return null

  const characters = selected
    .filter((node) => node.type === 'character')
    .sort((left, right) => left.id - right.id)
  const items = selected
    .filter((node) => node.type === 'item')
    .sort((left, right) => left.id - right.id)
  const characterIds = new Set(characters.map((node) => node.id))

  const itemsByCharacter = new Map<number, WorldGraphNode[]>()
  const looseItems: WorldGraphNode[] = []
  for (const item of items) {
    const characterId = resolveUnassignedOwnerCharacter(item.id, ownerOf, nodeById, new Set())
    if (characterId !== null && characterIds.has(characterId)) {
      const list = itemsByCharacter.get(characterId)
      if (list) list.push(item)
      else itemsByCharacter.set(characterId, [item])
    } else {
      looseItems.push(item)
    }
  }
  for (const list of itemsByCharacter.values()) {
    list.sort((left, right) => left.id - right.id)
  }

  const ordered: WorldGraphNode[] = []
  const included = new Set<number>()
  for (const character of characters) {
    ordered.push(character)
    included.add(character.id)
    for (const item of itemsByCharacter.get(character.id) ?? []) {
      ordered.push(item)
      included.add(item.id)
    }
  }
  for (const item of looseItems) {
    ordered.push(item)
    included.add(item.id)
  }
  for (const node of selected) {
    if (!included.has(node.id)) ordered.push(node)
  }

  const columns = Math.max(1, Math.ceil(Math.sqrt(ordered.length)))
  const rows = Math.ceil(ordered.length / columns)
  const contentWidth = columns * nodeWidth + (columns - 1) * nodeGap
  const contentHeight = rows * nodeHeight + (rows - 1) * nodeGap

  return {
    kind: 'unassigned',
    hubId: null,
    familyId: null,
    parentFactionId: null,
    depth: 0,
    hierarchyOrder: 0,
    nodes: ordered.map((node, index) => {
      const row = Math.floor(index / columns)
      const column = index % columns
      return {
        node,
        x: clusterPadding + nodeWidth / 2 + column * (nodeWidth + nodeGap),
        y: clusterPadding + nodeHeight / 2 + row * (nodeHeight + nodeGap)
      }
    }),
    width: contentWidth + clusterPadding * 2,
    height: contentHeight + clusterPadding * 2
  }
}
