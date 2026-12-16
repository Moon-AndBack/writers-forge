import { useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react'

/** 面板视口坐标（panel portal 到 body 并改 position:fixed，坐标为视口坐标系）。 */
export interface AnchoredPanelPosition {
  left: number
  top: number
  width: number
}

/** 面板与触发器的间距（对齐原 form-select.css 的 top: calc(100% + 6px)） */
const PANEL_GAP = 6
/** 面板贴视口边缘时保留的留白 */
const PANEL_PAD = 8

export interface AnchoredPanelOptions {
  /** 面板是否打开；关闭时不挂监听。 */
  open: boolean
  /** 触发器（或组件根）引用，作为定位锚点与外部点击判定之一。 */
  rootRef: RefObject<HTMLElement | null>
  /** portal 面板引用，作为外部点击判定的另一区域。 */
  panelRef: RefObject<HTMLElement | null>
  /** 判定为外部点击时调用（关闭下拉并清理状态）。 */
  onDismiss: () => void
  /** 面板坐标 setter；由调用方持有状态，关闭时随 `onDismiss` 一并清空。 */
  setPos: Dispatch<SetStateAction<AnchoredPanelPosition | null>>
}

/**
 * 下拉 / 组合框共用交互：点击外部关闭 + portal 面板定位与滚动 / 缩放重算。
 *
 * 定位以 `rootRef` 矩形为锚——左对齐、同宽；下方空间不足时上翻；滚动 / 缩放时重算。
 */
export function useAnchoredPanel({
  open,
  rootRef,
  panelRef,
  onDismiss,
  setPos
}: AnchoredPanelOptions): void {
  // 点击组件外部关闭（面板已 portal 到 body，故需同时检查触发器与面板引用）
  useEffect(() => {
    if (!open) return undefined
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return
      onDismiss()
    }
    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [open, onDismiss, rootRef, panelRef])

  // 定位：面板 portal 到 body 并改 position:fixed（逃逸 overflow 裁剪），以触发器矩形
  // 为锚——左对齐、同宽；下方空间不足时上翻；滚动 / 缩放时重算。
  useEffect(() => {
    if (!open) return undefined
    const reposition = (): void => {
      const trigger = rootRef.current
      if (!trigger) return
      const rect = trigger.getBoundingClientRect()
      const panelHeight = panelRef.current?.offsetHeight ?? 0
      const width = rect.width
      const left = Math.min(
        Math.max(rect.left, PANEL_PAD),
        Math.max(PANEL_PAD, window.innerWidth - width - PANEL_PAD)
      )
      let top = rect.bottom + PANEL_GAP
      if (top + panelHeight > window.innerHeight - PANEL_PAD) {
        // 下方空间不足：上翻贴触发器上方（面板高于视口时夹取到顶部留白）。
        top = Math.max(PANEL_PAD, rect.top - PANEL_GAP - panelHeight)
      }
      setPos({ left, top, width })
    }
    reposition()
    window.addEventListener('scroll', reposition, true)
    window.addEventListener('resize', reposition)
    return () => {
      window.removeEventListener('scroll', reposition, true)
      window.removeEventListener('resize', reposition)
    }
  }, [open, rootRef, panelRef, setPos])
}
