/**
 * CanvasGraph 主题层：从 `html[data-theme]` / `html[data-material]` 与 `theme.css`
 * 令牌读取画布所需的计算色、尺寸、发光强度与 LOD 档位；提供无 React 依赖的
 * CSS 颜色解析 / 混色 / 对比色选择工具。
 *
 * Canvas 2D 不接受 `var()` / `color-mix()` 字符串，因此这里先用隐藏探针让浏览器
 * 计算最终颜色，再读 1×1 像素得到 RGBA。材质态（acrylic / mica）返回
 * `canvasBackground = null`，画布底透明，点阵与节点仍由 Canvas 绘制。
 */
import type { CanvasGraphNodeShape } from './canvasGraphModel'

export interface RGBA {
  r: number
  g: number
  b: number
  a: number
}

export interface CanvasGraphTheme {
  /** `light` / `dark` / `sage` / `honey`（或业务自定义）。 */
  theme: string
  /** `none` / `acrylic` / `mica`。 */
  material: string
  isMaterial: boolean
  isDark: boolean
  colors: {
    pane: RGBA
    text: RGBA
    textDim: RGBA
    textMute: RGBA
    line: RGBA
    brand: RGBA
    brand2: RGBA
    ok: RGBA
    warn: RGBA
    danger: RGBA
    dot: RGBA
  }
  /** 材质态为 null（画布透明）；否则为不透明 `--pane`。 */
  canvasBackground: string | null
  /** 未连线托盘：颜色取自 `--graph-unlinked-*`，圆角取 `--r-lg`。 */
  unlinked: {
    fill: string
    ring: string
    title: string
    hint: string
    group: string
    count: string
    radius: number
  }
  nodeSizes: Record<CanvasGraphNodeShape, { width: number; height: number }>
  dotGap: number
  edgeWidth: number
  glowStrength: number
  /** 非焦点节点 / 边的不透明度。 */
  focusOpacity: number
  /** 选中品牌底色比例（0–1，取 `--select-tint`）。 */
  selectTint: number
  /** 节点淡色底中主色（预设子类色）的混入比例（0–1，其余为 `--pane`）。 */
  nodeFillMix: number
  lodNameScale: number
  lodDotScale: number
  bodyFontSize: number
  microFontSize: number
  fontFamily: string
}

export const TRANSPARENT: RGBA = { r: 0, g: 0, b: 0, a: 0 }

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** RGBA → Canvas 可用的 `rgba()` 字符串。 */
export function toCssColor(color: RGBA): string {
  const alpha = clamp(color.a, 0, 1)
  return `rgba(${Math.round(color.r)}, ${Math.round(color.g)}, ${Math.round(color.b)}, ${Number(
    alpha.toFixed(3)
  )})`
}

/** 线性混色：`weight` 是 `to` 的占比（0 = 全 from，1 = 全 to）。 */
export function mixColors(from: RGBA, to: RGBA, weight: number): RGBA {
  const ratio = clamp(weight, 0, 1)
  return {
    r: from.r + (to.r - from.r) * ratio,
    g: from.g + (to.g - from.g) * ratio,
    b: from.b + (to.b - from.b) * ratio,
    a: from.a + (to.a - from.a) * ratio
  }
}

/** 替换透明度。 */
export function withAlpha(color: RGBA, alpha: number): RGBA {
  return { ...color, a: clamp(alpha, 0, 1) }
}

function relativeLuminance(color: RGBA): number {
  const channel = (value: number): number => {
    const normalized = clamp(value, 0, 255) / 255
    return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b)
}

function contrastRatio(first: RGBA, second: RGBA): number {
  const light = Math.max(relativeLuminance(first), relativeLuminance(second))
  const dark = Math.min(relativeLuminance(first), relativeLuminance(second))
  return (light + 0.05) / (dark + 0.05)
}

/** 在两种主题色之间选与底色对比更高者（折叠徽标文字使用）。 */
export function pickContrastColor(fill: RGBA, first: RGBA, second: RGBA): RGBA {
  return contrastRatio(fill, first) >= contrastRatio(fill, second) ? first : second
}

/**
 * 把 `color` 按最小比例混入 `anchor`（通常是 `--text`），直到与 `background`
 * 的对比度达到 `minRatio`；已达标时原样返回。用于画布节点描边 / 发光 / badge：
 * 浅色主题向深文字收敛、暗色主题向亮文字收敛，色相保持接近。
 *
 * 二分查找混入比例，最多 16 次；`anchor` 自身也达不到目标时返回 `anchor`
 * 作为兜底（正常主题令牌不会出现）。
 */
export function ensureContrastColor(
  color: RGBA,
  background: RGBA,
  anchor: RGBA,
  minRatio = 3
): RGBA {
  if (contrastRatio(color, background) >= minRatio) return color
  if (contrastRatio(anchor, background) < minRatio) return anchor

  let low = 0
  let high = 1
  for (let step = 0; step < 16; step += 1) {
    const mid = (low + high) / 2
    if (contrastRatio(mixColors(color, anchor, mid), background) >= minRatio) high = mid
    else low = mid
  }
  return mixColors(color, anchor, high)
}

let probeElement: HTMLSpanElement | null = null
let scratchContext: CanvasRenderingContext2D | null = null

function getProbeElement(): HTMLSpanElement | null {
  if (typeof document === 'undefined') return null
  if (probeElement !== null && probeElement.isConnected) return probeElement
  const element = document.createElement('span')
  element.setAttribute('aria-hidden', 'true')
  element.style.position = 'fixed'
  element.style.left = '-10px'
  element.style.top = '-10px'
  element.style.width = '0'
  element.style.height = '0'
  element.style.overflow = 'hidden'
  element.style.pointerEvents = 'none'
  element.style.visibility = 'hidden'
  document.body.appendChild(element)
  probeElement = element
  return element
}

function getScratchContext(): CanvasRenderingContext2D | null {
  if (scratchContext !== null) return scratchContext
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  scratchContext = canvas.getContext('2d', { willReadFrequently: true })
  return scratchContext
}

function readPixelColor(computedColor: string): RGBA {
  const context = getScratchContext()
  if (context === null) return TRANSPARENT
  context.clearRect(0, 0, 1, 1)
  context.fillStyle = 'transparent'
  context.fillStyle = computedColor
  context.fillRect(0, 0, 1, 1)
  const data = context.getImageData(0, 0, 1, 1).data
  return { r: data[0], g: data[1], b: data[2], a: data[3] / 255 }
}

function expandCssVars(value: string, rootStyle: CSSStyleDeclaration, depth = 0): string {
  if (!value.includes('var(') || depth > 6) return value
  const replaced = value.replace(
    /var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g,
    (_match, name: string, fallback: string | undefined) => {
      const current = rootStyle.getPropertyValue(name).trim()
      return current !== '' ? current : (fallback ?? '').trim()
    }
  )
  return replaced.includes('var(') ? expandCssVars(replaced, rootStyle, depth + 1) : replaced
}

/**
 * 创建一个颜色解析器：展开 `var()` 后经隐藏探针计算，再读像素。
 * 解析器内部缓存原始值 → RGBA，适合一次性解析整张图的节点 / 边色。
 */
export function createCssColorResolver(
  root: HTMLElement = document.documentElement
): (raw: string | null | undefined) => RGBA {
  const rootStyle = getComputedStyle(root)
  const cache = new Map<string, RGBA>()

  return (raw) => {
    if (raw === null || raw === undefined || raw.trim() === '') return TRANSPARENT
    const cached = cache.get(raw)
    if (cached !== undefined) return cached

    const probe = getProbeElement()
    if (probe === null) return TRANSPARENT
    let value = raw.trim()
    if (value.startsWith('--')) value = `var(${value})`
    value = expandCssVars(value, rootStyle)
    probe.style.color = 'transparent'
    probe.style.color = value
    const resolved = readPixelColor(getComputedStyle(probe).color)
    cache.set(raw, resolved)
    return resolved
  }
}

/** 单次解析（内部每次都会创建新缓存；批量解析请用 `createCssColorResolver`）。 */
export function resolveCssColor(
  raw: string | null | undefined,
  root: HTMLElement = document.documentElement
): RGBA {
  return createCssColorResolver(root)(raw)
}

/**
 * 创建一个「chip 配色类 → 类型色」解析器：把 `.chip-p-*` / `.chip-m-*` 挂到隐藏
 * 探针上，读取 `--chip-base`（缺省回退 `--chip-bg`）并转 RGBA。业务可为节点 /
 * 类型传 `chipClass`，避免在 B2–B4 重复映射预设色表。
 */
export function createChipColorResolver(
  root: HTMLElement = document.documentElement
): (chipClass: string | null | undefined) => RGBA | null {
  const rootStyle = getComputedStyle(root)
  const cache = new Map<string, RGBA>()

  return (chipClass) => {
    const className = chipClass?.trim()
    if (className === undefined || className === '') return null
    const cached = cache.get(className)
    if (cached !== undefined) return cached

    const probe = getProbeElement()
    if (probe === null) return null
    probe.className = className
    const probeStyle = getComputedStyle(probe)
    const base = probeStyle.getPropertyValue('--chip-base').trim()
    const raw = base !== '' ? base : probeStyle.getPropertyValue('--chip-bg').trim()
    if (raw === '') return null

    probe.style.color = 'transparent'
    probe.style.color = expandCssVars(raw, rootStyle)
    const resolved = readPixelColor(getComputedStyle(probe).color)
    cache.set(className, resolved)
    return resolved
  }
}

function readLength(style: CSSStyleDeclaration, name: string, fallback: number): number {
  const value = Number.parseFloat(style.getPropertyValue(name))
  return Number.isFinite(value) && value > 0 ? value : fallback
}

function readRatio(style: CSSStyleDeclaration, name: string, fallback: number): number {
  const raw = style.getPropertyValue(name).trim()
  if (raw === '') return fallback
  const parsed = Number.parseFloat(raw)
  if (!Number.isFinite(parsed)) return fallback
  return clamp(raw.endsWith('%') ? parsed / 100 : parsed, 0, 1)
}

/** 读取当前主题 / 材质下的完整画布主题快照（每次主题变化重新调用）。 */
export function readCanvasGraphTheme(
  root: HTMLElement = document.documentElement
): CanvasGraphTheme {
  const rootStyle = getComputedStyle(root)
  const resolve = createCssColorResolver(root)
  const readToken = (name: string): string => rootStyle.getPropertyValue(name).trim()

  const theme = root.dataset.theme ?? ''
  const material = root.dataset.material ?? 'none'
  const isMaterial = material === 'acrylic' || material === 'mica'
  const isDark = theme === 'dark'
  const pane = resolve('var(--pane)')

  return {
    theme,
    material,
    isMaterial,
    isDark,
    colors: {
      pane,
      text: resolve('var(--text)'),
      textDim: resolve('var(--text-dim)'),
      textMute: resolve('var(--text-mute)'),
      line: resolve('var(--line)'),
      brand: resolve('var(--brand)'),
      brand2: resolve('var(--brand-2)'),
      ok: resolve('var(--ok)'),
      warn: resolve('var(--warn)'),
      danger: resolve('var(--danger)'),
      dot: resolve(readToken('--graph-dot-color') || 'var(--line)')
    },
    canvasBackground: isMaterial ? null : toCssColor(pane),
    unlinked: {
      fill: toCssColor(resolve('var(--graph-unlinked-fill)')),
      ring: toCssColor(resolve('var(--graph-unlinked-ring)')),
      title: toCssColor(resolve('var(--graph-unlinked-title)')),
      hint: toCssColor(resolve('var(--graph-unlinked-hint)')),
      group: toCssColor(resolve('var(--graph-unlinked-group)')),
      count: toCssColor(resolve('var(--graph-unlinked-count)')),
      radius: readLength(rootStyle, '--r-lg', 8)
    },
    nodeSizes: {
      hexagon: {
        width: readLength(rootStyle, '--graph-node-worldview-width', 120),
        height: readLength(rootStyle, '--graph-node-worldview-height', 48)
      },
      roundRect: {
        width: readLength(rootStyle, '--graph-node-faction-width', 120),
        height: readLength(rootStyle, '--graph-node-faction-height', 48)
      },
      circle: {
        width: readLength(rootStyle, '--graph-node-character-width', 56),
        height: readLength(rootStyle, '--graph-node-character-height', 56)
      },
      itemHexagon: {
        width: readLength(rootStyle, '--graph-node-item-width', 96),
        height: readLength(rootStyle, '--graph-node-item-height', 40)
      },
      // 旧模型兼容：diamond 已不在默认映射中，保留固定几何避免历史调用崩溃。
      diamond: { width: 72, height: 40 }
    },
    dotGap: readLength(rootStyle, '--graph-dot-gap', 24),
    edgeWidth: readLength(rootStyle, '--graph-edge-width', 1.25),
    glowStrength: readRatio(rootStyle, '--graph-glow-strength', 0.55),
    focusOpacity: readRatio(rootStyle, '--graph-focus-opacity', 0.24),
    selectTint: readRatio(rootStyle, '--select-tint', 0.18),
    nodeFillMix: readRatio(rootStyle, '--graph-node-fill-mix', 0.18),
    lodNameScale: readRatio(rootStyle, '--graph-lod-name-scale', 0.45),
    lodDotScale: readRatio(rootStyle, '--graph-lod-dot-scale', 0.25),
    bodyFontSize: readLength(rootStyle, '--fs-body', 12),
    microFontSize: readLength(rootStyle, '--fs-micro', 10),
    fontFamily:
      (typeof document !== 'undefined' && document.body
        ? getComputedStyle(document.body).fontFamily
        : '') || 'sans-serif'
  }
}
