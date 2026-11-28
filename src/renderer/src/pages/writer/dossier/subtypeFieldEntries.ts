/**
 * 子类专属字段 · 只读展示共用收集器（纯函数）。
 *
 * 真源为 `src/shared/worldSubtypeFields.ts` 的 presetKey 白名单：按实体模块路由到
 * 世界观 / 物品 / 势力字段组，逐项过滤空值；物品 / 势力自定义子类改读
 * `world_custom` 的键值行。全书关系大图右栏（`SubtypeFieldsReadonly`）与正文
 * 悬停卡（`EntityCardFields`）共用本模块，避免两套白名单路由。
 *
 * 本模块只做数据收集，不含 i18n、React 或任何视觉决策。
 */
import type { WorldCustomField, WorldEntityDetail } from '../../../../../preload/types/worldEntity'
import {
  FACTION_SUBTYPE_FIELDS,
  ITEM_SUBTYPE_FIELDS,
  WORLDVIEW_SUBTYPE_FIELDS
} from '../../../../../shared/worldSubtypeFields'

/** 字段中文标签所在的 `dossier` ns 分组（与数据层字段组同名）。 */
export type SubtypeFieldLabelGroup = 'worldviewFields' | 'itemFields' | 'factionFields'

/** 预设子类白名单中的一条非空字段（保持白名单顺序）。 */
export interface PresetSubtypeFieldEntry {
  key: string
  labelGroup: SubtypeFieldLabelGroup
  value: string
}

/** 预设字段收集所需的最小详情结构。 */
export type PresetSubtypeFieldSource = Pick<
  WorldEntityDetail,
  'entityType' | 'presetKey' | 'worldviewFields' | 'itemFields' | 'factionFields'
>

/** 自定义子类判定 / 键值收集所需的最小详情结构。 */
export type CustomSubtypeFieldSource = Pick<
  WorldEntityDetail,
  'entityType' | 'subtypeId' | 'presetKey' | 'customFields'
>

/** 按 `presetKey` 取预设字段白名单中的非空项（保持白名单顺序）。 */
export function collectPresetSubtypeFields(
  detail: PresetSubtypeFieldSource
): PresetSubtypeFieldEntry[] {
  let keys: readonly string[] = []
  let values: Record<string, string> = {}
  let labelGroup: SubtypeFieldLabelGroup = 'worldviewFields'

  if (detail.entityType === 'worldview') {
    keys = WORLDVIEW_SUBTYPE_FIELDS[detail.presetKey] ?? []
    values = detail.worldviewFields
  } else if (detail.entityType === 'item') {
    keys = ITEM_SUBTYPE_FIELDS[detail.presetKey] ?? []
    values = detail.itemFields
    labelGroup = 'itemFields'
  } else if (detail.entityType === 'faction') {
    keys = FACTION_SUBTYPE_FIELDS[detail.presetKey] ?? []
    values = detail.factionFields
    labelGroup = 'factionFields'
  }

  if (keys.length === 0) return []
  const entries: PresetSubtypeFieldEntry[] = []
  for (const key of keys) {
    const value = (values[key] ?? '').trim()
    if (value === '') continue
    entries.push({ key, labelGroup, value })
  }
  return entries
}

/** 是否自定义子类：仅物品 / 势力走 `world_custom` 键值行（与写入侧口径一致）。 */
export function isCustomSubtype(
  detail: Pick<WorldEntityDetail, 'entityType' | 'subtypeId' | 'presetKey'>
): boolean {
  return (
    (detail.entityType === 'item' || detail.entityType === 'faction') &&
    detail.subtypeId !== null &&
    detail.presetKey === ''
  )
}

/** 自定义子类的非空键值行（保持数据层排序）；非自定义子类返回空数组。 */
export function collectCustomSubtypeFields(detail: CustomSubtypeFieldSource): WorldCustomField[] {
  if (!isCustomSubtype(detail)) return []
  return detail.customFields.filter((field) => field.value.trim() !== '')
}
