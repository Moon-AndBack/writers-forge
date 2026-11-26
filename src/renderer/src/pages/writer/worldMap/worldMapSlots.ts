import { useRef } from 'react'
import type { RefObject } from 'react'

/**
 * 写作页三栏的关系大图插槽：三个 ref 分别指向左栏筛选、中栏画布、右栏详情。
 * `WorldMapPage` 经 `createPortal` 把内容分发到这些常驻插槽，打开大图时不卸载三栏。
 */
export interface WorldMapSlots {
  filters: RefObject<HTMLDivElement | null>
  canvas: RefObject<HTMLDivElement | null>
  details: RefObject<HTMLDivElement | null>
}

/** 一次性创建三个稳定 ref：Writer 重渲染不会击穿 `memo(EditorPane)` 的浅比较。 */
export function useWorldMapSlots(): WorldMapSlots {
  const filters = useRef<HTMLDivElement | null>(null)
  const canvas = useRef<HTMLDivElement | null>(null)
  const details = useRef<HTMLDivElement | null>(null)
  return { filters, canvas, details }
}
