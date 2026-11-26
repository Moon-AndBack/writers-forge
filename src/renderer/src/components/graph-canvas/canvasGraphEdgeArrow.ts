/**
 * CanvasGraph 有向边箭头：屏幕等宽尺寸、尖端间隙与绘制。
 *
 * 箭头以屏幕像素为单位（除以相机 scale）：低缩放不缩小到看不清，高缩放不过度夸张。
 * 颜色由 `CanvasGraphPaint` 提供（与线同源的不透明高对比色），绘制层不引入语义色。
 */
import type { CanvasGraphEdge } from './canvasGraphModel'
import { drawCanvasGraphArrow } from './canvasGraphGeometry'
import type { CanvasGraphEdgeLayout, CanvasGraphPoint } from './canvasGraphGeometry'
import type { CanvasGraphEdgeLabelPlacement } from './canvasGraphEdgeLabels'
import type { CanvasGraphPaint } from './canvasGraphPaint'

/** 箭头长度 / 半宽 / 尖端与目标节点边界的间隙（屏幕 px）。 */
const ARROW_LENGTH_SCREEN = 11
const ARROW_HALF_WIDTH_SCREEN = 5
const ARROW_TIP_GAP_SCREEN = 3

/** 标签避让箭头时使用的等效半径（覆盖箭头三角形 + 2px 余量，屏幕 px）。 */
const ARROW_LABEL_CLEARANCE_SCREEN = 15

/** 有向边箭头尖端（世界坐标）：从节点边界沿箭头方向回退屏幕间隙。 */
export function canvasGraphArrowTip(
  layout: CanvasGraphEdgeLayout,
  scale: number
): CanvasGraphPoint {
  const gap = ARROW_TIP_GAP_SCREEN / Math.max(scale, 0.0001)
  return {
    x: layout.end.x - Math.cos(layout.arrowAngle) * gap,
    y: layout.end.y - Math.sin(layout.arrowAngle) * gap
  }
}

/** 绘制单条有向边箭头；无向边直接跳过。 */
export function drawCanvasGraphEdgeArrow(
  ctx: CanvasRenderingContext2D,
  edge: CanvasGraphEdge,
  layout: CanvasGraphEdgeLayout,
  paint: CanvasGraphPaint,
  scale: number,
  focused: boolean,
  dimmed: boolean
): void {
  if (edge.directed !== true) return
  const safeScale = Math.max(scale, 0.0001)
  const color = focused
    ? paint.focusEdgeArrow
    : (paint.edgeArrows.get(edge.id) ?? paint.normalEdgeArrow)

  ctx.save()
  ctx.globalAlpha = dimmed ? paint.dimOpacity : 1
  ctx.fillStyle = color
  drawCanvasGraphArrow(
    ctx,
    canvasGraphArrowTip(layout, safeScale),
    layout.arrowAngle,
    ARROW_LENGTH_SCREEN / safeScale,
    ARROW_HALF_WIDTH_SCREEN / safeScale
  )
  ctx.restore()
}

/** 标签矩形是否压住箭头区域；压住时应省略该标签，保证箭头始终可辨。 */
export function canvasGraphLabelHitsArrow(
  placement: CanvasGraphEdgeLabelPlacement,
  tip: CanvasGraphPoint,
  scale: number
): boolean {
  const radius = ARROW_LABEL_CLEARANCE_SCREEN / Math.max(scale, 0.0001)
  const halfWidth = placement.width / 2
  const halfHeight = placement.height / 2
  const dx = Math.max(
    placement.point.x - halfWidth - tip.x,
    0,
    tip.x - placement.point.x - halfWidth
  )
  const dy = Math.max(
    placement.point.y - halfHeight - tip.y,
    0,
    tip.y - placement.point.y - halfHeight
  )
  return dx * dx + dy * dy < radius * radius
}
