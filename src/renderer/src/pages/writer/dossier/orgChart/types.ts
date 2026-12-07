/** 组织架构需要的实体精简行（只取推导所需字段）。 */
export interface OrgEntityRow {
  id: number
  /** `world_entities.entity_type`；本模块只把 `faction` 当组织节点。 */
  entityType: string
  name: string
  /** 子类展示名 / 预设键（`chip-p-*` 配色），未分类均为空串。 */
  subType: string
  presetKey: string
  /** 别名（树卡 meta 行取首枚展示）。 */
  aliases: string[]
}

/** 组织节点下的直接成员（角色）。 */
export interface OrgChartMember {
  id: number
  name: string
  /** 子类展示名 / 预设键（`chip-p-*` 配色），未分类均为空串。 */
  subType: string
  presetKey: string
  /** 关系方向是否与预期相反（数据问题标记；`belongs_to` 应为「角色 → 组织」）。 */
  reversed?: boolean
}

/** 层级边原始存储语义（供边名按发起方称谓，不按归一后的父子方向猜）。 */
export interface OrgChartHierarchyEdge {
  refId: number
  sourceCode: 'superior' | 'subordinate'
  /** 存储行 `from`（发起方）：`superior` 时是父，`subordinate` 时是子。 */
  sourceFromId: number
}

/** 组织架构节点（只画势力）。 */
export interface OrgChartNode {
  id: number
  entityType: 'faction'
  name: string
  subType: string
  /** 子类预设键（`chip-p-*` 配色）；自定义 / 未分类为空串。 */
  presetKey: string
  /** 别名（树卡 meta 行取首枚展示，不增高）。 */
  aliases: string[]
  /** 暂留：refs-only 通道不含备注，后续接入关系备注后再填。 */
  leader?: string
  /** 直接成员（角色），按关系行 `sort_order, id` 排序。 */
  members: OrgChartMember[]
  /** 子节点（仅主父关系；按关系行 `sort_order, id` 排序）。 */
  children: OrgChartNode[]
  /** 挂到父节点的主父边原始语义；根节点无。 */
  hierarchyEdge?: OrgChartHierarchyEdge
  /** 多父时被舍弃的副父 id（主父在树的 parent 上体现），按关系行 `sort_order, id` 排序。 */
  extraParentIds: number[]
  /** 平级实体 id（`peer`，不进树），按关系行 `sort_order, id` 排序。 */
  peers: number[]
}

/** 冲突类型：方向冲突 / 环 / 多父。 */
export type OrgChartConflictKind = 'direction' | 'cycle' | 'multi-parent'

/** 推导过程中发现的数据问题。 */
export interface OrgChartConflict {
  kind: OrgChartConflictKind
  /**
   * 冲突涉及的实体 id（按 kind 解释）：
   * - `direction`：保留方向的 `[父, 子]`；
   * - `cycle`：环上的节点（按 DFS 路径，首尾不重复）；
   * - `multi-parent`：`[子节点, ...被舍弃的副父]`。
   */
  entityIds: number[]
  /**
   * 触发冲突的关系行 id：
   * - `direction`：被舍弃方向的行；
   * - `cycle`：被删除的回边；
   * - `multi-parent`：副父边。
   */
  refIds: number[]
}

/** 推导结果：根树 / 兼容字段 / 数据问题。 */
export interface OrgChartResult {
  /** 所有无主父的势力（含无下级、只有平级关系者）都是根。 */
  roots: OrgChartNode[]
  /** 兼容字段：无主父即根后恒为空，保留供 UI 沿用未接入区渲染（空内容不渲染）。 */
  orphans: OrgChartNode[]
  conflicts: OrgChartConflict[]
}
