/**
 * CanvasGraph 边标签绘制：在节点与连线之后统一落位，返回实际绘制标签的矩形，
 * 供边命中测试避开标签 chip。标签优先避让节点、已放置标签、其他边与箭头，
 * 焦点标签最后绘制；非焦点标签全部候选碰撞时省略。
 *
 * 纯绘制 / 测量，不依赖 React；文字截断缓存与节点名称共用。
 */
import type { CanvasGraphEdge } from './canvasGraphModel'
import { computeCanvasGraphEdgeLabelPlacements } from './canvasGraphEdgeLabels'
import type { CanvasGraphEdgeLabelPlacement, CanvasGraphLabelRect } from './canvasGraphEdgeLabels'
import { canvasGraphArrowTip, canvasGraphLabelHitsArrow } from './canvasGraphEdgeArrow'
import type { CanvasGraphEdgeLayout, CanvasGraphPoint } from './canvasGraphGeometry'
import type { CanvasGraphTheme } from './canvasGraphTheme'
import { toCssColor } from './canvasGraphTheme'
import type { CanvasGraphEdgeLabelHitRect } from './canvasGraphEdgeHitTest'
import type { CanvasGraphCameraTransform } from './useCanvasGraphCamera'

const TEXT_CACHE = new Map<string, string>()

export interface CanvasGraphLabelRenderParams {
  ctx: CanvasRenderingContext2D
  edges: readonly CanvasGraphEdge[]
  layouts: ReadonlyMap<number, CanvasGraphEdgeLayout>
  focusEdgeIds: ReadonlySet<number>
  nodeRects: readonly CanvasGraphLabelRect[]
  width: number
  height: number
  camera: CanvasGraphCameraTransform
  theme: CanvasGraphTheme
}

/** 按最大宽度截断文字并加省略号；结果按字体 / 宽度缓存。 */
export function fitCanvasGraphText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  font: string
): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  const key = `${font}|${maxWidth}|${text}`
  const cached = TEXT_CACHE.get(key)
  if (cached !== undefined) return cached

  const characters = Array.from(text)
  let result = '…'
  while (characters.length > 0) {
    characters.pop()
    const candidate = `${characters.join('')}…`
    if (ctx.measureText(candidate).width <= maxWidth) {
      result = candidate
      break
    }
  }
  TEXT_CACHE.set(key, result)
  if (TEXT_CACHE.size > 4000) TEXT_CACHE.clear()
  return result
}

function drawEdgeLabel(
  ctx: CanvasRenderingContext2D,
  theme: CanvasGraphTheme,
  scale: number,
  placement: CanvasGraphEdgeLabelPlacement
): void {
  const left = placement.point.x - placement.width / 2
  const top = placement.point.y - placement.height / 2

  ctx.save()
  ctx.beginPath()
  ctx.roundRect(left, top, placement.width, placement.height, placement.height / 2)
  ctx.fillStyle = toCssColor(theme.colors.pane)
  ctx.fill()
  ctx.lineWidth = 1 / Math.max(scale, 0.0001)
  ctx.strokeStyle = toCssColor(theme.colors.line)
  ctx.stroke()
  ctx.fillStyle = placement.focused
    ? toCssColor(theme.colors.text)
    : toCssColor(theme.colors.textDim)
  ctx.font = `600 ${theme.microFontSize}px ${theme.fontFamily}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(placement.text, placement.point.x, placement.point.y)
  ctx.restore()
}

/** 绘制全部边标签并返回实际绘制的标签矩形。 */
export function drawCanvasGraphEdgeLabels(
  params: CanvasGraphLabelRenderParams
): CanvasGraphEdgeLabelHitRect[] {
  const { ctx, edges, layouts, focusEdgeIds, nodeRects, width, height, camera, theme } = params
  const font = `600 ${theme.microFontSize}px ${theme.fontFamily}`
  ctx.font = font
  const worldScale = Math.max(camera.scale, 0.0001)
  const placements = computeCanvasGraphEdgeLabelPlacements({
    edges,
    layouts,
    focusEdgeIds,
    nodeRects,
    scale: camera.scale,
    microFontSize: theme.microFontSize,
    viewport: {
      minX: -camera.x / worldScale,
      minY: -camera.y / worldScale,
      maxX: (width - camera.x) / worldScale,
      maxY: (height - camera.y) / worldScale
    },
    resolveLabel: (edge) => {
      if (edge.label === undefined || edge.label === '') return null
      const text = fitCanvasGraphText(ctx, edge.label, 160, font)
      return { text, width: ctx.measureText(text).width }
    }
  })
  const arrowTips = new Map<number, CanvasGraphPoint>()
  for (const edge of edges) {
    if (edge.directed !== true) continue
    const layout = layouts.get(edge.id)
    if (layout !== undefined) arrowTips.set(edge.id, canvasGraphArrowTip(layout, camera.scale))
  }

  const labelRects: CanvasGraphEdgeLabelHitRect[] = []
  // 标签统一压在全部连线与节点之上；焦点标签最后绘制，避免被普通标签盖住。
  for (const focusedPass of [false, true]) {
    for (const placement of placements) {
      if (placement.focused !== focusedPass) continue
      const tip = arrowTips.get(placement.edgeId)
      if (tip !== undefined && canvasGraphLabelHitsArrow(placement, tip, camera.scale)) continue
      drawEdgeLabel(ctx, theme, camera.scale, placement)
      labelRects.push({
        edgeId: placement.edgeId,
        left: placement.point.x - placement.width / 2,
        top: placement.point.y - placement.height / 2,
        right: placement.point.x + placement.width / 2,
        bottom: placement.point.y + placement.height / 2
      })
    }
  }
  return labelRects
}
