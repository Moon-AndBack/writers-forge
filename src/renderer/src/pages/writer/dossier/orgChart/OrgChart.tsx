import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import CanvasZoomControls from '../../../../components/CanvasZoomControls'
import GraphUnlinkedNode from '../../../../components/GraphUnlinkedNode'
import GraphUnlinkedSection from '../../../../components/GraphUnlinkedSection'
import {
  CANVAS_BASE_NO_PAN_SELECTOR,
  CANVAS_PAN_THRESHOLD,
  useCanvasTransform
} from '../../../../components/useCanvasTransform'
import type { OrgChartNode as OrgChartNodeModel } from '../orgChart'
import { entityChipClass } from '../relationChip'
import OrgChartNode from './OrgChartNode'
import { useOrgChartLines } from './useOrgChartLines'

/** LOD 阈值与共享图画布同口径：<45% 收起卡内元信息，<25% 亦不做整卡色块。 */
const LOD_COMPACT_SCALE = 0.45
const LOD_BLOCK_SCALE = 0.25

/** 组织架构画布的共享变换参数：保持原节点选择器与不触发平移标记。 */
const ORG_CHART_CANVAS_OPTIONS = {
  noPanSelector: '[data-org-no-pan]',
  fitNodeSelector: '[data-org-node-id]',
  padding: 40,
  minScale: 0.1,
  maxScale: 2
} as const

export interface OrgChartProps {
  roots: readonly OrgChartNodeModel[]
  orphans: readonly OrgChartNodeModel[]
  activeId: number | null
  onSelect: (id: number) => void
}

/** 点击候选：pointerdown 命中势力卡片，pointerup 未超过平移阈值才选中。 */
interface OrgChartClickCandidate {
  pointerId: number
  x: number
  y: number
  nodeId: number
}

/**
 * 势力组织架构画布：可拖拽平移、滚轮 / 按钮缩放、适应画布。
 *
 * 画布用单个 `transform`（translate + scale）承载全部节点；SVG 层铺在卡片下方，
 * 折线由 `useOrgChartLines` 按 DOM 实测位置生成。折叠状态保存在本容器，
 * 切换后子节点卸载、连线随之重测。
 */
export default function OrgChart({
  roots,
  orphans,
  activeId,
  onSelect
}: OrgChartProps): ReactElement {
  const { t } = useTranslation('dossier')
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLDivElement | null>(null)
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(() => new Set<number>())
  const clickRef = useRef<OrgChartClickCandidate | null>(null)
  const fittedRef = useRef(false)

  const toggle = useCallback((id: number): void => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const { canvasStyle, panning, handlers, transform, zoomIn, zoomOut, fit, percent } =
    useCanvasTransform(viewportRef, canvasRef, ORG_CHART_CANVAS_OPTIONS)
  const lines = useOrgChartLines(canvasRef, roots, orphans, collapsed)

  // 缩放降噪：类挂在画布根，树卡由本域规则隐藏元信息；<25% 不做整卡类型色块。
  const lodClass =
    transform.scale < LOD_BLOCK_SCALE
      ? 'is-lod-block'
      : transform.scale < LOD_COMPACT_SCALE
        ? 'is-lod-compact'
        : ''
  const rootClasses = ['wf-canvas', 'org-chart', panning ? 'is-panning' : '', lodClass]
    .filter(Boolean)
    .join(' ')

  // 选中势力时只保留直连父子线的品牌焦点，其余连线弱化；无关联线则整体保持常态。
  const hasFocusedLine =
    activeId !== null &&
    lines.some((line) => line.parentId === activeId || line.childId === activeId)

  // 点击判定放在视口层：卡片本身仍是平移把手，pointerdown 记录候选，
  // pointerup 时位移小于共享阈值才选中；折叠按钮等交互元素直接排除。
  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    clickRef.current = null
    if (event.button === 0 && event.target instanceof Element) {
      const target = event.target
      const card = target.closest<HTMLElement>('[data-org-node-id]')
      const nodeId = Number(card?.dataset.orgNodeId)
      const interactive = target.closest(CANVAS_BASE_NO_PAN_SELECTOR) !== null
      if (card?.dataset.orgNodeType === 'faction' && !interactive && Number.isFinite(nodeId)) {
        clickRef.current = {
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          nodeId
        }
      }
    }
    handlers.onPointerDown(event)
  }

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const candidate = clickRef.current
    clickRef.current = null
    handlers.onPointerUp(event)
    if (candidate === null || candidate.pointerId !== event.pointerId) return
    if (
      Math.hypot(event.clientX - candidate.x, event.clientY - candidate.y) < CANVAS_PAN_THRESHOLD
    ) {
      onSelect(candidate.nodeId)
    }
  }

  const handlePointerCancel = (event: ReactPointerEvent<HTMLDivElement>): void => {
    clickRef.current = null
    handlers.onPointerCancel(event)
  }

  // 首次挂载后按内容居中缩放；之后由缩放控件 / 滚轮接管，不因折叠抖动视野。
  useLayoutEffect(() => {
    if (fittedRef.current) return
    const frame = requestAnimationFrame(() => {
      fit()
      fittedRef.current = true
    })
    return () => cancelAnimationFrame(frame)
  }, [fit])

  return (
    <div
      ref={viewportRef}
      className={rootClasses}
      role="group"
      aria-label={t('orgChart.canvasLabel')}
      {...handlers}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
    >
      <div ref={canvasRef} className="org-chart__canvas" style={canvasStyle}>
        <svg className="org-chart__lines" aria-hidden="true" focusable="false">
          {lines.map((line) => {
            const focused =
              hasFocusedLine && (line.parentId === activeId || line.childId === activeId)
            const dimmed = hasFocusedLine && !focused
            return (
              <path
                key={line.key}
                d={line.d}
                className={focused ? 'is-focus' : dimmed ? 'is-dim' : undefined}
                vectorEffect="non-scaling-stroke"
              />
            )
          })}
        </svg>
        <div className="org-chart__forest">
          {roots.map((node) => (
            <OrgChartNode
              key={node.id}
              node={node}
              collapsed={collapsed}
              onToggle={toggle}
              selected={node.entityType === 'faction' && node.id === activeId}
              activeId={activeId}
              onSelect={onSelect}
            />
          ))}
        </div>
        {/* 兼容字段：`buildOrgChart` 改为「无主父即根」后 orphans 恒为空，
            未接入区无内容时自然不渲染。 */}
        {orphans.length > 0 ? (
          <GraphUnlinkedSection
            variant="flow"
            title={t('orgChart.orphans')}
            hint={t('orgChart.orphanHint')}
            count={orphans.length}
            nodes={orphans}
            getNodeKey={(node) => node.id}
            ariaLabel={t('orgChart.orphans')}
            renderNode={(node) => {
              const name = node.name.trim() === '' ? t('unnamed') : node.name
              const canSelect = node.entityType === 'faction'
              return (
                <GraphUnlinkedNode
                  name={name}
                  subtype={node.subType.trim() === '' ? undefined : node.subType}
                  aliases={node.aliases}
                  chipClassName={entityChipClass(node.entityType, node.presetKey)}
                  count={t('orgChart.memberCount', { count: node.members.length })}
                  active={canSelect && node.id === activeId}
                  onSelect={canSelect ? () => onSelect(node.id) : undefined}
                  cardProps={{
                    'data-org-node-id': node.id,
                    'data-org-node-type': node.entityType
                  }}
                />
              )
            }}
          />
        ) : null}
      </div>

      <CanvasZoomControls
        labels={{
          group: t('orgChart.zoomLabel'),
          zoomOut: t('orgChart.zoomOut'),
          zoomIn: t('orgChart.zoomIn'),
          fit: t('orgChart.fit'),
          percent: t('orgChart.zoomPercent', { percent })
        }}
        onZoomOut={zoomOut}
        onZoomIn={zoomIn}
        onFit={fit}
      />
    </div>
  )
}
