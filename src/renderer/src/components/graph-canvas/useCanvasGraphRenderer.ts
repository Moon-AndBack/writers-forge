/**
 * CanvasGraph 渲染调度 hook：rAF 合并重绘、边路由缓存、Canvas 2D 绘制与画布
 * 尺寸同步。逐帧绘制只通过 ref + rAF 驱动，不触发高频 React 更新。
 */
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import type { MutableRefObject, RefObject } from 'react'
import { clampCanvasGraphCurveOffset } from './canvasGraphGeometry'
import type { CanvasGraphNodeVisual, CanvasGraphPoint } from './canvasGraphGeometry'
import type { CanvasGraphLayoutMode } from './canvasGraphLayeredLayout'
import type { CanvasGraphViewState } from './canvasGraphModel'
import type { CanvasGraphPaint } from './canvasGraphPaint'
import { CanvasGraphEdgeRouteCache } from './canvasGraphEdgeRouting'
import { renderCanvasGraph } from './canvasGraphRender'
import type { CanvasGraphRenderFrame } from './canvasGraphRender'
import type { CanvasGraphTheme } from './canvasGraphTheme'
import type { CanvasGraphUnlinkedZone } from './canvasGraphUnlinkedLayout'
import type { CanvasGraphCameraApi } from './useCanvasGraphCamera'
import type { CanvasGraphSimulationHookApi } from './useCanvasGraphSimulation'

const EMPTY_POSITIONS: ReadonlyMap<number, CanvasGraphPoint> = new Map()
const EMPTY_EDGE_ROUTE_OFFSETS: ReadonlyMap<number, number> = new Map()

export interface CanvasGraphDrawSchedulerApi {
  scheduleDraw: () => void
  drawRef: MutableRefObject<() => void>
}

export function useCanvasGraphDrawScheduler(): CanvasGraphDrawSchedulerApi {
  const drawRef = useRef<() => void>(() => {})
  const frameRef = useRef(0)
  const scheduleDraw = useCallback((): void => {
    if (frameRef.current !== 0) return
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0
      drawRef.current()
    })
  }, [])

  useEffect(() => {
    return () => {
      if (frameRef.current === 0) return
      cancelAnimationFrame(frameRef.current)
      // 取消后必须归零：StrictMode 会执行一次 effect cleanup 再重新挂载，
      // 若保留旧 rAF id，后续 scheduleDraw 会被 `frameRef !== 0` 永久挡住。
      frameRef.current = 0
    }
  }, [])

  return { scheduleDraw, drawRef }
}

export interface CanvasGraphRendererOptions {
  canvasRef: RefObject<HTMLCanvasElement | null>
  edgeFrameRef: MutableRefObject<CanvasGraphRenderFrame | null>
  drawRef: MutableRefObject<() => void>
  scheduleDraw: () => void
  camera: CanvasGraphCameraApi
  view: CanvasGraphViewState
  visuals: ReadonlyMap<number, CanvasGraphNodeVisual>
  curveOffsets: ReadonlyMap<number, number>
  paint: CanvasGraphPaint
  theme: CanvasGraphTheme
  selectedId: number | null
  effectiveActiveId: number | null
  focused: boolean
  showEdgeLabels: boolean
  layoutMode: CanvasGraphLayoutMode
  onToggleCollapse?: (id: number) => void
  simulation: CanvasGraphSimulationHookApi
  hoverRef: RefObject<number | null>
  edgeHoverRef: RefObject<number | null>
  zone: CanvasGraphUnlinkedZone | null
}

export function useCanvasGraphRenderer({
  canvasRef,
  edgeFrameRef,
  drawRef,
  scheduleDraw,
  camera,
  view,
  visuals,
  curveOffsets,
  paint,
  theme,
  selectedId,
  effectiveActiveId,
  focused,
  showEdgeLabels,
  layoutMode,
  onToggleCollapse,
  simulation,
  hoverRef,
  edgeHoverRef,
  zone
}: CanvasGraphRendererOptions): void {
  const routeCacheRef = useRef<CanvasGraphEdgeRouteCache | null>(null)

  const draw = useCallback((): void => {
    const canvas = canvasRef.current
    if (canvas === null) return
    const context = canvas.getContext('2d')
    if (context === null) return
    const { width, height } = camera.size
    if (width <= 0 || height <= 0) return
    const simulationInstance = simulation.simulationRef.current
    const positions = simulationInstance?.getPositions() ?? EMPTY_POSITIONS
    let routeCache = routeCacheRef.current
    if (routeCache === null) {
      routeCache = new CanvasGraphEdgeRouteCache()
      routeCacheRef.current = routeCache
    }
    const routeOffsets =
      layoutMode === 'layered'
        ? EMPTY_EDGE_ROUTE_OFFSETS
        : routeCache.update({
            edges: view.edges,
            positions,
            visuals,
            baseOffsets: curveOffsets,
            layoutVersion: simulation.layoutVersion,
            simulationActive: simulationInstance?.isActive() ?? false
          })
    const routedCurveOffsets = new Map(curveOffsets)
    for (const [edgeId, offset] of routeOffsets) {
      const baseOffset = routedCurveOffsets.get(edgeId) ?? 0
      routedCurveOffsets.set(edgeId, clampCanvasGraphCurveOffset(baseOffset + offset))
    }
    edgeFrameRef.current = renderCanvasGraph(context, {
      width,
      height,
      dpr: camera.dpr,
      camera: camera.camera,
      view,
      positions,
      visuals,
      curveOffsets: routedCurveOffsets,
      theme,
      paint,
      selectedId: selectedId ?? null,
      hoverId: hoverRef.current,
      hoveredEdgeId: edgeHoverRef.current,
      activeId: focused ? effectiveActiveId : null,
      showEdgeLabels,
      collapseEnabled: onToggleCollapse !== undefined,
      zone
    })
  }, [
    camera.camera,
    camera.dpr,
    camera.size,
    canvasRef,
    curveOffsets,
    edgeFrameRef,
    effectiveActiveId,
    focused,
    edgeHoverRef,
    hoverRef,
    layoutMode,
    onToggleCollapse,
    paint,
    selectedId,
    showEdgeLabels,
    simulation.layoutVersion,
    simulation.simulationRef,
    theme,
    zone,
    view,
    visuals
  ])

  useLayoutEffect(() => {
    drawRef.current = draw
    scheduleDraw()
  }, [draw, drawRef, scheduleDraw])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null) return
    const width = Math.max(1, Math.round(camera.size.width * camera.dpr))
    const height = Math.max(1, Math.round(camera.size.height * camera.dpr))
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    scheduleDraw()
  }, [camera.dpr, camera.size, canvasRef, scheduleDraw])
}
