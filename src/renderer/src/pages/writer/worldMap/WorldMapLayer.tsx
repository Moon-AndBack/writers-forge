import { Suspense, lazy } from 'react'
import type { WorldMapSlots } from './worldMapSlots'

/** 关系大图页面按需加载：仅在打开 `?map=1` 时才拉取页面 chunk。 */
const WorldMapPage = lazy(() => import('./WorldMapPage'))

export interface WorldMapLayerProps {
  /** 是否打开：关闭时不渲染地图页，三栏插槽随 `is-map` 消失。 */
  open: boolean
  /** 当前书籍 id：地图页按书读取实体与关系。 */
  bookId?: string
  /** 关闭关系大图（清除 `?map=1`）。 */
  onClose: () => void
  /** 写作页三栏内常驻的 portal 目标插槽。 */
  slots: WorldMapSlots
}

/**
 * 关系大图分发层：只在打开时挂载懒加载页面，关闭即卸载地图页。
 *
 * 三栏 DOM 与插槽在 `Writer` 的 `.workspace` 内常驻；地图页只经 `createPortal`
 * 把筛选 / 画布 / 详情填进对应插槽，因此编辑器 / Tiptap / 草稿状态开关时保持不变。
 */
export default function WorldMapLayer({ open, bookId, onClose, slots }: WorldMapLayerProps) {
  if (!open) return null
  return (
    <Suspense fallback={null}>
      <WorldMapPage bookId={bookId} onClose={onClose} slots={slots} />
    </Suspense>
  )
}
