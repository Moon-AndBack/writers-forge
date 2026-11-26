/**
 * 设定档案筛选的纯派生：子类 + 关键词 → 可见行。
 *
 * 与 UI 解耦（无 hook / 无状态），供 `DossierView` 以 `useMemo` 调用；调用方必须保持
 * `rows` 全量（选中回退与弹窗计数都依赖全量），只把返回值喂给网格渲染。
 *
 * 关键词口径（本次变更）：只匹配**名称 + 别名**，不扫正文——筛选入口在活动栏，
 * 命中正文会让「为什么这张卡出现」难以解释；正文检索由正文内的浏览器查找承担。
 */
import type { DossierRow } from './dossierTree'
import { FILTER_ALL } from './dossierFilterContext'

/** 参与筛选判断的字段投影（卡片行共用）。 */
export interface DossierFilterTarget {
  subtypeId: number | null
  name: string
  aliases: readonly string[]
}

/** 是否存在有效筛选条件：子类非「全部」，或关键词去掉首尾空白后非空。 */
export function isDossierFilterActive(subtype: string, query: string): boolean {
  return subtype !== FILTER_ALL || query.trim() !== ''
}

/** 单行是否命中关键词：只匹配名称 + 别名，大小写不敏感；空关键词视为命中。 */
export function matchesDossierKeyword(row: DossierFilterTarget, query: string): boolean {
  const keyword = query.trim().toLowerCase()
  if (keyword === '') return true
  return (
    row.name.toLowerCase().includes(keyword) ||
    row.aliases.some((alias) => alias.toLowerCase().includes(keyword))
  )
}

/** 单行是否命中筛选条件：子类与关键词须同时满足。 */
export function matchesDossierFilter(
  row: DossierFilterTarget,
  subtype: string,
  query: string
): boolean {
  if (subtype !== FILTER_ALL && String(row.subtypeId) !== subtype) return false
  return matchesDossierKeyword(row, query)
}

/** 按子类筛选值 + 关键词派生可见行；无任何条件时原样返回 `rows`（保持引用）。 */
export function filterDossierRows(
  rows: DossierRow[],
  subtype: string,
  query: string
): DossierRow[] {
  if (!isDossierFilterActive(subtype, query)) return rows
  return rows.filter((row) => matchesDossierFilter(row, subtype, query))
}
