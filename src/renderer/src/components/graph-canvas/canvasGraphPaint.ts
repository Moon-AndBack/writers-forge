/**
 * CanvasGraph 调色板：把节点 / 边上的颜色声明与当前主题令牌组合成可直接交给
 * Canvas 2D 的颜色字符串。每张图在主题 / 模型变化时构建一次，渲染帧只查表。
 *
 * 颜色优先级：节点 `color` → 节点 `colorVar` → 类型 `color` → 类型 `colorVar`
 * → `--brand`；边同理，其次关系组颜色，最后回退 `--text-mute` 78%。
 *
 * 节点填充取同源主色的 18% 淡底（不透明），描边 / 发光 / 折叠徽标取同一主色；
 * 主色对 `--pane` 对比不足 3:1 时先向 `--text` 收敛，保证轮廓可辨。
 */
import type { CanvasGraphEdge, CanvasGraphNode, CanvasGraphViewState } from './canvasGraphModel'
import { CANVAS_GRAPH_DEFAULT_COLOR_VARS } from './canvasGraphModel'
import {
  createChipColorResolver,
  createCssColorResolver,
  ensureContrastColor,
  mixColors,
  pickContrastColor,
  toCssColor,
  withAlpha
} from './canvasGraphTheme'
import type { CanvasGraphTheme, RGBA } from './canvasGraphTheme'

/** 选中节点光晕的品牌色透明度（与选中实线同源）。 */
const SELECTED_GLOW_ALPHA = 0.28

export interface CanvasGraphNodePaint {
  /** 淡色底（预设子类色混 `--pane`，保持不透明）。 */
  fill: string
  /** 低缩放 LOD 色块（预设子类纯色）。 */
  solid: string
  /** 描边（同源主色；低对比时向 `--text` 收敛）。 */
  stroke: string
  /** 悬停 / 键盘聚焦时的强发光。 */
  glow: string
  /** 常态弱发光（dark 主题更强）。 */
  glowSoft: string
  badgeFill: string
  badgeText: string
}

export interface CanvasGraphPaint {
  nodes: ReadonlyMap<number, CanvasGraphNodePaint>
  edges: ReadonlyMap<number, string>
  /** 有向边箭头：与线同源、去透明并保证不低于 3:1 对比的不透明色。 */
  edgeArrows: ReadonlyMap<number, string>
  selectedFill: string
  selectedStroke: string
  /** 选中节点沿自身形状绘制的品牌色光晕。 */
  selectedGlow: string
  selectedText: string
  selectedBadgeText: string
  focusEdge: string
  /** 焦点边箭头：品牌色向文字色收敛后的不透明变体。 */
  focusEdgeArrow: string
  normalEdge: string
  normalEdgeArrow: string
  nodeText: string
  dimOpacity: number
}

function resolveNodeColor(
  node: CanvasGraphNode,
  view: CanvasGraphViewState,
  resolve: (raw: string | null | undefined) => RGBA,
  resolveChip: (chipClass: string | null | undefined) => RGBA | null,
  fallback: RGBA
): RGBA {
  const type = view.typeByKey.get(node.type)
  if (node.color !== undefined && node.color !== '') return resolve(node.color)
  if (node.colorVar !== undefined && node.colorVar !== '') return resolve(node.colorVar)
  if (node.chipClass !== undefined && node.chipClass !== '') {
    const chipColor = resolveChip(node.chipClass)
    if (chipColor !== null) return chipColor
  }
  if (type?.color !== undefined && type.color !== '') return resolve(type.color)
  if (type?.colorVar !== undefined && type.colorVar !== '') return resolve(type.colorVar)
  if (type?.chipClass !== undefined && type.chipClass !== '') {
    const chipColor = resolveChip(type.chipClass)
    if (chipColor !== null) return chipColor
  }
  const defaultVar = CANVAS_GRAPH_DEFAULT_COLOR_VARS[node.type]
  return defaultVar === undefined ? fallback : resolve(defaultVar)
}

function resolveEdgeColor(
  edge: CanvasGraphEdge,
  view: CanvasGraphViewState,
  resolve: (raw: string | null | undefined) => RGBA
): RGBA | null {
  const group = edge.group === undefined ? undefined : view.groupByKey.get(edge.group)
  const raw = edge.color ?? edge.colorVar ?? group?.color ?? group?.colorVar
  return raw === undefined || raw === '' ? null : resolve(raw)
}

/** 构建节点 / 边调色板；调用方应在 `useMemo` 中按 view + theme 缓存。 */
export function buildCanvasGraphPaint(
  view: CanvasGraphViewState,
  theme: CanvasGraphTheme
): CanvasGraphPaint {
  const resolve = createCssColorResolver()
  const resolveChip = createChipColorResolver()
  const nodes = new Map<number, CanvasGraphNodePaint>()
  const glowAlpha = 0.2 + theme.glowStrength * 0.3

  for (const node of view.nodes) {
    const typeColor = resolveNodeColor(node, view, resolve, resolveChip, theme.colors.brand)
    // 轮廓 / 发光 / badge 同源；低对比主色向文字色收敛，填充仍用原始主色淡底。
    const strokeColor = ensureContrastColor(typeColor, theme.colors.pane, theme.colors.text)
    nodes.set(node.id, {
      fill: toCssColor(withAlpha(mixColors(theme.colors.pane, typeColor, theme.nodeFillMix), 1)),
      solid: toCssColor(typeColor),
      stroke: toCssColor(strokeColor),
      glow: toCssColor(withAlpha(strokeColor, glowAlpha)),
      glowSoft: toCssColor(withAlpha(strokeColor, 0.04 + theme.glowStrength * 0.1)),
      badgeFill: toCssColor(strokeColor),
      badgeText: toCssColor(pickContrastColor(strokeColor, theme.colors.text, theme.colors.pane))
    })
  }

  const normalEdge = toCssColor(withAlpha(theme.colors.textMute, 0.78))
  const arrowColor = (color: RGBA): string =>
    toCssColor(withAlpha(ensureContrastColor(color, theme.colors.pane, theme.colors.text), 1))
  const edges = new Map<number, string>()
  const edgeArrows = new Map<number, string>()
  for (const edge of view.edges) {
    const color = resolveEdgeColor(edge, view, resolve)
    edges.set(edge.id, color === null ? normalEdge : toCssColor(withAlpha(color, 0.85)))
    edgeArrows.set(edge.id, arrowColor(color ?? theme.colors.textMute))
  }

  return {
    nodes,
    edges,
    edgeArrows,
    selectedFill: toCssColor(
      withAlpha(mixColors(theme.colors.pane, theme.colors.brand, theme.selectTint), 1)
    ),
    selectedStroke: toCssColor(theme.colors.brand),
    selectedGlow: toCssColor(withAlpha(theme.colors.brand, SELECTED_GLOW_ALPHA)),
    selectedText: toCssColor(theme.colors.brand),
    selectedBadgeText: toCssColor(
      pickContrastColor(theme.colors.brand, theme.colors.text, theme.colors.pane)
    ),
    focusEdge: toCssColor(theme.colors.brand),
    focusEdgeArrow: arrowColor(theme.colors.brand),
    normalEdge,
    normalEdgeArrow: arrowColor(theme.colors.textMute),
    nodeText: toCssColor(theme.colors.text),
    dimOpacity: theme.focusOpacity
  }
}
