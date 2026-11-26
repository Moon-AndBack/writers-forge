/**
 * 右栏只读详情分区（全书关系大图 / 子类字段共用，AGENTS §9）。
 *
 * 底座复用通用 `.pane-region`（`--soft-solid` + 6 内衬 + `--r-lg`），标题统一为
 * `.wf-detail-section__title`；内容由调用方以 `.wf-readonly-block` 值块承载，
 * 形成「分区软底 → 只读值块」两层，不复制编辑字段块 `.wf-edit-block`。
 *
 * 本组件只负责分区外壳，不渲染输入 / 保存 / 返回等交互；调用方可追加类名
 * （如全书关系大图正文分区需要 `flex: 1` 占满剩余高度）。
 */
import type { ReactElement, ReactNode } from 'react'

export interface DetailSectionProps {
  /** 分区标题（由调用方经 i18n 取）。 */
  title: string
  /** 追加类名：分区伸缩 / 内滚上限等域内布局差异。 */
  className?: string
  children: ReactNode
}

/** 右栏只读详情分区：`pane-region` 软底 + 统一标题。 */
export function DetailSection({ title, className, children }: DetailSectionProps): ReactElement {
  return (
    <section
      className={`pane-region wf-detail-section${className === undefined ? '' : ` ${className}`}`}
    >
      <h3 className="wf-detail-section__title">{title}</h3>
      {children}
    </section>
  )
}

export default DetailSection
