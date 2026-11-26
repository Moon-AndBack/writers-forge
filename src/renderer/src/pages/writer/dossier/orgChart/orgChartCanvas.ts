import type {
  CanvasGraphEdge,
  CanvasGraphGroupDef,
  CanvasGraphModel,
  CanvasGraphNode,
  CanvasGraphTypeDef
} from '../../../../components/graph-canvas'
import type { OrgChartMember, OrgChartNode, OrgChartResult } from '../orgChart'
import { entityChipClass } from '../relationChip'

/**
 * 势力架构图 · CanvasGraph 适配器（纯函数，无 React / i18n / 副作用）。
 *
 * 只映射架构图关心的两类节点与三类边：
 * - 势力 → 圆角矩形（`type='faction'`，引擎默认可折叠）；
 * - 角色成员 → 圆形（`type='character'`，仅作为势力的直接子节点）；
 * - 层级边 `parent → child`（`group='hierarchy'`、有向），边名按原始码取上级 / 下级；
 * - 成员归属 `member → faction`（`group='belonging'`、虚线 + 箭头）；
 * - 平级 `peer`（`group='peer'`、虚线、无箭头）：同一无序对只画一条，且与已有
 *   层级 / 归属边重复时不重复画；平级边只绘制，不参与分层布局与折叠。
 *
 * 世界观不参与架构图；人物关系码也不映射。`parentId` 同时服务分层布局与折叠：
 * 成员指向所属势力，子势力指向主父势力，无上级势力不设 parent（作为根）。
 * 角色成员由 `parentId` 自然成为所属势力的叶子（深度 +1）。无任何层级 / 归属 /
 * 平级边的势力没有可见边，由 CanvasGraph 收入底部未连线托盘。
 *
 * 数据边界：同一角色若通过多条 `belongs_to` 属于多个势力，节点只创建一次，
 * `parentId` 取首次遍历到的势力（树序主归属），但每个势力仍保留一条归属边；
 * 多归属属于脏数据，架构图不因此复制角色节点。
 */

/** 层级边所属关系组。 */
export const ORG_CHART_CANVAS_GROUP_HIERARCHY = 'hierarchy'

/** 成员归属边所属关系组。 */
export const ORG_CHART_CANVAS_GROUP_BELONGING = 'belonging'

/** 势力平级边所属关系组。 */
export const ORG_CHART_CANVAS_GROUP_PEER = 'peer'

/** 适配所需文案（由视图层经 i18n 传入，适配器自身不读翻译）。 */
export interface OrgChartCanvasLabels {
  /** 势力类型图例名。 */
  faction: string
  /** 角色成员类型图例名。 */
  character: string
  /** 层级边图例名。 */
  hierarchy: string
  /** 归属边图例名。 */
  belonging: string
  /** 平级边图例名。 */
  peer: string
  /** 层级边名：按原始码取发起方称谓（上级 / 下级）。 */
  edgeSuperior: string
  edgeSubordinate: string
  /** 归属边名（「属于」）。 */
  edgeBelonging: string
  /** 平级边名（「平级」）。 */
  edgePeer: string
  /** 空名称兜底。 */
  unnamed: string
}

/** 架构图模型：在共享模型上补充成员节点集合，供视图判定点击只读。 */
export interface OrgChartCanvasModel extends CanvasGraphModel {
  /** 角色成员节点 id；点击 / 键盘 Enter / 空格不触发右栏选中。 */
  memberIds: ReadonlySet<number>
}

/** 把构建结果摊平为 CanvasGraph 模型。 */
export function buildOrgChartCanvasModel(
  result: OrgChartResult,
  labels: OrgChartCanvasLabels
): OrgChartCanvasModel {
  const nodes: CanvasGraphNode[] = []
  const edges: CanvasGraphEdge[] = []
  const memberIds = new Set<number>()
  const nodeIds = new Set<number>()
  const peerIdsByFaction = new Map<number, readonly number[]>()
  /** 已画边的无序对；平级边与层级 / 归属边、重复 peer 行都不重复画。 */
  const edgePairKeys = new Set<string>()
  let nextEdgeId = -1

  const pairKey = (left: number, right: number): string =>
    left < right ? `${left}:${right}` : `${right}:${left}`

  const addEdge = (
    from: number,
    to: number,
    group: string,
    directed: boolean,
    label: string
  ): void => {
    const trimmed = label.trim()
    edges.push({
      id: nextEdgeId,
      from,
      to,
      group,
      ...(trimmed === '' ? {} : { label: trimmed }),
      ...(directed ? { directed: true } : {})
    })
    edgePairKeys.add(pairKey(from, to))
    nextEdgeId -= 1
  }

  const addMember = (member: OrgChartMember, factionId: number): void => {
    if (!nodeIds.has(member.id)) {
      nodeIds.add(member.id)
      memberIds.add(member.id)
      nodes.push({
        id: member.id,
        type: 'character',
        name: member.name.trim() === '' ? labels.unnamed : member.name,
        parentId: factionId,
        chipClass: entityChipClass('character', member.presetKey)
      })
    }
    addEdge(member.id, factionId, ORG_CHART_CANVAS_GROUP_BELONGING, true, labels.edgeBelonging)
  }

  const addFaction = (faction: OrgChartNode, parentId: number | null): void => {
    if (nodeIds.has(faction.id)) return
    nodeIds.add(faction.id)
    nodes.push({
      id: faction.id,
      type: 'faction',
      name: faction.name.trim() === '' ? labels.unnamed : faction.name,
      parentId,
      chipClass: entityChipClass('faction', faction.presetKey)
    })
    if (faction.peers.length > 0) peerIdsByFaction.set(faction.id, faction.peers)

    for (const member of faction.members) addMember(member, faction.id)
    for (const child of faction.children) {
      if (nodeIds.has(child.id)) continue
      // 按子节点保存的原始存储码取名，不按归一后的 parent → child 猜方向。
      const hierarchyLabel =
        child.hierarchyEdge?.sourceCode === 'subordinate'
          ? labels.edgeSubordinate
          : labels.edgeSuperior
      addEdge(faction.id, child.id, ORG_CHART_CANVAS_GROUP_HIERARCHY, true, hierarchyLabel)
      addFaction(child, faction.id)
    }
  }

  // `orphans` 在「无主父即根」后恒为空，保留遍历仅作兼容兜底。
  for (const root of [...result.roots, ...result.orphans]) addFaction(root, null)

  // 平级边在主树遍历后补画：peer 双向落到两端，这里按无序对去重；
  // 与层级 / 归属边同对时跳过，避免同一对势力画两条不同含义的线。
  for (const [factionId, peerIds] of peerIdsByFaction) {
    for (const peerId of peerIds) {
      if (factionId === peerId || !nodeIds.has(peerId)) continue
      if (edgePairKeys.has(pairKey(factionId, peerId))) continue
      addEdge(factionId, peerId, ORG_CHART_CANVAS_GROUP_PEER, false, labels.edgePeer)
    }
  }

  const types: CanvasGraphTypeDef[] = [
    { key: 'faction', label: labels.faction, shape: 'roundRect', chipClass: 'chip-m-faction' },
    { key: 'character', label: labels.character, shape: 'circle', chipClass: 'chip-m-character' }
  ]
  const groups: CanvasGraphGroupDef[] = [
    { key: ORG_CHART_CANVAS_GROUP_HIERARCHY, label: labels.hierarchy, dash: 'solid' },
    { key: ORG_CHART_CANVAS_GROUP_BELONGING, label: labels.belonging, dash: 'dashed' },
    { key: ORG_CHART_CANVAS_GROUP_PEER, label: labels.peer, dash: 'dashed' }
  ]

  return { nodes, edges, types, groups, memberIds }
}
