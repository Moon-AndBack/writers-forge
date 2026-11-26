/**
 * 人物关系图 · 数据推导（纯函数，无 React / IPC / DOM）。
 *
 * 输入为角色列表全量行（`DossierRow[]`，含主进程填充的 `relations` 摘要），输出画布可直接
 * 消费的节点 / 边 / 孤立角色：
 * - 只取 `direction === 'out'` 且 `peerEntityType === 'character'` 的摘要，避免同一逻辑关系
 *   在两端各出现一次；
 * - 同一对角色只保留一条：按无序对 `min(id):max(id)` 分组，保留源行 id 最小、摘要顺序最前
 *   的一条；重复对数量记入 `duplicatePairs`（同一对存了多条摘要的对数）；
 * - 对称码（`isSymmetricRelationCode`）标 `symmetric: true`，有向码保留 `from → to`；
 * - 历史角色 ↔ 角色 `belongs_to` 与未知码按有向边兜底，分组归入 `other`；
 * - 去重后度数为 0 的角色不进主画布，单独放入 `unlinked`；
 * - `countsByGroup` 按去重后的边计数，供图例显示（亲缘 / 师承 / 上下级 / 友好 / 敌对 / 其他）。
 *
 * 节点 / 边的顺序均按 id / 码稳定排序，同一输入输出完全一致。
 */
import {
  characterRelationGroup,
  isSymmetricRelationCode,
  type CharacterRelationGroup
} from '../../../../../shared/worldRelationCodes'
import { graphNodeSummary } from '../graphNodeSummary'
import type { DossierRow } from './dossierTree'

/** 人物关系图分组：五个人物码分组 + 兜底「其他」（历史 belongs_to / 未知码）。 */
export type CharacterGraphGroup = CharacterRelationGroup | 'other'

/** 图例分组顺序（与人物码下拉分组顺序一致，其他置末）。 */
export const CHARACTER_GRAPH_GROUP_ORDER: readonly CharacterGraphGroup[] = [
  'kin',
  'mentorship',
  'rank',
  'friendly',
  'hostile',
  'other'
]

/** 画布节点：只保留渲染所需字段。 */
export interface CharacterGraphNode {
  id: number
  name: string
  /** 别名（卡片别名行取前 2 枚）。 */
  aliases: string[]
  /** 正文首段摘要（卡片单行展示；空正文为空串）。 */
  summary: string
  /** 去重后与该角色相连的人物关系边数（不含自环与非人物关系）。 */
  relationCount: number
  /** 角色性别（预设 code 或自定义原文；空串 = 未设定），供亲缘边标签取起点身份与兄弟姐妹称谓。 */
  gender: string
  /** 角色出生年（按时间线），供兄弟姐妹边标签比较长幼。 */
  characterBirths: DossierRow['characterBirths']
  /** 子类预设键（`chip-p-*` 配色）；自定义 / 未分类为空串。 */
  presetKey: string
}

/** 画布边：`from → to` 保留源行存储方向；`symmetric` 仅表示语义无向。 */
export interface CharacterGraphEdge {
  from: number
  to: number
  code: string
  symmetric: boolean
  group: CharacterGraphGroup
}

export interface CharacterGraph {
  /** 至少有一条去重人物关系边的角色，按 id 升序。 */
  nodes: CharacterGraphNode[]
  /** 去重后的边，按 `from / to / code` 升序。 */
  edges: CharacterGraphEdge[]
  /** 度数为 0 的角色（含只有非人物关系的角色），按 id 升序。 */
  unlinked: CharacterGraphNode[]
  /** 同一对角色存了多条关系摘要的去重对数。 */
  duplicatePairs: number
  /** 图例计数：按去重后的边分组累计。 */
  countsByGroup: Record<CharacterGraphGroup, number>
}

interface EdgeCandidate {
  sourceId: number
  peerId: number
  code: string
}

/** 无序对键：`min:max`，保证 A→B 与 B→A 落在同一组。 */
function unorderedPairKey(left: number, right: number): string {
  return left < right ? `${left}:${right}` : `${right}:${left}`
}

/** 未知码排序口径（不依赖 locale，保证跨环境一致）。 */
function compareCode(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}

/**
 * 推导人物关系图。
 *
 * 同一对角色只保留源行 id 最小 + 摘要顺序最前的一条（入参行内摘要保持主进程顺序）。
 * `from` 恒为源角色、`to` 为对端角色；对称码不翻转方向，画布默认按 `symmetric`
 * 隐藏箭头（可判长幼的兄弟姐妹由适配器另按 `from → to` 加箭头）。
 */
export function buildCharacterGraph(rows: readonly DossierRow[]): CharacterGraph {
  const characters = rows
    .filter((row) => row.entityType === 'character')
    .slice()
    .sort((left, right) => left.id - right.id)
  const characterIds = new Set(characters.map((row) => row.id))

  const candidateByPair = new Map<string, EdgeCandidate>()
  const duplicatePairKeys = new Set<string>()
  for (const row of characters) {
    for (const relation of row.relations) {
      if (relation.direction !== 'out') continue
      if (relation.peerEntityType !== 'character') continue
      if (relation.peerId === row.id || !characterIds.has(relation.peerId)) continue
      const key = unorderedPairKey(row.id, relation.peerId)
      // 行已按 id 升序、摘要按原顺序遍历，首条即「行 id 最小 + 摘要顺序最前」。
      if (candidateByPair.has(key)) {
        duplicatePairKeys.add(key)
        continue
      }
      candidateByPair.set(key, {
        sourceId: row.id,
        peerId: relation.peerId,
        code: relation.semanticCode
      })
    }
  }

  const nodeById = new Map<number, CharacterGraphNode>()
  for (const row of characters) {
    nodeById.set(row.id, {
      id: row.id,
      name: row.name,
      aliases: [...row.aliases],
      summary: graphNodeSummary(row.body),
      relationCount: 0,
      gender: row.gender,
      characterBirths: row.characterBirths,
      presetKey: row.presetKey
    })
  }

  const edges: CharacterGraphEdge[] = []
  for (const candidate of candidateByPair.values()) {
    const group = characterRelationGroup(candidate.code) ?? 'other'
    edges.push({
      from: candidate.sourceId,
      to: candidate.peerId,
      code: candidate.code,
      symmetric: isSymmetricRelationCode(candidate.code),
      group
    })
    const fromNode = nodeById.get(candidate.sourceId)
    const toNode = nodeById.get(candidate.peerId)
    if (fromNode) fromNode.relationCount += 1
    if (toNode) toNode.relationCount += 1
  }
  edges.sort(
    (left, right) =>
      left.from - right.from || left.to - right.to || compareCode(left.code, right.code)
  )

  const countsByGroup: Record<CharacterGraphGroup, number> = {
    kin: 0,
    mentorship: 0,
    rank: 0,
    friendly: 0,
    hostile: 0,
    other: 0
  }
  for (const edge of edges) countsByGroup[edge.group] += 1

  const nodes: CharacterGraphNode[] = []
  const unlinked: CharacterGraphNode[] = []
  for (const node of nodeById.values()) {
    if (node.relationCount > 0) nodes.push(node)
    else unlinked.push(node)
  }

  return {
    nodes,
    edges,
    unlinked,
    duplicatePairs: duplicatePairKeys.size,
    countsByGroup
  }
}
