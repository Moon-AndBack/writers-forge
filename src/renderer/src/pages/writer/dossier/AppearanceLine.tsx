/**
 * 实体登场位置行（设定档案卡 / 悬停卡 / 右栏只读详情共用）。
 *
 * 单行组件 `AppearanceLine`：
 * - `undefined`：无数据（加载中或失败）——**不渲染**，避免出现空行后再跳变，
 *   也避免把加载失败说成「尚未登场」；
 * - `null`：匹配完成且正文中未出现——渲染无标签、弱化色的「尚未登场」；
 * - `EntityAppearancePlace`：渲染「卷X 卷名 · 第X章 章名」，tooltip 显示完整位置。
 *
 * 组合组件 `AppearanceLines` 统一首次 / 最后的重复规则（禁止各调用点手写比较）：
 * - 首次与最后同一章 → 只显示首次一行；
 * - 从未登场 → 只显示一行**无标签**的「尚未登场」；
 * - 正常不同章 → 首次、最后各一行。
 *
 * 位置串由共享纯函数 `formatChapterPlace` 生成；编号数字词经 `useChapterLabels`
 * 按当前界面语言取（与章节页、伏笔卡同一口径），切换语言自动重算。
 */
import { useMemo } from 'react'
import { formatChapterPlace } from '../../../../../shared/place'
import type { PlaceLabels } from '../../../../../shared/place'
import type { EntityAppearancePlace } from '../../../../../preload/types/worldEntity'
import { PlaceLine } from '../../../components/ui'
import { useChapterLabels } from '../chapters/useChapterLabels'
import { resolveAppearanceRows } from './appearanceRows'

/** 位置串只用到的章字段（与 `formatChapterPlace` 的标签函数签名对齐）。 */
interface PlaceChapter {
  kind: EntityAppearancePlace['chapterKind']
  numberIndex: number
  title: string
  specialPrefix: string | null
}

/** 位置串只用到的卷字段。 */
interface PlaceVolume {
  kind: EntityAppearancePlace['volumeKind']
  numberIndex: number
  title: string
}

export interface AppearanceLineProps {
  /** 登场位置；`undefined` = 无数据（加载中 / 失败），组件不渲染。 */
  place: EntityAppearancePlace | null | undefined
  /** 左侧标签（由调用方按所属命名空间传入，如「首次登场」「最后登场」）；空串 = 无标签。 */
  label: string
  /** 未登场文案（弱化色）。 */
  emptyLabel: string
}

/** 登场位置行：标签 + 位置串 / 弱化的「尚未登场」。 */
export function AppearanceLine({ place, label, emptyLabel }: AppearanceLineProps) {
  const labels = useChapterLabels()

  // 编号词跟随界面语言：`chapterPrefixLabel` 只接受前缀所需字段，特殊章走 `specialPrefix`。
  const placeLabels = useMemo<PlaceLabels<PlaceChapter, PlaceVolume>>(
    () => ({
      volumePrefixLabel: (volume) => labels.volumePrefixLabel(volume),
      chapterRowPrefixLabel: (chapter) =>
        chapter.kind === 'special'
          ? (chapter.specialPrefix ?? '')
          : labels.chapterPrefixLabel(chapter)
    }),
    [labels]
  )

  if (place === undefined) return null
  if (place === null)
    return <PlaceLine label={label} value={emptyLabel} tone="muted" variant="pill" />

  const chapter: PlaceChapter = {
    kind: place.chapterKind,
    numberIndex: place.chapterNumberIndex,
    title: place.chapterTitle,
    specialPrefix: place.specialPrefix
  }
  const volume: PlaceVolume = {
    kind: place.volumeKind,
    numberIndex: place.volumeNumberIndex,
    title: place.volumeTitle
  }

  return (
    <PlaceLine
      label={label}
      value={formatChapterPlace(volume, chapter, placeLabels)}
      variant="pill"
    />
  )
}

export interface AppearanceLinesProps {
  /** 首次登场位置；`undefined` = 无数据。 */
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

/** 登场位置组合行：按统一规则渲染空态 / 首次 / 首次 + 最后。 */
export function AppearanceLines({
  first,
  last,
  firstLabel,
  lastLabel,
  emptyLabel
}: AppearanceLinesProps) {
  const rows = resolveAppearanceRows(first, last)
  if (rows.kind === 'pending') return null
  if (rows.kind === 'empty') {
    // 空态不挂「首次登场」标签：整行只显示「尚未登场」。
    return <AppearanceLine place={null} label="" emptyLabel={emptyLabel} />
  }
  return (
    <>
      <AppearanceLine place={rows.first} label={firstLabel} emptyLabel={emptyLabel} />
      {rows.kind === 'both' ? (
        <AppearanceLine place={rows.last} label={lastLabel} emptyLabel={emptyLabel} />
      ) : null}
    </>
  )
}

export default AppearanceLine
