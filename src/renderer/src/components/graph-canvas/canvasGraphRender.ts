/**
 * CanvasGraph 2D 渲染：DPR / 相机变换 / 点阵背景 / 边与箭头 / 四类节点形状 /
 * 发光 / 标签 / 悬停聚焦 / 折叠徽标 / LOD。
 *
 * 所有颜色从 `CanvasGraphTheme` + `CanvasGraphPaint` 取用，不写颜色字面量；
 * 线宽、箭头、徽标按相机 scale 做屏幕等宽换算；低于 LOD 阈值时省略文字 / 徽标，
 * 更低时退化为类型色块。材质态的透明底由主题的 `canvasBackground = null` 控制，
 * 点阵与节点仍正常绘制。
 */
import type { CanvasGraphEdge, CanvasGraphNode, CanvasGraphViewState } from './canvasGraphModel'
import {
  CANVAS_GRAPH_BADGE_RADIUS,
  canvasGraphBadgeCenter,
  canvasGraphNodePath,
  clampCanvasGraphCurveOffset,
  computeCanvasGraphEdgeFanOffsets,
  computeCanvasGraphEdgeLayout
} from './canvasGraphGeometry'
import type {
  CanvasGraphEdgeLayout,
  CanvasGraphNodeBox,
  CanvasGraphNodeVisual,
  CanvasGraphPoint
} from './canvasGraphGeometry'
import type { CanvasGraphLabelRect } from './canvasGraphEdgeLabels'
import { canvasGraphArrowTip, drawCanvasGraphEdgeArrow } from './canvasGraphEdgeArrow'
import type { CanvasGraphTheme } from './canvasGraphTheme'
import { toCssColor } from './canvasGraphTheme'
import { drawCanvasGraphEdgeLabels, fitCanvasGraphText } from './canvasGraphRenderLabels'
import type { CanvasGraphEdgeLabelHitRect } from './canvasGraphEdgeHitTest'
import type { CanvasGraphPaint } from './canvasGraphPaint'
import type { CanvasGraphUnlinkedZone } from './canvasGraphUnlinkedLayout'
import { drawCanvasGraphUnlinkedZone } from './canvasGraphUnlinkedRender'
import type { CanvasGraphCameraTransform } from './useCanvasGraphCamera'

export interface CanvasGraphRenderState {
  width: number
  height: number
  dpr: number
  camera: CanvasGraphCameraTransform
  view: CanvasGraphViewState
  positions: ReadonlyMap<number, CanvasGraphPoint>
  visuals: ReadonlyMap<number, CanvasGraphNodeVisual>
  curveOffsets: ReadonlyMap<number, number>
  theme: CanvasGraphTheme
  paint: CanvasGraphPaint
  selectedId: number | null
  hoverId: number | null
  /** 鼠标悬停的边；存在时只保留该边与其两端节点为强焦点。 */
  hoveredEdgeId: number | null
  activeId: number | null
  showEdgeLabels: boolean
  /** 未提供 onToggleCollapse 时不绘制「+N」徽标，避免展示不可用操作。 */
  collapseEnabled: boolean
  /** 未连线托盘几何；null 时不绘制托盘。 */
  zone: CanvasGraphUnlinkedZone | null
}

/** 一帧实际绘制所用的边布局与标签矩形，供边命中测试复用（与画面严格一致）。 */
export interface CanvasGraphRenderFrame {
  edgeLayouts: ReadonlyMap<number, CanvasGraphEdgeLayout>
  labelRects: readonly CanvasGraphEdgeLabelHitRect[]
}

interface FocusState {
  active: boolean
  focusId: number | null
  nodeIds: ReadonlySet<number>
  edgeIds: ReadonlySet<number>
  /** 边悬停时两端节点；非空时节点绘制品牌描边与光晕。 */
  edgeHoverId: number | null
}

/** 选中节点同形状光晕：屏幕等宽描边（px），颜色由 `selectedGlow` 提供。 */
const SELECTED_GLOW_WIDTH = 7

function buildFocusState(state: CanvasGraphRenderState): FocusState {
  // 节点悬停优先；只有没有节点悬停时才让边悬停接管焦点集。
  if (state.hoverId === null && state.hoveredEdgeId !== null) {
    const hoveredEdge = state.view.edges.find((edge) => edge.id === state.hoveredEdgeId)
    if (hoveredEdge !== undefined) {
      return {
        active: true,
        focusId: null,
        nodeIds: new Set([hoveredEdge.from, hoveredEdge.to]),
        edgeIds: new Set([hoveredEdge.id]),
        edgeHoverId: hoveredEdge.id
      }
    }
  }

  const candidate = state.hoverId ?? state.activeId ?? state.selectedId
  if (candidate === null || !state.view.visibleIds.has(candidate)) {
    return {
      active: false,
      focusId: null,
      nodeIds: new Set(),
      edgeIds: new Set(),
      edgeHoverId: null
    }
  }
  const nodeIds = new Set<number>([candidate])
  const edgeIds = new Set<number>()
  // 未连线节点没有边可聚焦：只高亮自身，不淡化主图。
  if (state.view.unlinkedIds.has(candidate)) {
    return { active: false, focusId: candidate, nodeIds, edgeIds, edgeHoverId: null }
  }
  for (const edge of state.view.edges) {
    if (edge.from !== candidate && edge.to !== candidate) continue
    edgeIds.add(edge.id)
    nodeIds.add(edge.from)
    nodeIds.add(edge.to)
  }
  return { active: true, focusId: candidate, nodeIds, edgeIds, edgeHoverId: null }
}

function drawDotGrid(ctx: CanvasRenderingContext2D, state: CanvasGraphRenderState): void {
  const scale = state.camera.scale
  let gap = state.theme.dotGap * scale
  while (gap < 18) gap *= 2
  if (gap < 10 || state.width === 0 || state.height === 0) return

  const offsetX = ((state.camera.x % gap) + gap) % gap
  const offsetY = ((state.camera.y % gap) + gap) % gap
  ctx.fillStyle = toCssColor(state.theme.colors.dot)
  ctx.beginPath()
  for (let x = offsetX; x <= state.width; x += gap) {
    for (let y = offsetY; y <= state.height; y += gap) {
      ctx.moveTo(x + 0.9, y)
      ctx.arc(x, y, 0.9, 0, Math.PI * 2)
    }
  }
  ctx.fill()
}

function computeEdgeLayout(
  state: CanvasGraphRenderState,
  edge: CanvasGraphEdge,
  curveOffsets: ReadonlyMap<number, number>
): CanvasGraphEdgeLayout | null {
  const fromPosition = state.positions.get(edge.from)
  const toPosition = state.positions.get(edge.to)
  const fromVisual = state.visuals.get(edge.from)
  const toVisual = state.visuals.get(edge.to)
  if (
    fromPosition === undefined ||
    toPosition === undefined ||
    fromVisual === undefined ||
    toVisual === undefined
  ) {
    return null
  }

  const fromBox: CanvasGraphNodeBox = {
    x: fromPosition.x,
    y: fromPosition.y,
    width: fromVisual.width,
    height: fromVisual.height
  }
  const toBox: CanvasGraphNodeBox = {
    x: toPosition.x,
    y: toPosition.y,
    width: toVisual.width,
    height: toVisual.height
  }
  return computeCanvasGraphEdgeLayout(
    fromVisual.shape,
    fromBox,
    toVisual.shape,
    toBox,
    curveOffsets.get(edge.id) ?? 0
  )
}

function drawEdgeLine(
  ctx: CanvasRenderingContext2D,
  state: CanvasGraphRenderState,
  edge: CanvasGraphEdge,
  layout: CanvasGraphEdgeLayout,
  focused: boolean,
  dimmed: boolean
): void {
  const scale = state.camera.scale
  const hovered = state.hoverId === null && state.hoveredEdgeId === edge.id
  const color = focused
    ? state.paint.focusEdge
    : (state.paint.edges.get(edge.id) ?? state.paint.normalEdge)
  const screenWidth = hovered ? 2.5 : focused ? 2 : state.theme.edgeWidth
  const end = edge.directed === true ? canvasGraphArrowTip(layout, scale) : layout.end

  ctx.save()
  ctx.globalAlpha = dimmed ? state.paint.dimOpacity : 1
  ctx.strokeStyle = color
  ctx.lineWidth = screenWidth / Math.max(scale, 0.0001)
  ctx.lineCap = 'round'
  const group = edge.group === undefined ? undefined : state.view.groupByKey.get(edge.group)
  const dash = edge.dash ?? group?.dash ?? 'solid'
  if (dash === 'dashed') ctx.setLineDash([6 / scale, 4 / scale])
  else if (dash === 'dotted') ctx.setLineDash([1.5 / scale, 3.5 / scale])
  ctx.beginPath()
  ctx.moveTo(layout.start.x, layout.start.y)
  ctx.quadraticCurveTo(layout.control.x, layout.control.y, end.x, end.y)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.restore()
}

function collectLabelNodeRects(state: CanvasGraphRenderState): CanvasGraphLabelRect[] {
  const rects: CanvasGraphLabelRect[] = []
  for (const node of state.view.nodes) {
    const position = state.positions.get(node.id)
    const visual = state.visuals.get(node.id)
    if (position === undefined || visual === undefined) continue
    rects.push({
      left: position.x - visual.width / 2,
      top: position.y - visual.height / 2,
      right: position.x + visual.width / 2,
      bottom: position.y + visual.height / 2
    })
  }
  return rects
}

/** 名称最大宽度：多边形容器收窄到内切可读区，圆角矩形留 14px 内衬。 */
function labelMaxWidth(visual: CanvasGraphNodeVisual): number {
  switch (visual.shape) {
    case 'circle':
      return visual.width - 16
    case 'diamond':
      return visual.width * 0.6
    case 'hexagon':
      return visual.width - 44
    case 'itemHexagon':
      // 96×40 的上下平边宽 56，按此收窄避免文字压到左 / 右尖端。
      return visual.width - 40
    default:
      return visual.width - 28
  }
}

function drawNode(
  ctx: CanvasRenderingContext2D,
  state: CanvasGraphRenderState,
  node: CanvasGraphNode,
  focused: boolean,
  dimmed: boolean,
  edgeHighlighted: boolean,
  selected: boolean
): void {
  const position = state.positions.get(node.id)
  const visual = state.visuals.get(node.id)
  const paint = state.paint.nodes.get(node.id)
  if (position === undefined || visual === undefined || paint === undefined) return

  const scale = state.camera.scale
  const path = canvasGraphNodePath(visual.shape, visual.width, visual.height)
  const lodDot = scale < state.theme.lodDotScale
  const showText = scale >= state.theme.lodNameScale
  const box: CanvasGraphNodeBox = {
    x: position.x,
    y: position.y,
    width: visual.width,
    height: visual.height
  }

  ctx.save()
  ctx.globalAlpha = dimmed ? state.paint.dimOpacity : 1
  ctx.translate(position.x, position.y)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  // 选中光晕沿同一路径：先画宽描边，再由不透明填充盖住内半圈，只留同形状外沿。
  if (selected) {
    ctx.strokeStyle = state.paint.selectedGlow
    ctx.lineWidth = SELECTED_GLOW_WIDTH / Math.max(scale, 0.0001)
    ctx.stroke(path)
  }

  const highlight = edgeHighlighted && !selected
  ctx.fillStyle = selected ? state.paint.selectedFill : lodDot ? paint.solid : paint.fill
  ctx.strokeStyle = selected || highlight ? state.paint.selectedStroke : paint.stroke
  const screenStroke = selected ? 2 : highlight ? 2.5 : 1.5
  ctx.lineWidth = screenStroke / Math.max(scale, 0.0001)

  if (!dimmed && !selected) {
    ctx.shadowColor = highlight ? state.paint.selectedGlow : focused ? paint.glow : paint.glowSoft
    ctx.shadowBlur = highlight ? 18 : focused ? 22 : 8 + state.theme.glowStrength * 10
  }
  ctx.fill(path)
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.stroke(path)

  if (showText) {
    const font = `600 ${state.theme.bodyFontSize}px ${state.theme.fontFamily}`
    ctx.font = font
    const label = fitCanvasGraphText(ctx, node.name, Math.max(20, labelMaxWidth(visual)), font)
    if (label) {
      ctx.fillStyle = selected ? state.paint.selectedText : state.paint.nodeText
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, 0, 0)
    }
  }

  const childCount = state.view.childCounts.get(node.id) ?? 0
  if (
    showText &&
    state.collapseEnabled &&
    !state.view.unlinkedIds.has(node.id) &&
    state.view.collapsibleIds.has(node.id) &&
    childCount > 0
  ) {
    const badge = canvasGraphBadgeCenter(visual.shape, box)
    const localX = badge.x - position.x
    const localY = badge.y - position.y
    ctx.beginPath()
    ctx.arc(localX, localY, CANVAS_GRAPH_BADGE_RADIUS, 0, Math.PI * 2)
    ctx.fillStyle = selected ? state.paint.selectedStroke : paint.badgeFill
    ctx.fill()
    ctx.lineWidth = 2 / Math.max(scale, 0.0001)
    ctx.strokeStyle = toCssColor(state.theme.colors.pane)
    ctx.stroke()
    ctx.font = `600 ${state.theme.microFontSize}px ${state.theme.fontFamily}`
    ctx.fillStyle = selected ? state.paint.selectedBadgeText : paint.badgeText
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(childCount > 99 ? '99+' : `+${childCount}`, localX, localY)
  }

  // 键盘 active 未选中：品牌色虚线沿同一路径，不再额外画矩形焦点环。
  if (!selected && !highlight && state.activeId === node.id && !dimmed) {
    ctx.setLineDash([4 / scale, 4 / scale])
    ctx.lineWidth = 1.5 / Math.max(scale, 0.0001)
    ctx.strokeStyle = state.paint.selectedStroke
    ctx.stroke(path)
    ctx.setLineDash([])
  }

  ctx.restore()
}

/** 绘制一帧。调用方负责设置 canvas 像素尺寸与 CSS 尺寸；本函数按 DPR 缩放。 */
export function renderCanvasGraph(
  ctx: CanvasRenderingContext2D,
  state: CanvasGraphRenderState
): CanvasGraphRenderFrame {
  const { width, height, dpr, camera, theme } = state
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)

  if (theme.canvasBackground !== null) {
    ctx.fillStyle = theme.canvasBackground
    ctx.fillRect(0, 0, width, height)
  }
  drawDotGrid(ctx, state)

  const focus = buildFocusState(state)
  const weakEdges: CanvasGraphEdge[] = []
  const strongEdges: CanvasGraphEdge[] = []
  for (const edge of state.view.edges) {
    if (focus.active && !focus.edgeIds.has(edge.id)) weakEdges.push(edge)
    else strongEdges.push(edge)
  }
  weakEdges.sort((left, right) => left.id - right.id)
  strongEdges.sort((left, right) => {
    const leftFocus = focus.edgeIds.has(left.id) ? 1 : 0
    const rightFocus = focus.edgeIds.has(right.id) ? 1 : 0
    return leftFocus - rightFocus || left.id - right.id
  })

  const curveOffsets = new Map(state.curveOffsets)
  for (const [edgeId, offset] of computeCanvasGraphEdgeFanOffsets(
    state.view.edges,
    state.positions,
    camera.scale
  )) {
    const baseOffset = curveOffsets.get(edgeId) ?? 0
    curveOffsets.set(edgeId, clampCanvasGraphCurveOffset(baseOffset + offset))
  }
  const edgeLayouts = new Map<number, CanvasGraphEdgeLayout>()
  for (const edge of state.view.edges) {
    const layout = computeEdgeLayout(state, edge, curveOffsets)
    if (layout !== null) edgeLayouts.set(edge.id, layout)
  }

  ctx.save()
  ctx.translate(camera.x, camera.y)
  ctx.scale(camera.scale, camera.scale)
  // 托盘背景 / 标题在全部连线之前：节点最后绘制，保持实色压在薄雾之上。
  if (state.zone !== null) drawCanvasGraphUnlinkedZone(ctx, state.zone, theme, camera.scale)
  for (const edge of weakEdges) {
    const layout = edgeLayouts.get(edge.id)
    if (layout !== undefined) drawEdgeLine(ctx, state, edge, layout, false, true)
  }
  for (const edge of strongEdges) {
    const layout = edgeLayouts.get(edge.id)
    if (layout !== undefined) {
      drawEdgeLine(ctx, state, edge, layout, focus.edgeIds.has(edge.id), false)
    }
  }
  // 箭头独立成层：全部连线之后、节点之前，后画的边不会覆盖箭头。
  for (const edge of weakEdges) {
    const layout = edgeLayouts.get(edge.id)
    if (layout !== undefined) {
      drawCanvasGraphEdgeArrow(ctx, edge, layout, state.paint, camera.scale, false, true)
    }
  }
  for (const edge of strongEdges) {
    const layout = edgeLayouts.get(edge.id)
    if (layout !== undefined) {
      drawCanvasGraphEdgeArrow(
        ctx,
        edge,
        layout,
        state.paint,
        camera.scale,
        focus.edgeIds.has(edge.id),
        false
      )
    }
  }
  for (const node of state.view.nodes) {
    if (node.id === state.selectedId) continue
    drawNode(
      ctx,
      state,
      node,
      focus.focusId === node.id,
      focus.active && !focus.nodeIds.has(node.id),
      focus.edgeHoverId !== null && focus.nodeIds.has(node.id),
      false
    )
  }
  if (state.selectedId !== null) {
    const selectedNode = state.view.nodeById.get(state.selectedId)
    if (selectedNode !== undefined && state.view.visibleIds.has(selectedNode.id)) {
      // 未连线选中节点参与主图焦点淡化；主图选中节点仍保持常亮（既有口径）。
      const selectedDimmed =
        focus.active &&
        state.view.unlinkedIds.has(selectedNode.id) &&
        !focus.nodeIds.has(selectedNode.id)
      drawNode(
        ctx,
        state,
        selectedNode,
        focus.focusId === selectedNode.id,
        selectedDimmed,
        false,
        true
      )
    }
  }

  const labelRects = state.showEdgeLabels
    ? drawCanvasGraphEdgeLabels({
        ctx,
        edges: strongEdges,
        layouts: edgeLayouts,
        focusEdgeIds: focus.edgeIds,
        nodeRects: collectLabelNodeRects(state),
        width,
        height,
        camera,
        theme
      })
    : []
  ctx.restore()
  return { edgeLayouts, labelRects }
}
