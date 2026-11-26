import { Fragment } from 'react'
import type { ReactElement, ReactNode } from 'react'

/** 画布坐标下的未连线区几何（与 `layoutUnlinkedTray` / 两套布局输出同构）。 */
export interface GraphUnlinkedArea {
  x: number
  y: number
  width: number
  titleHeight: number
  /** 标题带 + 全部卡片行总高，供 zone 背景层计算包围盒。 */
  height: number
}

/** 未连线区内的分组标题锚点（画布坐标，取布局坐标而非拖拽覆盖）。 */
export interface GraphUnlinkedGroup {
  key: string
  label: ReactNode
  count?: number
  x: number
  y: number
}

export interface GraphUnlinkedSectionProps<T> {
  title: ReactNode
  hint?: ReactNode
  count?: number
  /**
   * `overlay`：标题 / 分组标题 / 节点由画布绝对定位承载；
   * `flow`：普通块级 section + 固定三列网格（架构图孤儿区）。
   */
  variant: 'overlay' | 'flow'
  /** overlay 必填：标题带几何。 */
  area?: GraphUnlinkedArea
  /** overlay 可选：类型分组标题（全书关系大图）。 */
  groups?: readonly GraphUnlinkedGroup[]
  nodes: readonly T[]
  getNodeKey: (node: T) => string | number
  renderNode: (node: T) => ReactNode
  className?: string
  ariaLabel?: string
}

/**
 * 未连线区共享外壳：标题 / 说明 / 计数 / 分组标题与节点槽位三图共用。
 *
 * **overlay 根约束（勿改）**：根节点与节点槽位都是 `display: contents`，
 * 不得加 `position` / `transform` / `contain` / `filter` 等会建立包含块的属性。
 * 画布节点依赖 `offsetParent` 实测坐标做 fit 与连线测量；一旦这里成为
 * 包含块，`offsetLeft/Top` 会带上本层偏移，取景与连线都会错位。
 * zone 背景层是根内的绝对定位装饰，参照最近的画布包含块，不改变本层包含块语义。
 *
 * 视觉统一：标题 12 / 600 `--text`，说明与计数 10 `--text-mute`，分组标题
 * 10 `--text-dim`；无边框 / 分隔线，不新增字号与颜色。
 */
export function GraphUnlinkedSection<T>({
  title,
  hint,
  count,
  variant,
  area,
  groups,
  nodes,
  getNodeKey,
  renderNode,
  className,
  ariaLabel
}: GraphUnlinkedSectionProps<T>): ReactElement {
  const classes = ['wf-graph-unlinked', `wf-graph-unlinked--${variant}`, className ?? '']
    .filter(Boolean)
    .join(' ')
  const headerStyle =
    variant === 'overlay' && area !== undefined
      ? { left: area.x, top: area.y, width: area.width, height: area.titleHeight }
      : undefined
  // overlay 区几何由布局锁定，zone 只向外扩 8px 后作为纯装饰背景；flow 的
  // zone 由 section 自身背景承担（避免给它 position 而改变卡片 offsetParent）。
  const zoneStyle =
    variant === 'overlay' && area !== undefined
      ? {
          left: area.x - 8,
          top: area.y - 8,
          width: area.width + 16,
          height: area.height + 16
        }
      : undefined

  return (
    <section className={classes} aria-label={ariaLabel}>
      {variant === 'overlay' && area !== undefined ? (
        <div className="wf-graph-unlinked__zone" style={zoneStyle} aria-hidden="true" />
      ) : null}
      <div className="wf-graph-unlinked__head" style={headerStyle}>
        <span className="wf-graph-unlinked__title">{title}</span>
        {hint !== undefined && hint !== null ? (
          <span className="wf-graph-unlinked__hint">{hint}</span>
        ) : null}
        {count !== undefined ? <span className="wf-graph-unlinked__count">{count}</span> : null}
      </div>
      {variant === 'overlay' && groups !== undefined
        ? groups.map((group) => (
            <div
              key={group.key}
              className="wf-graph-unlinked__group"
              style={{ left: group.x, top: group.y }}
            >
              <span>{group.label}</span>
              {group.count !== undefined ? (
                <span className="wf-graph-unlinked__group-count">{group.count}</span>
              ) : null}
            </div>
          ))
        : null}
      <div className="wf-graph-unlinked__nodes">
        {nodes.map((node) => (
          <Fragment key={getNodeKey(node)}>{renderNode(node)}</Fragment>
        ))}
      </div>
    </section>
  )
}

export default GraphUnlinkedSection
