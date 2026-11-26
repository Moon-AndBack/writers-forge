/**
 * CanvasGraph 相机：视口尺寸 / DPR 监测、拖拽平移、滚轮锚点缩放、按钮缩放、
 * fit 与 centerOn。坐标以 `.wf-canvas-graph__viewport` 左上角为原点，相机变换为
 * `screen = world × scale + (x, y)`。
 *
 * 相机状态同时保存在 state（驱动 React / 控件百分比）与 ref（交互回调读取最新值，
 * 避免拖拽 / 滚轮在连续事件里读到过期闭包）。滚轮必须用原生非 passive 监听才能
 * preventDefault。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { CanvasGraphBounds } from './canvasGraphGeometry'

export const CANVAS_GRAPH_MIN_SCALE = 0.2
export const CANVAS_GRAPH_MAX_SCALE = 2.5

const ZOOM_SENSITIVITY = 0.0015
const ZOOM_STEP = 1.2
const DEFAULT_FIT_PADDING = 56
const MAX_DPR = 2

export interface CanvasGraphCameraTransform {
  x: number
  y: number
  scale: number
}

export interface CanvasGraphViewportSize {
  width: number
  height: number
}

export interface CanvasGraphCameraOptions {
  minScale?: number
  maxScale?: number
}

export interface CanvasGraphCameraApi {
  camera: CanvasGraphCameraTransform
  cameraRef: RefObject<CanvasGraphCameraTransform>
  size: CanvasGraphViewportSize
  dpr: number
  percent: number
  panning: boolean
  setCamera: (next: CanvasGraphCameraTransform) => void
  panTo: (x: number, y: number) => void
  setPanning: (panning: boolean) => void
  zoomIn: () => void
  zoomOut: () => void
  fit: (bounds: CanvasGraphBounds, padding?: number) => void
  centerOn: (x: number, y: number, scale?: number) => void
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function readDpr(): number {
  if (typeof window === 'undefined') return 1
  return Math.min(MAX_DPR, window.devicePixelRatio || 1)
}

export function useCanvasGraphCamera(
  viewportRef: RefObject<HTMLDivElement | null>,
  options: CanvasGraphCameraOptions = {}
): CanvasGraphCameraApi {
  const { minScale = CANVAS_GRAPH_MIN_SCALE, maxScale = CANVAS_GRAPH_MAX_SCALE } = options
  const [camera, setCameraState] = useState<CanvasGraphCameraTransform>({
    x: 0,
    y: 0,
    scale: 1
  })
  const cameraRef = useRef<CanvasGraphCameraTransform>(camera)
  const [size, setSize] = useState<CanvasGraphViewportSize>({ width: 0, height: 0 })
  const [dpr, setDpr] = useState<number>(readDpr)
  const [panning, setPanningState] = useState(false)

  const setCamera = useCallback((next: CanvasGraphCameraTransform): void => {
    cameraRef.current = next
    setCameraState(next)
  }, [])

  const panTo = useCallback(
    (x: number, y: number): void => {
      setCamera({ ...cameraRef.current, x, y })
    },
    [setCamera]
  )

  const setPanning = useCallback((next: boolean): void => {
    setPanningState(next)
  }, [])

  // 视口尺寸 / DPR 监测：ResizeObserver 处理布局变化，window resize 补 DPR 变化。
  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    const measure = (): void => {
      const rect = viewport.getBoundingClientRect()
      setSize((previous) =>
        previous.width === rect.width && previous.height === rect.height
          ? previous
          : { width: rect.width, height: rect.height }
      )
      const nextDpr = readDpr()
      setDpr((previous) => (previous === nextDpr ? previous : nextDpr))
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(viewport)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [viewportRef])

  const zoomAt = useCallback(
    (anchorX: number, anchorY: number, factor: number): void => {
      const previous = cameraRef.current
      const nextScale = clamp(previous.scale * factor, minScale, maxScale)
      if (nextScale === previous.scale) return
      const ratio = nextScale / previous.scale
      setCamera({
        x: anchorX - (anchorX - previous.x) * ratio,
        y: anchorY - (anchorY - previous.y) * ratio,
        scale: nextScale
      })
    },
    [maxScale, minScale, setCamera]
  )

  // 滚轮必须原生非 passive 监听；缩放锚点为鼠标位置。
  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    const handleWheel = (event: WheelEvent): void => {
      event.preventDefault()
      const rect = viewport.getBoundingClientRect()
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY
      const factor = Math.exp(-delta * ZOOM_SENSITIVITY)
      zoomAt(event.clientX - rect.left, event.clientY - rect.top, factor)
    }
    viewport.addEventListener('wheel', handleWheel, { passive: false })
    return () => viewport.removeEventListener('wheel', handleWheel)
  }, [viewportRef, zoomAt])

  const zoomIn = useCallback((): void => {
    const rect = viewportRef.current?.getBoundingClientRect()
    if (rect === undefined) return
    zoomAt(rect.width / 2, rect.height / 2, ZOOM_STEP)
  }, [viewportRef, zoomAt])

  const zoomOut = useCallback((): void => {
    const rect = viewportRef.current?.getBoundingClientRect()
    if (rect === undefined) return
    zoomAt(rect.width / 2, rect.height / 2, 1 / ZOOM_STEP)
  }, [viewportRef, zoomAt])

  const fit = useCallback(
    (bounds: CanvasGraphBounds, padding = DEFAULT_FIT_PADDING): void => {
      const rect = viewportRef.current?.getBoundingClientRect()
      if (rect === undefined || rect.width <= 0 || rect.height <= 0) return
      const width = bounds.maxX - bounds.minX
      const height = bounds.maxY - bounds.minY
      if (width <= 0 || height <= 0) return
      const scale = clamp(
        Math.min(1, (rect.width - padding * 2) / width, (rect.height - padding * 2) / height),
        minScale,
        maxScale
      )
      const centerX = (bounds.minX + bounds.maxX) / 2
      const centerY = (bounds.minY + bounds.maxY) / 2
      setCamera({
        x: rect.width / 2 - centerX * scale,
        y: rect.height / 2 - centerY * scale,
        scale
      })
    },
    [maxScale, minScale, setCamera, viewportRef]
  )

  const centerOn = useCallback(
    (x: number, y: number, scale?: number): void => {
      const rect = viewportRef.current?.getBoundingClientRect()
      if (rect === undefined) return
      const nextScale =
        scale === undefined ? cameraRef.current.scale : clamp(scale, minScale, maxScale)
      setCamera({
        x: rect.width / 2 - x * nextScale,
        y: rect.height / 2 - y * nextScale,
        scale: nextScale
      })
    },
    [maxScale, minScale, setCamera, viewportRef]
  )

  return {
    camera,
    cameraRef,
    size,
    dpr,
    percent: Math.round(camera.scale * 100),
    panning,
    setCamera,
    panTo,
    setPanning,
    zoomIn,
    zoomOut,
    fit,
    centerOn
  }
}
