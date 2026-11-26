import type { KeyboardEvent as ReactKeyboardEvent, ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { EntityStyleCard, IconButton } from '../../../../components/ui'
import type { OrgChartNode as OrgChartNodeModel } from '../orgChart'
import { entityChipClass } from '../relationChip'
import OrgChartMemberCard from './OrgChartMemberCard'

/** 递归人数：直接成员 + 全部后代的直接成员。 */
function countMembers(node: OrgChartNodeModel): number {
  return (
    node.members.length + node.children.reduce((total, child) => total + countMembers(child), 0)
  )
}

/** 折叠箭头（展开时朝下，收起时朝右）。 */
function ToggleIcon(): ReactElement {
  return (
    <svg
      className="org-chart__toggle-icon"
      viewBox="0 0 24 24"
      width="11"
      height="11"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}

export interface OrgChartNodeProps {
  node: OrgChartNodeModel
  collapsed: ReadonlySet<number>
  onToggle: (id: number) => void
  /** 当前卡片是否选中。 */
  selected: boolean
  /** 当前选中实体 id，供递归计算子孙选中态。 */
  activeId: number | null
  onSelect?: (id: number) => void
}

/**
 * 组织架构递归节点：程序卡（通用 `EntityStyleCard`）+ 角色小卡网格 + 子节点级联。
 *
 * 卡片与设定档案卡同口径：14×16 内衬、单行省略标题、子类胶囊 + 1 枚别名 + 人数、
 * 底部两列角色小卡；折叠收进标题行右侧 22×22 图标按钮。卡片根保留
 * `data-org-node-id`，供 `useOrgChartLines` 按 DOM 实测位置生成连线。
 */
export default function OrgChartNode({
  node,
  collapsed,
  onToggle,
  selected,
  activeId,
  onSelect
}: OrgChartNodeProps): ReactElement {
  const { t } = useTranslation('dossier')
  const name = node.name.trim() === '' ? t('unnamed') : node.name
  const alias = node.aliases.find((value) => value.trim() !== '')
  const memberCount = countMembers(node)
  const hasChildren = node.children.length > 0
  const isCollapsed = collapsed.has(node.id)
  const toggleLabel = isCollapsed
    ? t('orgChart.expand', { count: node.children.length })
    : t('orgChart.collapse', { count: node.children.length })

  // 图标按钮等交互元素的键盘事件会冒泡到这里，先按 target 判定，避免
  // 「折叠 + 选中」双触发。
  const handleKeyDown = (event: ReactKeyboardEvent<HTMLElement>): void => {
    if (event.target !== event.currentTarget) return
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    onSelect?.(node.id)
  }

  return (
    <div className="org-chart__node">
      <EntityStyleCard
        className="org-chart__card"
        readonly
        active={selected}
        cardProps={{
          'data-org-node-id': node.id,
          'data-org-node-type': node.entityType,
          role: 'button',
          tabIndex: 0,
          'aria-pressed': selected,
          'aria-label': name,
          onKeyDown: handleKeyDown
        }}
        head={<h3 className="wf-entity-card__title">{name}</h3>}
        actions={
          hasChildren ? (
            <IconButton
              className="org-chart__toggle"
              size="sm"
              label={toggleLabel}
              aria-expanded={!isCollapsed}
              onClick={() => onToggle(node.id)}
            >
              <ToggleIcon />
            </IconButton>
          ) : undefined
        }
        meta={
          <>
            {node.subType.trim() !== '' ? (
              <span
                className={`org-chart__subtype ${entityChipClass(node.entityType, node.presetKey)}`}
              >
                {node.subType}
              </span>
            ) : null}
            {alias !== undefined ? <span className="org-chart__alias">{alias}</span> : null}
            <span className="org-chart__count">
              {t('orgChart.memberCount', { count: memberCount })}
            </span>
          </>
        }
        chips={
          node.members.length > 0
            ? node.members.map((member) => <OrgChartMemberCard key={member.id} member={member} />)
            : undefined
        }
        chipsClassName="org-chart__members"
      />
      {hasChildren && !isCollapsed ? (
        <div className="org-chart__children">
          {node.children.map((child) => (
            <OrgChartNode
              key={child.id}
              node={child}
              collapsed={collapsed}
              onToggle={onToggle}
              selected={child.id === activeId}
              activeId={activeId}
              onSelect={onSelect}
            />
          ))}
        </div>
      ) : null}
    </div>
  )
}
