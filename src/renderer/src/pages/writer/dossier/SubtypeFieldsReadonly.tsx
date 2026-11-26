/**
 * 子类专属字段 · **只读**（全书关系大图右栏详情，AGENTS §9）。
 *
 * 字段白名单与写入侧共用 `src/shared/worldSubtypeFields.ts`，按 `presetKey` 路由：
 * - 世界观 / 物品功法 / 势力预设子类逐项读取对应字段组，空值隐藏；
 * - 物品 / 势力自定义子类读取 `customFields` 键值行，空值隐藏；
 * - 整组没有任何非空字段时返回 `null`，由调用方自然隐藏分区卡。
 *
 * 本组件只负责字段收集与只读渲染，不含名称 / 类别 / 别名 / 标签 / 关系 / 正文；
 * 分区外壳用共享 `DetailSection`（`pane-region` 软底 + 统一标题），字段落
 * `.wf-readonly-block` 值块，与全书关系大图其余分区同一套只读语法。
 */
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import type { WorldEntityDetail } from '../../../../../preload/types/worldEntity'
import {
  FACTION_SUBTYPE_FIELDS,
  ITEM_SUBTYPE_FIELDS,
  WORLDVIEW_SUBTYPE_FIELDS
} from '../../../../../shared/worldSubtypeFields'
import { DetailSection } from '../right/DetailSection'
import { ReadonlyField } from '../right/ReadonlyField'

type FieldLabelGroup = 'worldviewFields' | 'itemFields' | 'factionFields'

interface PresetFieldEntry {
  key: string
  labelGroup: FieldLabelGroup
  value: string
}

/** 按 `presetKey` 取预设字段白名单中的非空项（保持白名单顺序）。 */
function collectPresetFields(detail: WorldEntityDetail): PresetFieldEntry[] {
  let keys: readonly string[] = []
  let values: Record<string, string> = {}
  let labelGroup: FieldLabelGroup = 'worldviewFields'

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
  const entries: PresetFieldEntry[] = []
  for (const key of keys) {
    const value = (values[key] ?? '').trim()
    if (value === '') continue
    entries.push({ key, labelGroup, value })
  }
  return entries
}

/** 是否自定义子类：仅物品 / 势力走 `world_custom` 键值行（与写入侧口径一致）。 */
function isCustomSubtype(detail: WorldEntityDetail): boolean {
  return (
    (detail.entityType === 'item' || detail.entityType === 'faction') &&
    detail.subtypeId !== null &&
    detail.presetKey === ''
  )
}

export interface SubtypeFieldsReadonlyProps {
  /** 实体详情（含各域专属字段 / 自定义键值行）。 */
  detail: WorldEntityDetail
  /** 分区卡标题（由调用方经 i18n 取）。 */
  title: string
}

/** 子类专属字段只读卡；整组为空时不渲染。 */
export default function SubtypeFieldsReadonly({
  detail,
  title
}: SubtypeFieldsReadonlyProps): ReactElement | null {
  const { t } = useTranslation('dossier')
  const presetFields = collectPresetFields(detail)
  const customFields = isCustomSubtype(detail)
    ? detail.customFields.filter((field) => field.value.trim() !== '')
    : []

  if (presetFields.length === 0 && customFields.length === 0) return null

  return (
    <DetailSection title={title}>
      <div className="wf-readonly-block">
        <dl className="wf-entity-detail__form">
          {presetFields.map((entry) => (
            <ReadonlyField
              key={`preset-${entry.key}`}
              label={t(`detail.${entry.labelGroup}.${entry.key}` as never)}
              wide
            >
              {entry.value}
            </ReadonlyField>
          ))}
          {customFields.map((field) => (
            <ReadonlyField key={`custom-${field.key}`} label={field.key} wide>
              {field.value}
            </ReadonlyField>
          ))}
        </dl>
      </div>
    </DetailSection>
  )
}
