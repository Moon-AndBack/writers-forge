/**
 * 实体登场行数据模型（纯函数，无 React 依赖）。
 *
 * 首次 / 最后的重复规则只在这里判定，卡片、悬停卡、右栏只读字段共用：
 * - 不同章 → 首次、最后两行；
 * - 同一章 → 只显示首次一行；
 * - 从未登场 → 一行「尚未登场」；
 * - `undefined`（加载中 / 失败 / 实体不在映射内）→ 不渲染。
 */
import type { EntityAppearancePlace } from '../../../../../preload/types/worldEntity'

/** 登场行数据模型。 */
export type AppearanceRows =
  | { kind: 'pending' }
  | { kind: 'empty' }
  | { kind: 'first'; first: EntityAppearancePlace }
  | { kind: 'both'; first: EntityAppearancePlace; last: EntityAppearancePlace }

/** 依据首次 / 最后位置决定展示行；`pending` 表示加载中 / 失败 / 实体不在映射内。 */
export function resolveAppearanceRows(
  first: EntityAppearancePlace | null | undefined,
  last: EntityAppearancePlace | null | undefined
): AppearanceRows {
  if (first === undefined || last === undefined) return { kind: 'pending' }
  if (first === null || last === null) return { kind: 'empty' }
  // 同一章只保留首次一行，避免重复位置串占两行。
  if (last.chapterId === first.chapterId) return { kind: 'first', first }
  return { kind: 'both', first, last }
}

/** 是否已有登场数据（非 pending）：调用方据此决定是否渲染信息槽，避免空槽留白。 */
export function hasAppearanceData(
  first: EntityAppearancePlace | null | undefined,
  last: EntityAppearancePlace | null | undefined
): boolean {
  return first !== undefined || last !== undefined
}
