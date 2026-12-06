import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import CanvasZoomControls from '../../../../components/CanvasZoomControls'
import GraphUnlinkedNode from '../../../../components/GraphUnlinkedNode'
import GraphUnlinkedSection from '../../../../components/GraphUnlinkedSection'
import { useCanvasNodeDrag } from '../../../../components/useCanvasNodeDrag'
import type { CanvasNodeDragPoint } from '../../../../components/useCanvasNodeDrag'
import { useCanvasTransform } from '../../../../components/useCanvasTransform'
import type { CharacterGraphEdge as CharacterGraphEdgeModel } from '../characterGraph'
import type { CharacterGraphLayout } from '../characterGraphLayout'
import CharacterGraphEdge from './CharacterGraphEdge'
import CharacterGraphNode from './CharacterGraphNode'

/** 低缩放分级：<45% 隐藏别名 / 摘要 / 计数，<25% 退化为类型色块（共享 LOD 类）。 */
const LOD_COMPACT_SCALE = 0.45
const LOD_BLOCK_SCALE = 0.25
/** 焦点边标签最低缩放；非焦点边另需边数不超过 12。 */
const FOCUS_LABEL_MIN_SCALE = 0.6
const BULK_LABEL_MIN_SCALE = 0.7
/** 非焦点标签的边数上限，避免密集图标签糊成一片。 */
const LABEL_ALL_EDGE_LIMIT = 12

const CANVAS_OPTIONS = {
  noPanSelector: '[data-canvas-no-pan]',
  fitNodeSelector: '[data-canvas-node-id]',
  padding: 40,
  minScale: 0.1
} as const

export interface CharacterGraphCanvasProps {
  layout: CharacterGraphLayout
  edges: readonly CharacterGraphEdgeModel[]
  activeId: number | null
  /** 角色 id → 子类展示名（核心人物 / 主要人物等）；缺省或空串不显示胶囊。 */
  subtypeById: ReadonlyMap<number, string>
  onSelect: (id: number) => void
}

/**
 * 人物关系图画布：共用 `.wf-canvas` 骨架 + `useCanvasTransform` 平移 / 缩放,
 * 节点用绝对坐标铺在 SVG 边层之上。
 *
 * 坐标约定：布局输出卡片中心点，画布与 SVG 同用布局宽高（不额外加 padding，
 * 布局本身已含 48px 内容留白）。拖拽覆盖只存本组件 `Map<id, {x,y}>`；
 * 视图层「重新布局」通过 `key` 重挂载本组件，覆盖自然清空并由首次 fit 重新取景。
 */
export default function CharacterGraphCanvas({
  layout,
  edges,
  activeId,
  subtypeById,
  onSelect
}: CharacterGraphCanvasProps): ReactElement {
  const { t } = useTranslation('dossier')
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLDivElement | null>(null)
  const [overrides, setOverrides] = useState<ReadonlyMap<number, CanvasNodeDragPoint>>(
    () => new Map()
  )
  const [hoveredId, setHoveredId] = useState<number | null>(null)

  const { transform, canvasStyle, panning, handlers, zoomIn, zoomOut, fit, percent } =
    useCanvasTransform(viewportRef, canvasRef, CANVAS_OPTIONS)

  /** 拖动落点写回本地覆盖（rAF 合并由 `useCanvasNodeDrag` 负责）。 */
  const commitNodeMove = useCallback((id: number, point: CanvasNodeDragPoint): void => {
    setOverrides((prev) => {
      const next = new Map(prev)
      next.set(id, point)
      return next
    })
  }, [])

  const { draggingId, begin, move, finish } = useCanvasNodeDrag({
    layoutWidth: layout.width,
    layoutHeight: layout.height,
    scale: transform.scale,
    onMove: commitNodeMove,
    onSelect
  })

  const positionedNodes = useMemo(
    () =>
      [...layout.nodes, ...layout.unlinkedNodes].map((node) => {
        const override = overrides.get(node.id)
        return override === undefined ? node : { ...node, x: override.x, y: override.y }
      }),
    [layout.nodes, layout.unlinkedNodes, overrides]
  )

  const positionedLinkedNodes = useMemo(
    () => positionedNodes.filter((node) => node.componentId !== -1),
    [positionedNodes]
  )

  const positionedUnlinkedNodes = useMemo(
    () => positionedNodes.filter((node) => node.componentId === -1),
    [positionedNodes]
  )

  const positionedById = useMemo(
    () => new Map(positionedNodes.map((node) => [node.id, node])),
    [positionedNodes]
  )

  /** 主图节点（至少一条边）：只有它们参与悬停 / 选中聚焦，孤立节点不弱化全图边。 */
  const linkedNodeIds = useMemo(() => new Set(layout.nodes.map((node) => node.id)), [layout.nodes])

  const focusNodeId =
    hoveredId !== null && linkedNodeIds.has(hoveredId)
      ? hoveredId
      : activeId !== null && linkedNodeIds.has(activeId)
        ? activeId
        : null

  // 布局宽高变化（窗口 / 分栏宽度实测更新）后重新适应画布。
  // 记账在 rAF 回调内：StrictMode 的 effect 双跑「setup → cleanup → setup」时，
  // 第一次的帧被取消且尚未记账，第二次仍会正常 fit。
  const fittedKeyRef = useRef('')
  const nodeCount = layout.nodes.length + layout.unlinkedNodes.length
  useEffect(() => {
    if (nodeCount === 0) return
    const key = `${layout.width}x${layout.height}`
    if (fittedKeyRef.current === key) return
    const frame = requestAnimationFrame(() => {
      fittedKeyRef.current = key
      fit()
    })
    return () => cancelAnimationFrame(frame)
  }, [fit, layout.height, layout.width, nodeCount])

  const lodClass =
    transform.scale < LOD_BLOCK_SCALE
      ? 'is-lod-block'
      : transform.scale < LOD_COMPACT_SCALE
        ? 'is-lod-compact'
        : ''
  const focusLabelsVisible = transform.scale >= FOCUS_LABEL_MIN_SCALE
  const bulkLabelsVisible =
    transform.scale >= BULK_LABEL_MIN_SCALE && edges.length <= LABEL_ALL_EDGE_LIMIT

  return (
    <div
      ref={viewportRef}
      className={`wf-canvas wf-character-graph${panning ? ' is-panning' : ''}`}
      role="group"
      aria-label={t('characterGraph.canvasLabel')}
      {...handlers}
    >
      <div
        ref={canvasRef}
        className="wf-character-graph__canvas"
        style={{ ...canvasStyle, width: layout.width, height: layout.height }}
      >
        <svg
          className="wf-character-graph__edges"
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          aria-hidden="true"
          focusable="false"
        >
          {edges.map((edge) => {
            const from = positionedById.get(edge.from)
            const to = positionedById.get(edge.to)
            if (!from || !to) return null
            const focus =
              focusNodeId !== null && (edge.from === focusNodeId || edge.to === focusNodeId)
            return (
              <CharacterGraphEdge
                key={`${edge.from}-${edge.to}-${edge.code}`}
                edge={edge}
                from={from}
                to={to}
                focus={focus}
                dimmed={focusNodeId !== null && !focus}
                showLabel={focus ? focusLabelsVisible : bulkLabelsVisible}
              />
            )
          })}
        </svg>
        {positionedLinkedNodes.map((node) => (
          <CharacterGraphNode
            key={node.id}
            node={node}
            subtype={subtypeById.get(node.id) ?? ''}
            lodClass={lodClass}
            active={node.id === activeId}
            dragging={node.id === draggingId}
            onSelect={onSelect}
            onPointerDown={(event) => begin(event, node)}
            onPointerMove={move}
            onPointerUp={(event) => finish(event, true)}
            onPointerCancel={(event) => finish(event, false)}
            onPointerEnter={() => setHoveredId(node.id)}
            onPointerLeave={() => setHoveredId((current) => (current === node.id ? null : current))}
          />
        ))}
        {layout.unlinkedArea !== null && positionedUnlinkedNodes.length > 0 ? (
          <GraphUnlinkedSection
            variant="overlay"
            title={t('characterGraph.unlinkedTitle')}
            hint={t('characterGraph.unlinkedHint')}
            count={positionedUnlinkedNodes.length}
            area={layout.unlinkedArea}
            nodes={positionedUnlinkedNodes}
            getNodeKey={(node) => node.id}
            ariaLabel={t('characterGraph.unlinkedTitle')}
            renderNode={(node) => (
              <GraphUnlinkedNode
                name={node.name.trim() === '' ? t('unnamed') : node.name}
                typeLabel={subtypeById.get(node.id)}
                aliases={node.aliases}
                summary={node.summary}
                chipClassName="chip-m-character"
                count={t('characterGraph.relationCount', { count: node.relationCount })}
                active={node.id === activeId}
                dragging={node.id === draggingId}
                onSelect={() => onSelect(node.id)}
                cardProps={{
                  style: {
                    left: node.x - node.width / 2,
                    top: node.y - node.height / 2
                  },
                  'data-canvas-no-pan': '',
                  'data-canvas-node-id': node.id,
                  onPointerDown: (event) => begin(event, node),
                  onPointerMove: move,
                  onPointerUp: (event) => finish(event, true),
                  onPointerCancel: (event) => finish(event, false),
                  onPointerEnter: () => setHoveredId(node.id),
                  onPointerLeave: () =>
                    setHoveredId((current) => (current === node.id ? null : current))
                }}
              />
            )}
          />
        ) : null}
      </div>

      <CanvasZoomControls
        labels={{
          group: t('characterGraph.zoomLabel'),
          zoomOut: t('characterGraph.zoomOut'),
          zoomIn: t('characterGraph.zoomIn'),
          fit: t('characterGraph.fit'),
          percent: t('characterGraph.zoomPercent', { percent })
        }}
        onZoomOut={zoomOut}
        onZoomIn={zoomIn}
        onFit={fit}
      />
    </div>
  )
}
