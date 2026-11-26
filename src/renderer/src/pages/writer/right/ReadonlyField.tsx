/**
 * 只读属性表单元格（右栏只读详情共用，AGENTS §9）。
 *
 * `dt` 标签 + `dd` 值由外层 `<div>` 包裹后放进 `<dl>`：HTML 允许 `dl` 直接包含
 * `div` 分组，读屏仍按「术语 → 描述」配对；结构上的 `div` 用于承载 subgrid
 * （`dt` / `dd` 无法既作单元格又跨列）。
 *
 * 视觉复用 `styles/writer-entities-overview.css` 的 `.wf-entity-detail__field` /
 * `__label` / `__value`：调用方需把本组件放进 `.wf-entity-detail__form` 网格。
 */
import type { ReactElement, ReactNode } from 'react'

export interface ReadonlyFieldProps {
  /** 左侧标签（`dt`）。 */
  label: string
  /** 值跨整行：从标签列之后一直延伸到右缘（长列表 / 位置串）。 */
  wide?: boolean
  /** 值弱化（空值占位，如「暂无」）。 */
  muted?: boolean
  children: ReactNode
}

/** 只读属性表单元格。 */
export function ReadonlyField({
  label,
  wide = false,
  muted = false,
  children
}: ReadonlyFieldProps): ReactElement {
  return (
    <div className={`wf-entity-detail__field${wide ? ' wf-entity-detail__field--wide' : ''}`}>
      <dt className="wf-entity-detail__label">{label}</dt>
      <dd className={`wf-entity-detail__value${muted ? ' wf-entity-detail__value--muted' : ''}`}>
        {children}
      </dd>
    </div>
  )
}

export default ReadonlyField
