/**
 * 子类专属字段 · **只读**（全书关系大图右栏详情，AGENTS §9）。
 *
 * 字段白名单与写入侧共用 `src/shared/worldSubtypeFields.ts`，按 `presetKey` 路由：
 * - 世界观 / 物品功法 / 势力预设子类逐项读取对应字段组，空值隐藏；
 * - 物品 / 势力自定义子类读取 `customFields` 键值行，空值隐藏；
 * - 整组没有任何非空字段时返回 `null`，由调用方自然隐藏分区卡。
 *
 * 本组件只负责只读渲染，不含名称 / 类别 / 别名 / 标签 / 关系 / 正文；
 * 字段收集与悬停卡共用 `./subtypeFieldEntries.ts`。
 * 分区外壳用共享 `DetailSection`（`pane-region` 软底 + 统一标题），字段落
 * `.wf-readonly-block` 值块，与全书关系大图其余分区同一套只读语法。
 */
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import type { WorldEntityDetail } from '../../../../../preload/types/worldEntity'
import { DetailSection } from '../right/DetailSection'
import { ReadonlyField } from '../right/ReadonlyField'
import { collectCustomSubtypeFields, collectPresetSubtypeFields } from './subtypeFieldEntries'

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
  const presetFields = collectPresetSubtypeFields(detail)
  const customFields = collectCustomSubtypeFields(detail)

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
