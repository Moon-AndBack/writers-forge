/**
 * 世界观 / 势力 / 人物 / 物品四类关系图 · 数据归一（纯函数，无 React / IPC / DOM）。
 *
 * 输入为统一设定库的四类实体行与全书引用行（`worldEntity:list` +
 * `worldEntity:listRefsByBook` 的 refs-only 行；`WorldRefRow` 亦可直接传入），
 * 输出画布可直接消费的节点 / 归一后的边 / 未连线节点与统计：
 *
 * - 只保留 `worldview` / `faction` / `character` / `item` 四类；`power_system`、
 *   软删行与不存在的端点一律丢弃（计入 `skippedRefs`）；
 * - 层级码归一为父 → 子：`superior` 的 `from` 是父，`subordinate` 的 `to` 是父；
 *   归一同时保留原始语义码与原始 `from`（`sourceCode` / `sourceFrom`），边名据此
 *   按发起方写「上级 / 下级」；同一无序对的 `superior` / `subordinate` 只留
 *   `sortOrder, id` 最小的一条；
 * - `peer` 按无序对去重，无向、无箭头；
 * - `belongs_to` 按两端类型判定语义方向：角色 → 组织、物品 → 角色 / 组织；
 *   与存储方向相反时标 `reversed`；同一归一方向只留一条（正向存储优先，其次
 *   `sortOrder, id`）；
 * - 人物关系十四码只保留两端角色；同一无序对只留一条（`sortOrder, id` 最小），
 *   对称码无箭头；其余码不参与人物关系；
 * - 未知 / 空码归 `other` 并保留原码，按存储方向、无箭头兜底；
 * - 自环丢弃；去重后度数为 0 的节点进 `unlinked`（按实体类型分组）。
 *
 * 节点 / 边顺序均按类型、id、码稳定排序，同一输入输出完全一致。
 */
import {
  characterRelationGroup,
  isSymmetricRelationCode
} from '../../../../../shared/worldRelationCodes'
import type {
  CharacterBirthAnchor,
  WorldEntityRow,
  WorldRefRow
} from '../../../../../preload/types/worldEntity'
import { isKinRelationCode } from '../dossier/relationKin'
import { graphNodeSummary } from '../graphNodeSummary'

/** 四类图实体类型（不含境界体系）。 */
export const WORLD_GRAPH_ENTITY_TYPE_ORDER = ['worldview', 'faction', 'character', 'item'] as const

export type WorldGraphEntityType = (typeof WORLD_GRAPH_ENTITY_TYPE_ORDER)[number]

/** 图例分组：层级（含平级）/ 归属 / 人物 / 其他。 */
export const WORLD_GRAPH_GROUP_ORDER = ['hierarchy', 'belonging', 'character', 'other'] as const

export type WorldGraphGroup = (typeof WORLD_GRAPH_GROUP_ORDER)[number]

/**
 * 边标签渲染口径（纯提示，不依赖 i18n）：
 * - `hierarchy`：按原始 `sourceCode` 取「上级 / 下级」，不看归一后的方向；
 * - `peer` / `belongs`：取固定组名；
 * - `character`：取 `useRelationLabels().typeName(code)`；
 * - `kin`：优先 `kinEdgeLabel(code, from, to)`，缺失时回退 `typeName`；
 * - `other`：`typeName` 为空时回退原始码 / `semanticNote`（由 UI 决定）。
 */
export type WorldGraphEdgeLabelKind =
  'hierarchy' | 'peer' | 'belongs' | 'kin' | 'character' | 'other'

/**
 * 引用行公共字段：`WorldRefRow`（详情 / 出边通道）与 `BookRefRow`
 * （`worldEntity:listRefsByBook` 的 refs-only 行）都可直接传入。
 */
export type WorldGraphRefRow = Pick<
  WorldRefRow,
  'id' | 'fromId' | 'toId' | 'semanticCode' | 'sortOrder'
>

/** 画布节点：只保留四类图所需字段。 */
export interface WorldGraphNode {
  id: number
  type: WorldGraphEntityType
  name: string
  /** 子类展示名；未分类为空串。 */
  subType: string
  /** 子类预设键（配色 / 路由）；自定义或未分类为空串。 */
  presetKey: string
  aliases: string[]
  /** 正文首段摘要（卡片单行展示；空正文为空串）。 */
  summary: string
  /** 角色性别（预设 code 或自定义原文）；非角色为空串。 */
  gender: string
  /** 角色出生年（按时间线）；非角色为空数组。 */
  births: CharacterBirthAnchor[]
  /** 去重后与该节点相连的边数（不含自环）。 */
  degree: number
}

/** 归一后的边。 */
export interface WorldGraphEdge {
  /** 源关系行 id（去重后保留的赢家）。 */
  id: number
  from: number
  to: number
  /** 原始语义码（未知 / 空码保留原值）。 */
  code: string
  /** 存储行语义码（未归一；层级边名按它取发起方称谓）。 */
  sourceCode: string
  /** 存储行 `from`（未归一；保留发起方，不按归一后的 `from` 猜称谓）。 */
  sourceFrom: number
  group: WorldGraphGroup
  /** `true` = 箭头 from → to；`false` = 无向（平级 / 对称人物码 / 未知码）。 */
  directed: boolean
  /** 归一后方向相对存储行翻转（`subordinate`、反向 `belongs_to`）。 */
  reversed?: boolean
  labelKind: WorldGraphEdgeLabelKind
}

/** 未连线节点（按类型分组，组内按 id 升序）。 */
export type WorldGraphUnlinked = Record<WorldGraphEntityType, WorldGraphNode[]>

export interface WorldGraph {
  /** 至少有一条边的四类节点，按类型顺序 / id 升序。 */
  nodes: WorldGraphNode[]
  /** 去重归一后的边，按 from / to / 分组 / 码 / id 升序。 */
  edges: WorldGraphEdge[]
  /** 度数为 0 的四类节点。 */
  unlinked: WorldGraphUnlinked
  /** 四类节点总数（含未连线），按实体类型计数。 */
  countsByType: Record<WorldGraphEntityType, number>
  /** 图例分组计数（按去重后的边）。 */
  countsByGroup: Record<WorldGraphGroup, number>
  /** 因端点无效 / 软删 / 境界体系 / 人物码端点不合规 / 自环而丢弃的引用行数。 */
  skippedRefs: number
  /** 同一逻辑对存了多条关系的去重对数（层级 / 平级 / 人物 / 归属分别判定）。 */
  duplicatePairs: number
}

const TYPE_ORDER: Record<WorldGraphEntityType, number> = {
  worldview: 0,
  faction: 1,
  character: 2,
  item: 3
}

const GROUP_ORDER: Record<WorldGraphGroup, number> = {
  hierarchy: 0,
  belonging: 1,
  character: 2,
  other: 3
}

interface Candidate {
  ref: WorldGraphRefRow
  key: string
  code: string
  group: WorldGraphGroup
  labelKind: WorldGraphEdgeLabelKind
  from: number
  to: number
  directed: boolean
  reversed: boolean
}

/** 是否四类图实体（过滤境界体系）。 */
function isWorldGraphEntityType(type: string): type is WorldGraphEntityType {
  return type === 'worldview' || type === 'faction' || type === 'character' || type === 'item'
}

/** 无向对键：`min:max`，保证 A→B 与 B→A 落在同一组。 */
function unorderedPairKey(left: number, right: number): string {
  return left < right ? `${left}:${right}` : `${right}:${left}`
}

/** 未知码排序口径（不依赖 locale，保证跨环境一致）。 */
function compareCode(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}

/** 关系行排序口径：`sort_order` 优先，其次行 id。 */
function compareRefs(left: WorldGraphRefRow, right: WorldGraphRefRow): number {
  return left.sortOrder - right.sortOrder || left.id - right.id
}

/** 语义码 → 四组；复用人物十四码的分组真源。 */
export function worldGraphGroup(code: string): WorldGraphGroup {
  if (code === 'superior' || code === 'subordinate' || code === 'peer') return 'hierarchy'
  if (code === 'belongs_to') return 'belonging'
  if (characterRelationGroup(code) !== null) return 'character'
  return 'other'
}

function labelKindOf(code: string, group: WorldGraphGroup): WorldGraphEdgeLabelKind {
  if (group === 'hierarchy') return code === 'peer' ? 'peer' : 'hierarchy'
  if (group === 'belonging') return 'belongs'
  if (group === 'character') return isKinRelationCode(code) ? 'kin' : 'character'
  return 'other'
}

function makeEdge(candidate: Candidate): WorldGraphEdge {
  const edge: WorldGraphEdge = {
    id: candidate.ref.id,
    from: candidate.from,
    to: candidate.to,
    code: candidate.code,
    sourceCode: candidate.code,
    sourceFrom: candidate.ref.fromId,
    group: candidate.group,
    directed: candidate.directed,
    labelKind: candidate.labelKind
  }
  if (candidate.reversed) edge.reversed = true
  return edge
}

/**
 * 按 key 分组去重：每组保留排序最小的一条，返回赢家与「出现多条」的 key。
 * `duplicateKeys` 供上层汇总 `duplicatePairs`（同一对跨关系族只计一次）。
 */
function keepOnePerKey(
  candidates: readonly Candidate[],
  compare: (left: Candidate, right: Candidate) => number
): { kept: Candidate[]; duplicateKeys: string[] } {
  const groups = new Map<string, Candidate[]>()
  for (const candidate of candidates) {
    const list = groups.get(candidate.key)
    if (list) list.push(candidate)
    else groups.set(candidate.key, [candidate])
  }

  const kept: Candidate[] = []
  const duplicateKeys: string[] = []
  for (const [key, list] of groups) {
    if (list.length > 1) duplicateKeys.push(key)
    list.sort(compare)
    kept.push(list[0])
  }
  return { kept, duplicateKeys }
}

/** 归属去重优先级：正向存储优先，其次 `sort_order, id`。 */
function compareBelongs(left: Candidate, right: Candidate): number {
  if (left.reversed !== right.reversed) return left.reversed ? 1 : -1
  return compareRefs(left.ref, right.ref)
}

/** 组织类型（势力 / 世界观）：`belongs_to` 的成员方向据此判定。 */
function isOrgType(type: WorldGraphEntityType): boolean {
  return type === 'faction' || type === 'worldview'
}

/**
 * 归属语义方向：
 * - 角色 ↔ 组织：角色 → 组织；
 * - 物品 ↔ 角色：物品 → 角色（持有者）；
 * - 物品 ↔ 组织：物品 → 组织；
 * - 其余组合保持存储方向。
 */
function normalizeBelongs(
  from: WorldGraphNode,
  to: WorldGraphNode
): { from: number; to: number; reversed: boolean } {
  if (from.type === 'character' && isOrgType(to.type)) {
    return { from: from.id, to: to.id, reversed: false }
  }
  if (isOrgType(from.type) && to.type === 'character') {
    return { from: to.id, to: from.id, reversed: true }
  }
  if (from.type === 'item' && to.type === 'character') {
    return { from: from.id, to: to.id, reversed: false }
  }
  if (from.type === 'character' && to.type === 'item') {
    return { from: to.id, to: from.id, reversed: true }
  }
  if (from.type === 'item' && isOrgType(to.type)) {
    return { from: from.id, to: to.id, reversed: false }
  }
  if (isOrgType(from.type) && to.type === 'item') {
    return { from: to.id, to: from.id, reversed: true }
  }
  return { from: from.id, to: to.id, reversed: false }
}

/** `subordinate` 归一为父 → 子（存储方向是子 → 父，标 `reversed`）。 */
function normalizeHierarchy(candidate: Candidate): Candidate {
  if (candidate.code !== 'subordinate') return candidate
  return {
    ...candidate,
    from: candidate.to,
    to: candidate.from,
    reversed: true
  }
}

function compareEdges(left: WorldGraphEdge, right: WorldGraphEdge): number {
  return (
    left.from - right.from ||
    left.to - right.to ||
    GROUP_ORDER[left.group] - GROUP_ORDER[right.group] ||
    compareCode(left.code, right.code) ||
    left.id - right.id
  )
}

/** 建设定库四类关系图（纯函数）。 */
export function buildWorldGraph(
  rows: readonly WorldEntityRow[],
  refs: readonly WorldGraphRefRow[]
): WorldGraph {
  const nodeById = new Map<number, WorldGraphNode>()
  for (const row of rows) {
    if (row.deletedAt) continue
    if (!isWorldGraphEntityType(row.entityType)) continue
    nodeById.set(row.id, {
      id: row.id,
      type: row.entityType,
      name: row.name,
      subType: row.subType,
      presetKey: row.presetKey,
      aliases: [...row.aliases],
      summary: graphNodeSummary(row.body),
      gender: row.gender,
      births: row.characterBirths.map((birth) => ({ ...birth })),
      degree: 0
    })
  }

  const countsByType: Record<WorldGraphEntityType, number> = {
    worldview: 0,
    faction: 0,
    character: 0,
    item: 0
  }
  for (const node of nodeById.values()) countsByType[node.type] += 1

  const hierarchy: Candidate[] = []
  const peers: Candidate[] = []
  const belongings: Candidate[] = []
  const characters: Candidate[] = []
  const others: Candidate[] = []
  let skippedRefs = 0

  for (const ref of refs) {
    const from = nodeById.get(ref.fromId)
    const to = nodeById.get(ref.toId)
    if (!from || !to) {
      skippedRefs += 1
      continue
    }
    if (ref.fromId === ref.toId) {
      skippedRefs += 1
      continue
    }

    const code = (ref.semanticCode ?? '').trim()
    const group = worldGraphGroup(code)
    const labelKind = labelKindOf(code, group)

    if (group === 'character') {
      if (from.type !== 'character' || to.type !== 'character') {
        skippedRefs += 1
        continue
      }
      characters.push({
        ref,
        key: `c:${unorderedPairKey(from.id, to.id)}`,
        code,
        group,
        labelKind,
        from: from.id,
        to: to.id,
        directed: !isSymmetricRelationCode(code),
        reversed: false
      })
      continue
    }

    if (group === 'hierarchy') {
      const candidate: Candidate = {
        ref,
        key: `${code === 'peer' ? 'p' : 'h'}:${unorderedPairKey(from.id, to.id)}`,
        code,
        group,
        labelKind,
        from: from.id,
        to: to.id,
        directed: code !== 'peer',
        reversed: false
      }
      if (code === 'peer') peers.push(candidate)
      else hierarchy.push(candidate)
      continue
    }

    if (group === 'belonging') {
      const normalized = normalizeBelongs(from, to)
      belongings.push({
        ref,
        key: `b:${normalized.from}:${normalized.to}`,
        code,
        group,
        labelKind,
        from: normalized.from,
        to: normalized.to,
        directed: true,
        reversed: normalized.reversed
      })
      continue
    }

    // 未知 / 空码：保留原码，按存储方向、无箭头兜底。
    others.push({
      ref,
      key: `o:${unorderedPairKey(from.id, to.id)}`,
      code,
      group,
      labelKind,
      from: from.id,
      to: to.id,
      directed: false,
      reversed: false
    })
  }

  const byRef = (left: Candidate, right: Candidate): number => compareRefs(left.ref, right.ref)
  const hierarchyKept = keepOnePerKey(hierarchy, byRef)
  const peerKept = keepOnePerKey(peers, byRef)
  const belongsKept = keepOnePerKey(belongings, compareBelongs)
  const characterKept = keepOnePerKey(characters, byRef)

  const duplicateKeys = new Set<string>()
  for (const result of [hierarchyKept, peerKept, belongsKept, characterKept]) {
    for (const key of result.duplicateKeys) duplicateKeys.add(key)
  }

  const edges: WorldGraphEdge[] = [
    ...hierarchyKept.kept.map((candidate) => makeEdge(normalizeHierarchy(candidate))),
    ...peerKept.kept.map(makeEdge),
    ...belongsKept.kept.map(makeEdge),
    ...characterKept.kept.map(makeEdge),
    ...others.map(makeEdge)
  ].sort(compareEdges)

  for (const edge of edges) {
    const from = nodeById.get(edge.from)
    const to = nodeById.get(edge.to)
    if (from) from.degree += 1
    if (to) to.degree += 1
  }

  const nodes: WorldGraphNode[] = []
  const unlinked: WorldGraphUnlinked = {
    worldview: [],
    faction: [],
    character: [],
    item: []
  }
  for (const node of nodeById.values()) {
    if (node.degree > 0) nodes.push(node)
    else unlinked[node.type].push(node)
  }
  nodes.sort((left, right) => TYPE_ORDER[left.type] - TYPE_ORDER[right.type] || left.id - right.id)
  for (const type of WORLD_GRAPH_ENTITY_TYPE_ORDER) {
    unlinked[type].sort((left, right) => left.id - right.id)
  }

  const countsByGroup: Record<WorldGraphGroup, number> = {
    hierarchy: 0,
    belonging: 0,
    character: 0,
    other: 0
  }
  for (const edge of edges) countsByGroup[edge.group] += 1

  return {
    nodes,
    edges,
    unlinked,
    countsByType,
    countsByGroup,
    skippedRefs,
    duplicatePairs: duplicateKeys.size
  }
}
