import type { ReactElement, ReactNode } from 'react'
import GraphNodeCard from './GraphNodeCard'
import type { EntityStyleCardProps } from './ui'

export interface GraphUnlinkedNodeProps {
  /** 已按域内 i18n 兜底后的展示名。 */
  name: string
  /** 子类 / 类型胶囊文案；空串不渲染。 */
  subtype?: string
  /** 类别 chip 文案；缺省回退 `subtype`。 */
  typeLabel?: string
  /** 别名胶囊文案（最多渲染前 2 个）。 */
  aliases?: string[]
  /** 卡片摘要（单行省略）；空串不渲染。 */
  summary?: string
  /** 胶囊配色类（如 `chip-m-character` / `chip-p-*`），由调用方按实体域传入。 */
  chipClassName?: string
  /** 计数文案（关系数 / 成员数 / 度数），由调用方完成 i18n。 */
  count?: ReactNode
  active?: boolean
  /** 拖拽中：只切换光标，不是选中态。 */
  dragging?: boolean
  /** 点击 / 键盘选中；省略时卡片只读，不进入 tab 序。 */
  onSelect?: () => void
  className?: string
  /** 透传定位坐标、拖拽事件与 `data-*`（画布 fit / 连线 / 选中判定依赖）。 */
  cardProps?: EntityStyleCardProps['cardProps']
}

/**
 * 未连线节点卡：人物关系图 / 全书关系大图 / 势力架构图共用。
 *
 * 保留既有域内 props 作为薄包装，视觉 / 键盘 / 无障碍语义统一交给
 * `GraphNodeCard`；`wf-graph-unlinked__node` 仅用于未连线区的定位变体。
 */
export default function GraphUnlinkedNode({
  name,
  subtype,
  typeLabel,
  aliases,
  summary,
  chipClassName,
  count,
  active = false,
  dragging = false,
  onSelect,
  className,
  cardProps
}: GraphUnlinkedNodeProps): ReactElement {
  const classes = ['wf-graph-unlinked__node', className ?? ''].filter(Boolean).join(' ')

  return (
    <GraphNodeCard
      name={name}
      subtype={subtype}
      typeLabel={typeLabel}
      aliases={aliases}
      summary={summary}
      type={chipClassName ?? ''}
      count={count}
      selected={active}
      dragging={dragging}
      onSelect={onSelect}
      className={classes}
      cardProps={cardProps}
    />
  )
}
