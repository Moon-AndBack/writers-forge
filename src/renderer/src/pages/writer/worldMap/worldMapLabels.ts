/**
 * 世界观四类图 · i18n key 映射（纯常量，无 React）。
 *
 * 节点类型 / 边分组 / 簇类型的展示名统一走 `worldMap` ns；映射集中在此，
 * 节点卡、簇标题与右侧详情共用，避免各组件各写一份 `t()` 分支。
 */
import type { WorldGraphEntityType, WorldGraphGroup } from './worldGraph'
import type { WorldGraphClusterKind } from './worldGraphLayout'

export const WORLD_MAP_TYPE_LABEL_KEYS = {
  worldview: 'typeWorldview',
  faction: 'typeFaction',
  character: 'typeCharacter',
  item: 'typeItem'
} as const satisfies Record<WorldGraphEntityType, string>

export const WORLD_MAP_GROUP_LABEL_KEYS = {
  hierarchy: 'groupHierarchy',
  belonging: 'groupBelonging',
  character: 'groupCharacter',
  other: 'groupOther'
} as const satisfies Record<WorldGraphGroup, string>

export const WORLD_MAP_CLUSTER_LABEL_KEYS = {
  worldview: 'clusterWorldview',
  faction: 'clusterFaction',
  unassigned: 'clusterUnassigned'
} as const satisfies Record<WorldGraphClusterKind, string>
