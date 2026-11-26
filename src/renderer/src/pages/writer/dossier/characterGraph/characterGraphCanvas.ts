/**
 * 人物关系图 → CanvasGraph 模型适配（纯函数，无 React / DOM / i18n）。
 *
 * 口径：
 * - 全部角色（`nodes` + `unlinked`）都是 `character` 类型节点，形状走引擎默认圆形；
 *   不设 `parentId`，角色图没有层级、不参与折叠；
 * - 人物关系 14 码一码一条边，`directed` 取非对称码，可判长幼的兄弟姐妹也按
 *   `from → to` 画单向箭头；分组沿用五个人物组 + 兜底
 *   「其他」，边色从 `CanvasGraph` 关系组定义读取主题令牌；
 * - 未连线角色不进入主图力导向，由画布底部托盘按类型分组承载
 *   （`hideUnlinked = false`）；
 * - 边标签 / 空名称 / 类型组标题由调用方注入（i18n 与亲缘称谓仍走视图层现有入口）。
 */
import type {
  CanvasGraphEdge,
  CanvasGraphGroupDef,
  CanvasGraphModel,
  CanvasGraphNode
} from '../../../../components/graph-canvas'
import { CHARACTER_GRAPH_GROUP_ORDER } from '../characterGraph'
import type {
  CharacterGraph,
  CharacterGraphEdge,
  CharacterGraphGroup,
  CharacterGraphNode
} from '../characterGraph'
import { entityChipClass } from '../relationChip'
import { hasKnownSiblingOrder } from '../relationKin'

/** 关系组边色：只取主题令牌，随 light / dark / sage / honey 切换。 */
export const CHARACTER_GRAPH_CANVAS_GROUP_COLOR_VARS: Readonly<
  Record<CharacterGraphGroup, string>
> = {
  kin: 'var(--entity-character)',
  mentorship: 'var(--brand-2)',
  rank: 'var(--entity-faction)',
  friendly: 'var(--entity-worldview)',
  hostile: 'var(--entity-item)',
  other: 'var(--text-mute)'
}

/** 关系组定义：CanvasGraph 按 `group` 查边色；图例文案由视图层用现有 key 渲染。 */
export const CHARACTER_GRAPH_CANVAS_GROUPS: readonly CanvasGraphGroupDef[] =
  CHARACTER_GRAPH_GROUP_ORDER.map((group) => ({
    key: group,
    colorVar: CHARACTER_GRAPH_CANVAS_GROUP_COLOR_VARS[group]
  }))

export interface CharacterGraphCanvasOptions {
  /** 空名称兜底（调用方传入已 i18n 的「未命名」）。 */
  fallbackName?: string
  /** 角色类型 / 托盘分组标题（调用方传入已 i18n 的「角色」）。 */
  characterLabel: string
  /** 边标签（亲缘称谓 / 关系类型 / 自定义兜底）；返回空串时省略标签。 */
  edgeLabel?: (edge: CharacterGraphEdge, from: CharacterGraphNode, to: CharacterGraphNode) => string
}

/** 角色 id → 数据节点，供边标签读取两端性别 / 出生年。 */
function indexCharacters(graph: CharacterGraph): Map<number, CharacterGraphNode> {
  const byId = new Map<number, CharacterGraphNode>()
  for (const node of graph.nodes) byId.set(node.id, node)
  for (const node of graph.unlinked) byId.set(node.id, node)
  return byId
}

/**
 * 把人物关系图转成 CanvasGraph 模型。
 *
 * 节点按 id 升序合并（含孤立角色），边按 `graph.edges` 原顺序生成稳定 id。
 * 同一输入输出完全一致，便于 `useMemo` 与布局签名复用。
 */
export function buildCharacterGraphCanvasModel(
  graph: CharacterGraph,
  options: CharacterGraphCanvasOptions
): CanvasGraphModel {
  const fallbackName = options.fallbackName ?? ''
  const nodeById = indexCharacters(graph)

  const nodes: CanvasGraphNode[] = [...nodeById.values()]
    .sort((left, right) => left.id - right.id)
    .map((node) => ({
      id: node.id,
      type: 'character',
      name: node.name.trim() === '' ? fallbackName : node.name,
      chipClass: entityChipClass('character', node.presetKey)
    }))

  const edges: CanvasGraphEdge[] = graph.edges.map((edge, index) => {
    const from = nodeById.get(edge.from)
    const to = nodeById.get(edge.to)
    const label = (
      from === undefined || to === undefined ? '' : (options.edgeLabel?.(edge, from, to) ?? '')
    ).trim()
    // 对称码默认无向；兄弟姐妹能按共同时间线判断长幼时，按 from → to 画单向箭头。
    const siblingDirected =
      edge.code === 'sibling_of' &&
      from !== undefined &&
      to !== undefined &&
      hasKnownSiblingOrder(from.characterBirths, to.characterBirths)

    return {
      id: index + 1,
      from: edge.from,
      to: edge.to,
      group: edge.group,
      ...(label === '' ? {} : { label }),
      directed: !edge.symmetric || siblingDirected
    }
  })

  return {
    nodes,
    edges,
    types: [{ key: 'character', label: options.characterLabel }],
    groups: CHARACTER_GRAPH_CANVAS_GROUPS
  }
}
