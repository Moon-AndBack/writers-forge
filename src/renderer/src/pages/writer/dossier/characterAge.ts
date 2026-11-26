import type { TFunction } from 'i18next'
import type { CharacterBirthAnchor } from '../../../../../preload/types/worldEntity'
import { plotEraLabels, plotYearLabel } from '../../../utils/yearLabel'

/**
 * 角色出生年 · 渲染层纯函数。
 *
 * 数据层只存「某条时间线的带符号出生年」，本模块负责输入解析、展示文案与相等 / 排序：
 * - 出生年口径与剧情场景一致：纪前为负、元年 0、纪后为正；
 * - 展示统一经共享 `plotYearLabel` 格式化为「纪前 N 年 / 元年 / 纪后 N 年」，输入框只显示纯数字；
 * - `ageAtYear` 按「目标年 − 出生年」推算年龄（负数 = 尚未出生）。
 */

/** 出生年 → 「纪前 N 年 / 元年 / 纪后 N 年」（文案 key 复用 `plot` ns）。 */
export function formatBirthYear(birthYear: number, t: TFunction<'plot'>): string {
  return plotYearLabel(birthYear, plotEraLabels(t), '')
}

/** 推算某绝对年时的年龄（负数 = 尚未出生）。 */
export function ageAtYear(birth: CharacterBirthAnchor, year: number): number {
  return year - birth.birthYear
}

/** 整数文本 → 整数；空白 / 非整数返回 null（`type="number"` 允许中途为空）。 */
export function parseIntegerText(text: string): number | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  const value = Number(trimmed)
  return Number.isFinite(value) && Number.isInteger(value) ? value : null
}

/** 两组出生年是否等价（按 timelineId 对齐，忽略数组顺序）。 */
export function characterBirthsEqual(
  a: readonly CharacterBirthAnchor[],
  b: readonly CharacterBirthAnchor[]
): boolean {
  if (a.length !== b.length) return false
  const byTimeline = new Map(a.map((birth) => [birth.timelineId, birth]))
  return b.every((birth) => {
    const peer = byTimeline.get(birth.timelineId)
    return peer !== undefined && peer.birthYear === birth.birthYear
  })
}

/** 按 timelineId 稳定排序（落库 / 比对前的规范化副本）。 */
export function sortCharacterBirths(
  births: readonly CharacterBirthAnchor[]
): CharacterBirthAnchor[] {
  return births.slice().sort((left, right) => left.timelineId.localeCompare(right.timelineId))
}
