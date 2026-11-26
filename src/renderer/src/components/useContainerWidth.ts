import { useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'

/** 容器宽度实测的防抖时长：拖拽分栏 / 窗口缩放结束后再重排一次。 */
const WIDTH_DEBOUNCE_MS = 120

/**
 * 观察容器 clientWidth（防抖）：供画布布局作为 `maxWidth`。
 *
 * 首帧同步读取一次，避免先按默认宽度布局再跳变；随后 ResizeObserver 的
 * 连续回调只在防抖窗口结束后写回一次 state。人物关系图与世界观四类图共用。
 */
export function useContainerWidth(ref: RefObject<HTMLDivElement | null>): number {
  const [width, setWidth] = useState(0)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return

    let timer: number | null = null
    let frame = 0

    const read = (): void => {
      frame = 0
      const next = Math.max(0, Math.round(element.clientWidth))
      setWidth((prev) => (prev === next ? prev : next))
    }
    const schedule = (): void => {
      if (timer !== null) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        timer = null
        frame = requestAnimationFrame(read)
      }, WIDTH_DEBOUNCE_MS)
    }

    read()
    const observer = new ResizeObserver(schedule)
    observer.observe(element)

    return () => {
      observer.disconnect()
      if (timer !== null) window.clearTimeout(timer)
      if (frame !== 0) cancelAnimationFrame(frame)
    }
  }, [ref])

  return width
}
