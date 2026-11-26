/**
 * CanvasGraph 未连线托盘绘制：背景薄雾 / 圆角环 / 标题 / 说明 / 计数 / 类型组标题。
 *
 * 调用方已应用相机变换，所有坐标直接使用世界坐标；背景始终绘制，标题文字在
 * 低于名称 LOD 时省略，节点仍由主渲染的 `drawNode` 绘制，因此缩放时保持实色。
 * 标题与计数占标题带首行（计数右对齐），说明独占第二行；内容宽由布局层按实测
 * 文字扩宽，正常数据不截断。
 */
import type { CanvasGraphTheme } from './canvasGraphTheme'
import type { CanvasGraphUnlinkedZone } from './canvasGraphUnlinkedLayout'
import { CANVAS_GRAPH_UNLINKED_TITLE_GAP } from './canvasGraphUnlinkedLayout'
import { fitCanvasGraphText } from './canvasGraphRenderLabels'
import { canvasGraphMicroFont, canvasGraphTitleFont } from './canvasGraphTextMeasure'

const TITLE_LINE_LEAD = 6
const HINT_LINE_LEAD = 4

function drawTitleBand(
  ctx: CanvasRenderingContext2D,
  zone: CanvasGraphUnlinkedZone,
  theme: CanvasGraphTheme
): void {
  const rect = zone.title.rect
  const titleFont = canvasGraphTitleFont(theme)
  const microFont = canvasGraphMicroFont(theme)
  const countText = String(zone.title.count)
  const hint = zone.title.hint
  const hasHint = hint !== null && hint !== ''
  const titleLineHeight = theme.bodyFontSize + TITLE_LINE_LEAD
  const hintLineHeight = theme.microFontSize + HINT_LINE_LEAD

  let titleCenterY = rect.y + rect.height / 2
  let hintCenterY = titleCenterY
  if (hasHint) {
    const blockTop = rect.y + (rect.height - titleLineHeight - hintLineHeight) / 2
    titleCenterY = blockTop + titleLineHeight / 2
    hintCenterY = blockTop + titleLineHeight + hintLineHeight / 2
  }

  ctx.textBaseline = 'middle'
  ctx.textAlign = 'right'
  ctx.font = microFont
  ctx.fillStyle = theme.unlinked.count
  const countWidth = ctx.measureText(countText).width
  ctx.fillText(countText, rect.x + rect.width, titleCenterY)

  ctx.textAlign = 'left'
  ctx.font = titleFont
  ctx.fillStyle = theme.unlinked.title
  const titleMaxWidth = Math.max(0, rect.width - countWidth - CANVAS_GRAPH_UNLINKED_TITLE_GAP)
  ctx.fillText(
    fitCanvasGraphText(ctx, zone.title.text, titleMaxWidth, titleFont),
    rect.x,
    titleCenterY
  )

  if (hint !== null && hint !== '') {
    ctx.font = microFont
    ctx.fillStyle = theme.unlinked.hint
    ctx.fillText(fitCanvasGraphText(ctx, hint, rect.width, microFont), rect.x, hintCenterY)
  }
}

function drawGroupTitles(
  ctx: CanvasRenderingContext2D,
  zone: CanvasGraphUnlinkedZone,
  theme: CanvasGraphTheme
): void {
  const font = canvasGraphMicroFont(theme)
  ctx.font = font
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  for (const group of zone.groups) {
    if (group.title.height <= 0 || group.label === '') continue
    const centerY = group.title.y + group.title.height / 2
    const countText = String(group.count)
    const countWidth = ctx.measureText(countText).width
    const label = fitCanvasGraphText(
      ctx,
      group.label,
      Math.max(0, group.title.width - countWidth - 6),
      font
    )
    ctx.fillStyle = theme.unlinked.group
    ctx.fillText(label, group.title.x, centerY)
    const labelWidth = ctx.measureText(label).width
    ctx.fillStyle = theme.unlinked.count
    ctx.fillText(countText, group.title.x + labelWidth + 6, centerY)
  }
}

/** 绘制托盘背景、标题与分组标题；文字在名称 LOD 下省略。 */
export function drawCanvasGraphUnlinkedZone(
  ctx: CanvasRenderingContext2D,
  zone: CanvasGraphUnlinkedZone,
  theme: CanvasGraphTheme,
  scale: number
): void {
  const { area } = zone
  ctx.save()
  ctx.beginPath()
  // 圆角按屏幕 8px 换算，缩放时保持 `--r-lg` 的视觉半径。
  ctx.roundRect(
    area.x,
    area.y,
    area.width,
    area.height,
    theme.unlinked.radius / Math.max(scale, 0.0001)
  )
  ctx.fillStyle = theme.unlinked.fill
  ctx.fill()
  ctx.lineWidth = 1 / Math.max(scale, 0.0001)
  ctx.strokeStyle = theme.unlinked.ring
  ctx.stroke()

  if (scale >= theme.lodNameScale) {
    drawTitleBand(ctx, zone, theme)
    drawGroupTitles(ctx, zone, theme)
  }
  ctx.restore()
}
