/**
 * 正文实体悬停卡的分类专属字段（右侧栏）。
 *
 * 数据来自 `worldEntity:get` 已返回的完整详情：预设白名单字段、物品品阶 / 档位、
 * 境界体系类型、角色各时间线出生年、自定义子类键值。换行与空值策略统一为
 * 「空值隐藏、值不截断、长文本换行」；整卡高度超出视口时由 `.entity-card` 内部滚动。
 *
 * 字段收集纯函数与右栏只读卡共用 `subtypeFieldEntries.ts`，避免两套白名单路由；
 * 组件文件只导出组件，收集器见 `entityCardFieldEntries.ts`。
 */
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { formatBirthYear } from '../dossier/characterAge'
import { ReadonlyField } from '../right/ReadonlyField'
import type { EntityCardFieldSource } from './entityCardFieldEntries'
import { collectEntityCardFieldSources } from './entityCardFieldEntries'
import type { EntityDetail } from './entityDetailCache'

export interface EntityCardFieldsProps {
  /** 当前实体详情（与悬停卡共享缓存对象）。 */
  detail: EntityDetail
}

/** 悬停卡右栏；没有任何非空字段时不渲染（调用方据此保持窄卡）。 */
export default function EntityCardFields({ detail }: EntityCardFieldsProps): ReactElement | null {
  const { t } = useTranslation('entities')
  const { t: tDossier } = useTranslation('dossier')
  const { t: tPlot } = useTranslation('plot')
  const sources = collectEntityCardFieldSources(detail)
  if (sources.length === 0) return null

  const title = detail.subType.trim() !== '' ? detail.subType.trim() : t('fieldsTitle')
  const birthCount = detail.characterBirths.length

  const rowText = (source: EntityCardFieldSource): { label: string; value: string } => {
    if (source.kind === 'preset') {
      return {
        label: tDossier(`detail.${source.labelGroup}.${source.key}` as never),
        value: source.value
      }
    }
    if (source.kind === 'custom') return { label: source.key, value: source.value }
    if (source.kind === 'grade') {
      return { label: tDossier('detail.gradeLabel'), value: source.value }
    }
    if (source.kind === 'rank') {
      return { label: tDossier('detail.rankLabel'), value: String(source.value) }
    }
    if (source.kind === 'powerKind') {
      return { label: tDossier('detail.powerKindLabel'), value: source.value }
    }
    // 多时间线时带时间线 id（与全书关系大图同口径）；单时间线只写「出生年」。
    return {
      label:
        birthCount === 1
          ? tDossier('detail.characterAge.birthYearLabel')
          : `${tDossier('detail.characterAge.timeline')} ${source.timelineId}`,
      value: formatBirthYear(source.birthYear, tPlot)
    }
  }

  return (
    <div className="entity-card-fields">
      <div className="entity-card-fields__title">{title}</div>
      <dl className="entity-card-fields__form">
        {sources.map((source, index) => {
          const row = rowText(source)
          return (
            <ReadonlyField key={`${source.kind}-${index}`} label={row.label} stacked>
              {row.value}
            </ReadonlyField>
          )
        })}
      </dl>
    </div>
  )
}
