/**
 * 悬停卡分类专属字段 · 数据收集（纯函数）。
 *
 * 与组件拆开的原因：`HoverCard` 需要用字段数量决定卡片宽度与 `contentKey`，
 * 组件文件只导出组件，避免 react-refresh 的「非组件导出」告警。
 */
import {
  collectCustomSubtypeFields,
  collectPresetSubtypeFields
} from '../dossier/subtypeFieldEntries'
import type { SubtypeFieldLabelGroup } from '../dossier/subtypeFieldEntries'
import type { EntityDetail } from './entityDetailCache'

/** 字段来源（不含 i18n 文案）：标签在渲染时按 `dossier` ns 解析。 */
export type EntityCardFieldSource =
  | {
      kind: 'preset'
      key: string
      labelGroup: SubtypeFieldLabelGroup
      value: string
    }
  | { kind: 'custom'; key: string; value: string }
  | { kind: 'grade'; value: string }
  | { kind: 'rank'; value: number }
  | { kind: 'powerKind'; value: string }
  | { kind: 'birth'; timelineId: string; birthYear: number }

/** 收集悬停卡右栏的全部非空字段（顺序：预设字段 → 物品品阶 / 档位 → 体系类型 → 出生年 → 自定义键值）。 */
export function collectEntityCardFieldSources(detail: EntityDetail): EntityCardFieldSource[] {
  const sources: EntityCardFieldSource[] = []
  for (const entry of collectPresetSubtypeFields(detail)) {
    sources.push({
      kind: 'preset',
      key: entry.key,
      labelGroup: entry.labelGroup,
      value: entry.value
    })
  }

  const grade = detail.grade.trim()
  if (grade !== '') sources.push({ kind: 'grade', value: grade })
  if (detail.rank > 0) sources.push({ kind: 'rank', value: detail.rank })

  const powerKind = detail.powerKind.trim()
  if (powerKind !== '') sources.push({ kind: 'powerKind', value: powerKind })

  if (detail.entityType === 'character') {
    for (const birth of detail.characterBirths) {
      sources.push({ kind: 'birth', timelineId: birth.timelineId, birthYear: birth.birthYear })
    }
  }

  for (const field of collectCustomSubtypeFields(detail)) {
    sources.push({ kind: 'custom', key: field.key, value: field.value })
  }

  return sources
}
