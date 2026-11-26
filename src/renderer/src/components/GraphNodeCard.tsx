import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactElement,
  ReactNode
} from 'react'
import { CheckIcon } from './icons'
import { EntityStyleCard, Tag } from './ui'
import type { EntityStyleCardProps } from './ui'

export interface GraphNodeCardProps {
  /** 已按域内 i18n 兜底后的展示名。 */
  name: string
  /** 子类 / 类型胶囊文案；空串不渲染。 */
  subtype?: string
  /** 类别 chip 文案；缺省回退 `subtype`（空串同样不渲染）。 */
  typeLabel?: string
  /** 别名胶囊文案（最多渲染前 2 个）；空数组不渲染别名行。 */
  aliases?: string[]
  /** 卡片摘要（单行省略）；空串不渲染摘要行。 */
  summary?: string
  /**
   * 类型胶囊配色类（`chip-m-*` / `chip-p-*`，可含多个），由调用方按实体域传入。
   * 同时挂到卡片根：世界图 LOD 色块消费根上的 `--chip-bg` / `--chip-fg`。
   */
  type: string
  /** 计数文案（关系数 / 成员数 / 度数），由调用方完成 i18n。 */
  count?: ReactNode
  selected?: boolean
  /** 拖拽中：只切换光标，不是选中态。 */
  dragging?: boolean
  /** 点击 / 键盘选中；省略时卡片只读，不进入 tab 序。 */
  onSelect?: () => void
  className?: string
  /** 透传定位坐标、拖拽事件与 `data-*`（画布 fit / 连线 / 选中判定依赖）。 */
  cardProps?: EntityStyleCardProps['cardProps']
  /** 追加到元信息行末尾的自定义内容。 */
  children?: ReactNode
}

/**
 * 图画布节点卡：人物关系图 / 全书关系大图 / 势力架构图孤儿区共用。
 *
 * 固定 260×96（与 `graphLayoutPrimitives.ts` 的 `GRAPH_NODE_WIDTH/HEIGHT` 同步），
 * 复用 `EntityStyleCard` 的标题行 + 元信息行 + 描述区骨架：标题行内是名称与右侧类别
 * chip，元信息行是别名胶囊 + 右对齐计数，描述区是一行正文摘要。别名 / 摘要为空时
 * 对应行不渲染，卡片仍保持 260×96。类型图标位保留但本批不渲染。
 * 交互语义与画布节点一致：鼠标由画布层按 4px 阈值判定，键盘 / 辅助技术
 * 合成的点击（`detail === 0`）在这里直接触发 `onSelect`。
 * 选中徽标是纯视觉辅助（`aria-hidden`），选中语义仍由 `aria-pressed` 表达。
 */
export default function GraphNodeCard({
  name,
  subtype,
  typeLabel,
  aliases,
  summary,
  type,
  count,
  selected = false,
  dragging = false,
  onSelect,
  className,
  cardProps,
  children
}: GraphNodeCardProps): ReactElement {
  const interactive = onSelect !== undefined
  const hasCount = count !== undefined && count !== null
  const hasChildren = children !== undefined && children !== null
  const chipLabel = typeLabel ?? subtype
  const hasChip = chipLabel !== undefined && chipLabel !== ''
  const aliasChips = (aliases ?? []).filter((alias) => alias.trim() !== '').slice(0, 2)
  const hasAliases = aliasChips.length > 0
  const hasSummary = summary !== undefined && summary.trim() !== ''
  const hasMeta = hasAliases || hasCount || hasChildren

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLElement>): void => {
    cardProps?.onKeyDown?.(event)
    if (!interactive || event.defaultPrevented) return
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    onSelect()
  }

  const handleClick = (event: ReactMouseEvent<HTMLElement>): void => {
    cardProps?.onClick?.(event)
    if (!interactive || event.defaultPrevented) return
    if (event.detail === 0) onSelect()
  }

  const classes = ['wf-graph-node-card', type, dragging ? 'is-dragging' : '', className ?? '']
    .filter(Boolean)
    .join(' ')
  const chipClasses = ['chip-pill', 'wf-graph-node-card__category', type].filter(Boolean).join(' ')

  return (
    <EntityStyleCard
      className={classes}
      active={selected}
      readonly={!interactive}
      compact
      cardProps={{
        ...cardProps,
        ...(interactive
          ? {
              role: 'button',
              tabIndex: 0,
              'aria-pressed': selected,
              'aria-label': name
            }
          : {}),
        onKeyDown: interactive ? handleKeyDown : cardProps?.onKeyDown,
        onClick: handleClick
      }}
      head={
        <>
          <h3 className="wf-entity-card__title">{name}</h3>
          {hasChip ? (
            <Tag tone="neutral" className={chipClasses}>
              {chipLabel}
            </Tag>
          ) : null}
        </>
      }
      meta={
        hasMeta ? (
          <>
            {hasAliases
              ? aliasChips.map((alias, index) => (
                  <Tag
                    key={`alias-${index}`}
                    tone="neutral"
                    className="chip-pill wf-graph-node-card__alias"
                  >
                    {alias}
                  </Tag>
                ))
              : null}
            {hasCount ? <span className="wf-graph-node-card__count">{count}</span> : null}
            {children}
          </>
        ) : undefined
      }
      description={hasSummary ? summary : undefined}
      descriptionClassName="wf-graph-node-card__desc"
      popup={
        selected ? (
          <span className="wf-graph-node-card__check" aria-hidden="true">
            <CheckIcon />
          </span>
        ) : undefined
      }
    />
  )
}
