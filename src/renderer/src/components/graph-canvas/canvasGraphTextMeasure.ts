/**
 * CanvasGraph 文字测量：离屏 canvas + 宽度缓存，供布局阶段确定未连线托盘
 * 的最小内容宽。字体与 `canvasGraphUnlinkedRender` 共用同一组构造器，保证
 * 测量结果与绘制一致；只在 props / 字体变化时调用，不进入每帧绘制。
 */
import type { CanvasGraphTheme } from './canvasGraphTheme'

interface TextMeasureContext {
  font: string
  measureText(text: string): TextMetrics
}

const WIDTH_CACHE = new Map<string, number>()
const MAX_CACHE_ENTRIES = 2000

let measureContext: TextMeasureContext | null = null

function getMeasureContext(): TextMeasureContext | null {
  if (measureContext !== null) return measureContext
  if (typeof document === 'undefined' && typeof OffscreenCanvas === 'undefined') return null

  if (typeof OffscreenCanvas !== 'undefined') {
    const offscreen = new OffscreenCanvas(1, 1)
    const context = offscreen.getContext('2d')
    if (context !== null) {
      measureContext = context
      return context
    }
  }

  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  measureContext = canvas.getContext('2d')
  return measureContext
}

/** 无 canvas 环境（如纯 Node）按字号估算，仅作兜底，渲染层始终走真实测量。 */
function estimateTextWidth(text: string, font: string): number {
  const match = /(\d+(?:\.\d+)?)px/.exec(font)
  const fontSize = match === null ? 12 : Number.parseFloat(match[1])
  let width = 0
  for (const character of text) {
    const isWide = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(character)
    width += isWide ? fontSize : fontSize * 0.55
  }
  return width
}

/** 未连线托盘标题字体：与绘制层一致（600 / `--fs-body`）。 */
export function canvasGraphTitleFont(theme: CanvasGraphTheme): string {
  return `600 ${theme.bodyFontSize}px ${theme.fontFamily}`
}

/** 未连线托盘说明 / 计数 / 组标题字体（600 / `--fs-micro`）。 */
export function canvasGraphMicroFont(theme: CanvasGraphTheme): string {
  return `600 ${theme.microFontSize}px ${theme.fontFamily}`
}

/** 测量单行文字宽度；结果按字体 + 文本缓存。 */
export function measureCanvasGraphText(text: string, font: string): number {
  if (text === '') return 0
  const key = `${font}\u0000${text}`
  const cached = WIDTH_CACHE.get(key)
  if (cached !== undefined) return cached

  const context = getMeasureContext()
  let width: number
  if (context === null) {
    width = estimateTextWidth(text, font)
  } else {
    context.font = font
    width = context.measureText(text).width
  }
  WIDTH_CACHE.set(key, width)
  if (WIDTH_CACHE.size > MAX_CACHE_ENTRIES) WIDTH_CACHE.clear()
  return width
}
