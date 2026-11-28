/**
 * 只读属性表中的登场位置字段（首次 / 最后）。
 *
 * 章节 / 大纲右栏的实体详情与全书关系大图右栏共用：`ReadonlyField` 负责标签列，
 * `AppearanceLine` 负责位置串。首次 / 最后的重复规则统一走
 * `resolveAppearanceRows`（同章只留首次、从未登场只留一行空态），不在各页重复手写。
 * 空态不挂标签列，整行只显示「尚未登场」。
 */
import type { ReactElement } from 'react'
import type { EntityAppearancePlace } from '../../../../../preload/types/worldEntity'
import { AppearanceLine } from '../dossier/AppearanceLine'
import { resolveAppearanceRows } from '../dossier/appearanceRows'
import { ReadonlyField } from './ReadonlyField'

export interface AppearanceFieldsProps {
  /** 首次登场位置；`undefined` = 无数据（加载中 / 失败），不渲染字段。 */
  first: EntityAppearancePlace | null | undefined
  /** 最后登场位置；`undefined` = 无数据。 */
  last: EntityAppearancePlace | null | undefined
  /** 首次行标签。 */
  firstLabel: string
  /** 最后行标签。 */
  lastLabel: string
  /** 未登场文案（仅渲染一行）。 */
  emptyLabel: string
}

/** 属性表里的登场字段：空态一行 / 首次一行 / 首次 + 最后两行。 */
export function AppearanceFields({
  first,
  last,
  firstLabel,
  lastLabel,
  emptyLabel
}: AppearanceFieldsProps): ReactElement | null {
  const rows = resolveAppearanceRows(first, last)
  if (rows.kind === 'pending') return null

  // 空态整行无标签：只显示「尚未登场」，不占用「首次登场」标签列。
  if (rows.kind === 'empty') {
    return (
      <ReadonlyField label="" wide>
        <AppearanceLine place={null} label="" emptyLabel={emptyLabel} />
      </ReadonlyField>
    )
  }

  // 行内标签由 `dt` 承担，传空串让共享位置行不再重复标签（CSS 隐藏占位）。
  return (
    <>
      <ReadonlyField label={firstLabel} wide>
        <AppearanceLine place={rows.first} label="" emptyLabel={emptyLabel} />
      </ReadonlyField>
      {rows.kind === 'both' ? (
        <ReadonlyField label={lastLabel} wide>
          <AppearanceLine place={rows.last} label="" emptyLabel={emptyLabel} />
        </ReadonlyField>
      ) : null}
    </>
  )
}

export default AppearanceFields
