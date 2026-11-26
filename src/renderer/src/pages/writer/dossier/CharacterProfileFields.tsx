import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FormField, Input, Select } from '../../../components/ui'

/** 与主进程 IPC 校验一致：性别 ≤64 字符。 */
const GENDER_MAX_LENGTH = 64

/** 性别下拉「自定义」选项的哨兵值（不落库，落库的是输入框原文）。 */
const CUSTOM_GENDER_OPTION = '__custom__'

/** 角色基本信息（`world_character.gender`）。 */
export interface CharacterProfileValues {
  /** 性别：预设 code `male` / `female`、自定义原文或空串（未设定）。 */
  gender: string
}

export interface CharacterProfileFieldsProps {
  /** 受控值（新建 / 编辑弹窗共用）。 */
  value: CharacterProfileValues
  /** 字段变更（仅回传改动字段；只写父级草稿，不直接写库）。 */
  onChange: (patch: Partial<CharacterProfileValues>) => void
}

/** 是否自定义性别（非空且不是两个预设 code）。 */
function isCustomGender(gender: string): boolean {
  return gender !== '' && gender !== 'male' && gender !== 'female'
}

/**
 * 角色基本信息字段（新建 / 编辑弹窗共用）：
 *
 * - 性别：下拉「未设定 / 男 / 女 / 自定义」；预设落稳定 code `male` / `female`，
 *   自定义显示文本框并保存用户原文，空串表示未设定。
 *
 * 只负责展示与回传字段值，提交与落库由调用方（弹窗 onSubmit）负责。
 */
export default function CharacterProfileFields({ value, onChange }: CharacterProfileFieldsProps) {
  const { t } = useTranslation('dossier')
  const uid = useId()
  // 自定义输入态与下拉模式分离：即使自定义原文恰好是 `male`，也不会被误判回预设项。
  const [customSelected, setCustomSelected] = useState(() => isCustomGender(value.gender))
  const [customText, setCustomText] = useState(() =>
    isCustomGender(value.gender) ? value.gender : ''
  )

  const genderMode = customSelected
    ? CUSTOM_GENDER_OPTION
    : value.gender === 'male' || value.gender === 'female'
      ? value.gender
      : ''

  const genderOptions = [
    { value: '', label: t('characterProfile.genderUnset') },
    { value: 'male', label: t('characterProfile.genderMale') },
    { value: 'female', label: t('characterProfile.genderFemale') },
    { value: CUSTOM_GENDER_OPTION, label: t('characterProfile.genderCustom') }
  ]

  const handleGenderModeChange = (mode: string): void => {
    if (mode === CUSTOM_GENDER_OPTION) {
      setCustomSelected(true)
      // 重新选回自定义时沿用上一次输入的原文（空串则仍为未设定）。
      onChange({ gender: customText })
      return
    }
    setCustomSelected(false)
    onChange({ gender: mode === '' ? '' : mode })
  }

  const handleCustomTextChange = (text: string): void => {
    setCustomText(text)
    onChange({ gender: text })
  }

  return (
    <div className="dossier-character-profile">
      <FormField label={t('characterProfile.genderLabel')} htmlFor={`${uid}-gender`}>
        <Select
          id={`${uid}-gender`}
          value={genderMode}
          options={genderOptions}
          onChange={handleGenderModeChange}
        />
      </FormField>

      {customSelected ? (
        <FormField label={t('characterProfile.genderCustomLabel')} htmlFor={`${uid}-gender-custom`}>
          <Input
            id={`${uid}-gender-custom`}
            value={customText}
            placeholder={t('characterProfile.genderCustomPlaceholder')}
            maxLength={GENDER_MAX_LENGTH}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => handleCustomTextChange(event.target.value)}
          />
        </FormField>
      ) : null}
    </div>
  )
}
