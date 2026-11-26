/**
 * CanvasGraph：共享 Canvas 关系图引擎（B1，不绑定具体业务）。
 *
 * 数据流：`model` → 可见集（类型 / 关系组 / 隐藏未连线 / 折叠）→ 布局签名 →
 * 布局引擎 → Canvas 2D 绘制。布局模式二选一：`force`（默认，力导向模拟）
 * 或 `layered`（按父链确定性 tidy tree，根在上、父居中于子，折叠后重排）。
 * 未连线节点不进入主图力 / 分层，固定在主图下方托盘（按类型分组），fit 合并两者。
 * React 只负责装配相机 / 主题 / 交互；每帧位置、悬停与拖拽由 ref + rAF 驱动，
 * 避免模拟循环触发高频 React 更新。
 *
 * 无障碍：外层 viewport 是可聚焦 listbox，Canvas 仅视觉层；隐藏 option 列表
 * 提供节点名称与 aria-activedescendant 目标。方向键切换、Enter / 空格选中、
 * Shift+Enter 折叠、Home / End 首尾、+ / - / 0（或 F）缩放与适应。
 *
 * B2–B4 接入提示：`model` 与各筛选 Set 建议用 useMemo 稳定引用；折叠为受控
 * `collapsedIds`；首次可见节点布局完成后自动 fit，之后折叠 / 显隐只重排不抢相机。
 * 外部搜索定位可通过 ref 的 `CanvasGraphHandle.centerOnNode` / `fit` 调用；
 * `resetLayout` 丢弃拖拽位移并清会话位置缓存（三图均可用）。
 */
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import {
  computeCanvasGraphEdgeCurveOffsets,
  computeCanvasGraphView,
  resolveCanvasGraphNodeShape
} from './canvasGraphModel'
import type { CanvasGraphModel } from './canvasGraphModel'
import { clampCanvasGraphCurveOffset } from './canvasGraphGeometry'
import type { CanvasGraphNodeVisual, CanvasGraphPoint } from './canvasGraphGeometry'
import type { CanvasGraphLayoutMode } from './canvasGraphLayeredLayout'
import { buildCanvasGraphPaint } from './canvasGraphPaint'
import { CanvasGraphEdgeRouteCache } from './canvasGraphEdgeRouting'
import { renderCanvasGraph } from './canvasGraphRender'
import type { CanvasGraphRenderFrame } from './canvasGraphRender'
import { CanvasGraphControls } from './CanvasGraphControls'
import { useCanvasGraphCamera } from './useCanvasGraphCamera'
import { useCanvasGraphInteraction } from './useCanvasGraphInteraction'
import { useCanvasGraphSimulation } from './useCanvasGraphSimulation'
import { useCanvasGraphTheme } from './useCanvasGraphTheme'
import { useCanvasGraphUnlinkedZone } from './useCanvasGraphUnlinkedZone'
import {
  clearGraphNodePositions,
  readGraphNodePositions,
  writeGraphNodePosition
} from './graphNodePositionCache'
import '../../styles/components/graph-canvas.css'

const EMPTY_POSITIONS: ReadonlyMap<number, CanvasGraphPoint> = new Map()
const EMPTY_EDGE_ROUTE_OFFSETS: ReadonlyMap<number, number> = new Map()

export interface CanvasGraphViewportInfo {
  x: number
  y: number
  scale: number
  width: number
  height: number
}

/** 命令式接口：搜索定位 / 外部“适应画布”按钮使用。 */
export interface CanvasGraphHandle {
  fit: () => void
  centerOn: (x: number, y: number, scale?: number) => void
  /** 将指定节点移到视口中心（不改变当前缩放，可传 scale 覆盖）。 */
  centerOnNode: (id: number, scale?: number) => void
  /** 丢弃节点拖拽位移并清会话缓存；力导向重新种子，分层重算 tidy tree。 */
  resetLayout: () => void
  getViewport: () => CanvasGraphViewportInfo
}

export interface CanvasGraphProps {
  /** 节点 / 边 / 类型 / 关系组。建议调用方用 useMemo 稳定引用。 */
  model: CanvasGraphModel
  /** 受控选中节点。 */
  selectedId?: number | null
  /** 受控折叠集合（只影响有后代的节点；节点自身保持可见）。 */
  collapsedIds?: ReadonlySet<number>
  onSelectNode?: (id: number) => void
  onToggleCollapse?: (id: number) => void
  /** 相机变化回调（含首次 fit 与每次平移 / 缩放）。 */
  onViewportChange?: (viewport: CanvasGraphViewportInfo) => void
  /** 缩放下限，默认 0.2。 */
  minScale?: number
  /** 缩放上限，默认 2.5。 */
  maxScale?: number
  /** 可访问名称；缺省取 graphCanvas.canvas.label。 */
  ariaLabel?: string
  visibleTypes?: ReadonlySet<string>
  visibleGroups?: ReadonlySet<string>
  /** 隐藏整个未连线托盘（主图只保留有边节点），默认 false。 */
  hideUnlinked?: boolean
  /** 未连线托盘标题；缺省取 `graphCanvas.unlinked.title`。 */
  unlinkedTitle?: string
  /** 未连线托盘说明；缺省取 `graphCanvas.unlinked.hint`。 */
  unlinkedHint?: string
  /** 未连线节点按类型分组；默认 true（单类型也显示组标题）。 */
  groupUnlinkedByType?: boolean
  /** 右下角缩放控件，默认显示。 */
  showControls?: boolean
  /** 边标签总开关，默认显示（低缩放下仍会自动隐藏）。 */
  showEdgeLabels?: boolean
  /** 布局模式：`force`（默认力导向）或 `layered`（确定性分层树）。 */
  layoutMode?: CanvasGraphLayoutMode
  /** 本次应用会话的拖拽位置缓存 key；省略则不缓存。 */
  positionCacheKey?: string
  className?: string
}

export const CanvasGraph = forwardRef<CanvasGraphHandle, CanvasGraphProps>(function CanvasGraph(
  {
    model,
    selectedId = null,
    collapsedIds,
    onSelectNode,
    onToggleCollapse,
    onViewportChange,
    minScale,
    maxScale,
    ariaLabel,
    visibleTypes,
    visibleGroups,
    hideUnlinked = false,
    unlinkedTitle,
    unlinkedHint,
    groupUnlinkedByType = true,
    showControls = true,
    showEdgeLabels = true,
    layoutMode = 'force',
    positionCacheKey,
    className
  }: CanvasGraphProps,
  ref
): ReactElement {
  const { t } = useTranslation('graphCanvas')
  const baseId = useId()
  const viewportRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const routeCacheRef = useRef<CanvasGraphEdgeRouteCache | null>(null)
  const edgeFrameRef = useRef<CanvasGraphRenderFrame | null>(null)
  const theme = useCanvasGraphTheme()
  const camera = useCanvasGraphCamera(viewportRef, { minScale, maxScale })
  const [activeId, setActiveId] = useState<number | null>(selectedId ?? null)
  const [focused, setFocused] = useState(false)
  const [settleVersion, setSettleVersion] = useState(0)
  const viewportCallbackRef = useRef(onViewportChange)
  const unlinkedTitleText = unlinkedTitle ?? t('unlinked.title')
  const unlinkedHintText = unlinkedHint ?? t('unlinked.hint')
  const handleSettled = useCallback((): void => {
    setSettleVersion((version) => version + 1)
  }, [])

  const view = useMemo(
    () =>
      computeCanvasGraphView(model, {
        collapsedIds,
        visibleTypes,
        visibleGroups,
        hideUnlinked
      }),
    [model, collapsedIds, visibleTypes, visibleGroups, hideUnlinked]
  )

  const selectedVisible = selectedId !== null && view.visibleIds.has(selectedId)
  const activeVisible = activeId !== null && view.visibleIds.has(activeId)
  const effectiveActiveId = focused
    ? activeVisible
      ? activeId
      : selectedVisible
        ? selectedId
        : null
    : selectedVisible
      ? selectedId
      : activeVisible
        ? activeId
        : null

  const visuals = useMemo(() => {
    const map = new Map<number, CanvasGraphNodeVisual>()
    for (const node of view.nodes) {
      const shape = resolveCanvasGraphNodeShape(node, view.typeByKey)
      const size = theme.nodeSizes[shape]
      map.set(node.id, { shape, width: size.width, height: size.height })
    }
    return map
  }, [theme.nodeSizes, view])

  const curveOffsets = useMemo(() => computeCanvasGraphEdgeCurveOffsets(view.edges), [view.edges])
  const paint = useMemo(() => buildCanvasGraphPaint(view, theme), [theme, view])
  const cachedPositions = useMemo(
    () => (positionCacheKey === undefined ? undefined : readGraphNodePositions(positionCacheKey)),
    [positionCacheKey]
  )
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

  const simulation = useCanvasGraphSimulation({
    nodes: view.nodes,
    edges: view.edges,
    visuals,
    descendantCounts: view.childCounts,
    layoutMode,
    fixedIds: view.unlinkedIds,
    initialPinnedPositions: cachedPositions,
    onFrame: scheduleDraw,
    onSettled: handleSettled
  })

  const unlinkedZone = useCanvasGraphUnlinkedZone({
    view,
    visuals,
    theme,
    simulationRef: simulation.simulationRef,
    layoutVersion: simulation.layoutVersion,
    settleVersion,
    title: unlinkedTitleText,
    hint: unlinkedHintText,
    groupByType: groupUnlinkedByType
  })

  const cameraFit = camera.fit
  const contentBounds = unlinkedZone.contentBounds
  const fitToContent = useCallback((): void => {
    const bounds = contentBounds ?? simulation.simulationRef.current?.getBounds() ?? null
    if (bounds !== null) cameraFit(bounds)
  }, [cameraFit, contentBounds, simulation.simulationRef])

  const cameraCenterOn = camera.centerOn
  const centerOnNode = useCallback(
    (id: number, scale?: number): void => {
      const position = simulation.simulationRef.current?.getPositions().get(id)
      if (position !== undefined) cameraCenterOn(position.x, position.y, scale)
    },
    [cameraCenterOn, simulation.simulationRef]
  )

  const simulationResetLayout = simulation.resetLayout
  const simulationRef = simulation.simulationRef
  const resetLayout = useCallback((): void => {
    if (positionCacheKey !== undefined) clearGraphNodePositions(positionCacheKey)
    simulationResetLayout()
    const bounds = contentBounds ?? simulationRef.current?.getBounds() ?? null
    if (bounds !== null) cameraFit(bounds)
  }, [cameraFit, contentBounds, positionCacheKey, simulationRef, simulationResetLayout])

  const simulationMoveNode = simulation.moveNode
  const handleNodeMove = useCallback(
    (id: number, x: number, y: number): void => {
      simulationMoveNode(id, x, y)
      if (positionCacheKey !== undefined) writeGraphNodePosition(positionCacheKey, id, x, y)
    },
    [positionCacheKey, simulationMoveNode]
  )

  useImperativeHandle(
    ref,
    () => ({
      fit: fitToContent,
      centerOn: cameraCenterOn,
      centerOnNode,
      resetLayout,
      getViewport: () => ({
        x: camera.camera.x,
        y: camera.camera.y,
        scale: camera.camera.scale,
        width: camera.size.width,
        height: camera.size.height
      })
    }),
    [
      camera.camera,
      camera.size.height,
      camera.size.width,
      cameraCenterOn,
      centerOnNode,
      fitToContent,
      resetLayout
    ]
  )

  const interaction = useCanvasGraphInteraction({
    viewportRef,
    camera,
    view,
    visuals,
    simulationRef: simulation.simulationRef,
    selectedId,
    activeId: effectiveActiveId,
    edgeFrameRef,
    collapseEnabled: onToggleCollapse !== undefined && camera.camera.scale >= theme.lodNameScale,
    onActivate: setActiveId,
    onSelectNode,
    onToggleCollapse,
    onReheat: simulation.reheat,
    onNodeMove: handleNodeMove,
    onRequestDraw: scheduleDraw,
    onFit: fitToContent
  })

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
      hoverId: interaction.hoverRef.current,
      hoveredEdgeId: interaction.edgeHoverRef.current,
      activeId: focused ? effectiveActiveId : null,
      showEdgeLabels,
      collapseEnabled: onToggleCollapse !== undefined,
      zone: unlinkedZone.zone
    })
  }, [
    camera.camera,
    camera.dpr,
    camera.size,
    curveOffsets,
    effectiveActiveId,
    focused,
    interaction.edgeHoverRef,
    interaction.hoverRef,
    layoutMode,
    onToggleCollapse,
    paint,
    selectedId,
    showEdgeLabels,
    simulation.layoutVersion,
    simulation.simulationRef,
    theme,
    unlinkedZone.zone,
    view,
    visuals
  ])

  useLayoutEffect(() => {
    drawRef.current = draw
    scheduleDraw()
  }, [draw, scheduleDraw])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null) return
    const width = Math.max(1, Math.round(camera.size.width * camera.dpr))
    const height = Math.max(1, Math.round(camera.size.height * camera.dpr))
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    scheduleDraw()
  }, [camera.dpr, camera.size, scheduleDraw])

  const hasFittedRef = useRef(false)
  useEffect(() => {
    if (hasFittedRef.current || view.nodes.length === 0) return
    if (camera.size.width <= 0 || camera.size.height <= 0) return
    if (view.unlinkedIds.size > 0 && unlinkedZone.zone === null) return
    const bounds = contentBounds ?? simulation.simulationRef.current?.getBounds() ?? null
    if (bounds === null) return
    camera.fit(bounds)
    hasFittedRef.current = true
  }, [
    camera,
    camera.size.height,
    camera.size.width,
    contentBounds,
    simulation.layoutVersion,
    simulation.simulationRef,
    unlinkedZone.zone,
    view.nodes.length,
    view.unlinkedIds.size
  ])

  useEffect(() => {
    viewportCallbackRef.current = onViewportChange
  }, [onViewportChange])

  useEffect(() => {
    if (camera.size.width <= 0 || camera.size.height <= 0) return
    viewportCallbackRef.current?.({
      x: camera.camera.x,
      y: camera.camera.y,
      scale: camera.camera.scale,
      width: camera.size.width,
      height: camera.size.height
    })
  }, [camera.camera, camera.size])

  const optionId = (id: number): string => `${baseId}-node-${id}`
  const hintId = `${baseId}-hint`
  const classes = ['wf-canvas-graph', className ?? ''].filter(Boolean).join(' ')

  return (
    <div className={classes}>
      <div
        ref={viewportRef}
        className={`wf-canvas-graph__viewport${camera.panning ? ' is-panning' : ''}`}
        role="listbox"
        tabIndex={0}
        aria-label={ariaLabel ?? t('canvas.label')}
        aria-activedescendant={effectiveActiveId === null ? undefined : optionId(effectiveActiveId)}
        aria-describedby={hintId}
        {...interaction.handlers}
        onFocus={() => {
          interaction.handlers.onFocus()
          setFocused(true)
        }}
        onBlur={() => setFocused(false)}
      >
        <canvas ref={canvasRef} className="wf-canvas-graph__canvas" aria-hidden="true" />
        <span id={hintId} className="wf-canvas-graph__hint">
          {t('canvas.keyboardHint')}
        </span>
        <div className="wf-canvas-graph__options" role="presentation">
          {view.nodes.map((node) => (
            <div
              key={node.id}
              id={optionId(node.id)}
              role="option"
              aria-selected={node.id === selectedId}
              className="wf-canvas-graph__option"
            >
              {node.name}
            </div>
          ))}
        </div>
      </div>
      {showControls ? (
        <CanvasGraphControls
          percent={camera.percent}
          onZoomIn={camera.zoomIn}
          onZoomOut={camera.zoomOut}
          onFit={fitToContent}
          onResetLayout={resetLayout}
        />
      ) : null}
    </div>
  )
})

export default CanvasGraph
