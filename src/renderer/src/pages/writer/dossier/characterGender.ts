import type { TFunction } from 'i18next'

/**
 * 角色性别 · 渲染层纯函数（设定档案卡与实体悬停卡共用）。
 *
 * 数据口径见 `world_character.gender`：预设 code `male` / `female`，
 * 自定义性别存用户原文，空串 = 未设定（不渲染）。
 * 文案 key 复用 `dossier` ns 的 `characterProfile.genderMale/genderFemale`。
 */
export function characterGenderLabel(
  gender: string | undefined,
  t: TFunction<'dossier'>
): string | null {
  if (gender === undefined || gender.trim() === '') return null
  if (gender === 'male') return t('characterProfile.genderMale')
  if (gender === 'female') return t('characterProfile.genderFemale')
  return gender
}
