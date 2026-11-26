import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import type { OrgChartMember } from '../orgChart'
import { entityChipClass } from '../relationChip'

export interface OrgChartMemberCardProps {
  member: OrgChartMember
}

/**
 * 势力卡底部的只读角色小卡：名称 + 子类胶囊 + 反向归属标记。
 *
 * 不挂按钮 / 焦点：点击沿 DOM 冒泡到所属势力卡，由画布层统一点选势力，避免
 * 在架构图里跨模块直接选中角色。两列网格由 `.org-chart__members` 提供。
 */
export default function OrgChartMemberCard({ member }: OrgChartMemberCardProps): ReactElement {
  const { t } = useTranslation('dossier')
  const name = member.name.trim() === '' ? t('unnamed') : member.name
  const reversedLabel = t('orgChart.reversed')

  return (
    <span className="org-chart__member-card">
      <span className="org-chart__member-name">{name}</span>
      {member.subType.trim() !== '' ? (
        <span
          className={`chip-pill org-chart__member-subtype ${entityChipClass('character', member.presetKey)}`}
        >
          {member.subType}
        </span>
      ) : null}
      {member.reversed === true ? (
        <span
          className="org-chart__member-mark"
          role="img"
          aria-label={reversedLabel}
          title={reversedLabel}
        >
          ↺
        </span>
      ) : null}
    </span>
  )
}
