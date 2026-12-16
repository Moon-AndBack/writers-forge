import type { TFunction } from 'i18next'

/**
 * 带符号纪年 · 展示格式化**单一真源**（剧情场景 / 时间线 / 角色出生年共用）。
 *
 * 口径：负 = 纪前 / 0 = 元年 / 正 = 纪后。文案 key 统一取 `plot` ns 的
 * `timeEra.*` + `timeYearUnit`，消费方无需各自拼装，也禁止复制第二套「纪前 / 纪后」格式化。
 */

/** 结构化纪元标签（调用方经 `plot` ns 提供，避免本模块硬编码用户可见文案）。 */
export interface PlotEraLabels {
  bc: string
  zero: string
  ad: string
  /** 年份单位（如 zh-CN「年」、en「year」）。 */
  yearUnit: string
}

/**
 * 纪元标签构造器：四个展示文案统一经 `plot` ns 取用，消费方一次拿到 `PlotEraLabels`，
 * 无需各自重复拼装同一组 key（文案真源仍为 `plot` ns）。
 */
export function plotEraLabels(t: TFunction<'plot'>): PlotEraLabels {
  return {
    bc: t('timeEra.bc'),
    zero: t('timeEra.zero'),
    ad: t('timeEra.ad'),
    yearUnit: t('timeYearUnit')
  }
}

/**
 * 带符号纪年 → 「纪前 N 年 / 元年 / 纪后 N 年」；`null`（未定年）回 `undatedLabel`。
 * 年份单位非空时与数字留一个空格（zh-CN「纪前 2 年」；en「BC 2 year」）；单位为空串时不加空格。
 */
export function plotYearLabel(
  absoluteYear: number | null,
  eraLabels: PlotEraLabels,
  undatedLabel: string
): string {
  if (absoluteYear === null) return undatedLabel
  if (absoluteYear === 0) return eraLabels.zero
  const unit = eraLabels.yearUnit === '' ? '' : ` ${eraLabels.yearUnit}`
  if (absoluteYear < 0) return `${eraLabels.bc} ${-absoluteYear}${unit}`
  return `${eraLabels.ad} ${absoluteYear}${unit}`
}
