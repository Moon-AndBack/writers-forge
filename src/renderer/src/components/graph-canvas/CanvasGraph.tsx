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
import { forwardRef, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import {
  computeCanvasGraphEdgeCurveOffsets,
  computeCanvasGraphView,
  resolveCanvasGraphNodeShape
} from './canvasGraphModel'
import type { CanvasGraphNodeVisual } from './canvasGraphGeometry'
import { buildCanvasGraphPaint } from './canvasGraphPaint'
import type { CanvasGraphRenderFrame } from './canvasGraphRender'
import { CanvasGraphControls } from './CanvasGraphControls'
import type { CanvasGraphHandle, CanvasGraphProps } from './canvasGraphTypes'
import { useCanvasGraphActions } from './useCanvasGraphActions'
import { useCanvasGraphCamera } from './useCanvasGraphCamera'
import { useCanvasGraphInteraction } from './useCanvasGraphInteraction'
import { useCanvasGraphDrawScheduler, useCanvasGraphRenderer } from './useCanvasGraphRenderer'
import { useCanvasGraphSimulation } from './useCanvasGraphSimulation'
import { useCanvasGraphTheme } from './useCanvasGraphTheme'
import { useCanvasGraphUnlinkedZone } from './useCanvasGraphUnlinkedZone'
import { readGraphNodePositions } from './graphNodePositionCache'
import '../../styles/components/graph-canvas.css'

export type {
  CanvasGraphHandle,
  CanvasGraphProps,
  CanvasGraphViewportInfo
} from './canvasGraphTypes'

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
  const { scheduleDraw, drawRef } = useCanvasGraphDrawScheduler()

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

  const contentBounds = unlinkedZone.contentBounds
  const { fitToContent, resetLayout, handleNodeMove } = useCanvasGraphActions({
    ref,
    camera,
    contentBounds,
    simulation,
    positionCacheKey
  })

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

  useCanvasGraphRenderer({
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
    hoverRef: interaction.hoverRef,
    edgeHoverRef: interaction.edgeHoverRef,
    zone: unlinkedZone.zone
  })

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
