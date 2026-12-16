import type { HTMLAttributes, ReactNode, RefObject } from 'react'

export interface VirtualCardGridProps<T> {
  items: readonly T[]
  getKey: (item: T) => string | number
  renderCard: (item: T) => ReactNode
  /** 无 CSS 轨道可读时的兜底最小卡宽（默认 240）。 */
  minCardWidth?: number
  /** 无 CSS 间距可读时的兜底间距（默认 12，与 `.wf-card-grid` 一致）。 */
  gap?: number
  /** 单行卡片高度的初始估算（默认 160；书架卡约 400）。 */
  estimateHeight?: number
  /** 原网格类名：会同时落到根节点与每一行容器上。 */
  className?: string
  /** 原网格 ref（调用方 `useStableMeasure` / 宽度测量用）。 */
  gridRef?: RefObject<HTMLDivElement | null> | ((node: HTMLDivElement | null) => void)
  /** 透传到根节点的其余属性（`aria-label` / `onMouseOver` 等）。 */
  gridProps?: Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'style' | 'children'>
  /** 滚动时回调（用于关闭依赖卡片 DOM 的悬停卡）。 */
  onScroll?: () => void
}
