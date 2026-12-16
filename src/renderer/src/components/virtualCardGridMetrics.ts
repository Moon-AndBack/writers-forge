/**
 * `VirtualCardGrid` 的布局测量辅助：列轨道 / 间距 / 内衬实测、列数收敛与滚动祖先识别。
 * 纯 DOM 计算，不依赖 React。
 */

/** 根网格的实测布局：列宽、间距、内衬与对齐方式。 */
export interface GridMetrics {
  /** 每列实际像素宽（长度即生效列数；已按条目数 / 列数上限收敛）。 */
  tracks: number[]
  rowGap: number
  columnGap: number
  paddingTop: number
  paddingRight: number
  paddingBottom: number
  paddingLeft: number
  /** 自身为滚动容器时的可视内容高（仅在 `centerVertically` 时有意义）。 */
  viewportHeight: number
  /** 原网格 `align-content` 是否居中（书架内容不足一屏时垂直居中）。 */
  centerVertically: boolean
}

/** 量尺最多跨多少列：显式轨道数远小于此，超出部分只是零宽隐式轨道。 */
export const MAX_RULER_SPAN = 64

/** 卡片数达到该值时撑满整行；不足则按基准卡宽排列，右侧留白。 */
const FILL_MIN_COUNT = 3

/** 解析 px 值（`normal` 等非数值回退 0）。 */
function px(value: string): number {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/** 把 `grid-template-columns` 的解析值拆成非零轨道宽。 */
function readTracks(value: string): number[] {
  return value
    .split(' ')
    .map((part) => Number.parseFloat(part))
    .filter((width) => Number.isFinite(width) && width > 0)
}

/** 轨道条数（容量探针只关心列数，1fr 等宽度在跨满时会被隐式轨道摊薄）。 */
function countTracks(value: string): number {
  return readTracks(value).length
}

/** 布局相等判定：避免 ResizeObserver 每帧写回同值（拖拽分隔条时尤其重要）。 */
export function sameMetrics(a: GridMetrics, b: GridMetrics): boolean {
  if (a.tracks.length !== b.tracks.length) return false
  for (let index = 0; index < a.tracks.length; index += 1) {
    if (Math.abs(a.tracks[index] - b.tracks[index]) > 0.01) return false
  }
  return (
    a.rowGap === b.rowGap &&
    a.columnGap === b.columnGap &&
    a.paddingTop === b.paddingTop &&
    a.paddingRight === b.paddingRight &&
    a.paddingBottom === b.paddingBottom &&
    a.paddingLeft === b.paddingLeft &&
    a.viewportHeight === b.viewportHeight &&
    a.centerVertically === b.centerVertically
  )
}

/** 向上找最近的纵向滚动祖先；根节点自身可滚动时返回自身（书架）。 */
export function findScrollElement(el: HTMLElement): HTMLElement {
  let node: HTMLElement | null = el
  while (node !== null) {
    const overflowY = window.getComputedStyle(node).overflowY
    if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') return node
    node = node.parentElement
  }
  return el
}

/**
 * 读取列 / 间距 / 内衬；无 CSS 轨道时按最小卡宽兜底。列宽从零高量尺读（同一份类名、
 * 同一内容宽）而不是根节点：根节点的子行是绝对定位，不适合承担 `auto-fit` 空轨道
 * 折叠的判定；量尺内只有一个按条目数跨列的常规网格项，结果与自然网格一致。
 */
export function readMetrics(
  el: HTMLElement,
  ruler: HTMLElement | null,
  scrollEl: HTMLElement | null,
  itemCount: number,
  minCardWidth: number,
  fallbackGap: number
): GridMetrics {
  // 两段式量尺：先跨满（读到容器能容纳的列数 capacity），再按 min(条目数, capacity)
  // 跨列。第二段不会产生隐式轨道 / 额外列间距，`auto-fit` 的折叠结果才与自然网格一致。
  const rulerChild = ruler?.firstElementChild as HTMLElement | null
  if (ruler !== null && rulerChild !== null) {
    rulerChild.style.gridColumn = `1 / span ${MAX_RULER_SPAN}`
    const capacity = countTracks(window.getComputedStyle(ruler).gridTemplateColumns)
    const span = Math.min(Math.max(itemCount, 1), Math.max(capacity, 1))
    rulerChild.style.gridColumn = `1 / span ${span}`
  }
  const style = window.getComputedStyle(el)
  const trackStyle = window.getComputedStyle(ruler ?? el)
  const paddingTop = px(style.paddingTop)
  const paddingRight = px(style.paddingRight)
  const paddingBottom = px(style.paddingBottom)
  const paddingLeft = px(style.paddingLeft)
  const rowGap = px(trackStyle.rowGap)
  const columnGap = px(trackStyle.columnGap)
  let tracks = readTracks(trackStyle.gridTemplateColumns)
  if (tracks.length === 0) {
    // 没有网格类（或轨道尚未解析）时按最小卡宽均分，保证组件独立可用。
    const contentWidth = Math.max(0, el.clientWidth - paddingLeft - paddingRight)
    const gapValue = columnGap > 0 ? columnGap : fallbackGap
    const min = Math.max(1, minCardWidth)
    const count = Math.max(1, Math.floor((contentWidth + gapValue) / (min + gapValue)))
    const width = Math.max(0, (contentWidth - gapValue * (count - 1)) / count)
    for (let index = 0; index < count; index += 1) tracks.push(width)
  }
  // 列数收敛：CSS 变量是「按数量撑满」网格的开关（书架 `.book-grid` 不声明，继续走
  // `auto-fit` 固定卡宽）。列数取 min(自然列数, 条目数, 上限)：条目数 ≥3 时按该列数
  // 等分整行；不足 3 张时卡宽封顶在基准宽，右侧留白而不是被拉宽。
  const maxColumns = Number.parseInt(trackStyle.getPropertyValue('--wf-card-grid-max-columns'), 10)
  if (tracks.length > 0 && Number.isFinite(maxColumns) && maxColumns > 0) {
    const columns = Math.min(tracks.length, itemCount, maxColumns)
    const contentWidth = Math.max(0, el.clientWidth - paddingLeft - paddingRight)
    const available = contentWidth - columnGap * Math.max(columns - 1, 0)
    const fillWidth = columns > 0 ? available / columns : 0
    const sparseMax = px(trackStyle.getPropertyValue('--wf-card-grid-sparse-max'))
    const width =
      itemCount < FILL_MIN_COUNT && sparseMax > 0 ? Math.min(fillWidth, sparseMax) : fillWidth
    tracks = columns > 0 ? Array.from({ length: columns }, () => Math.max(0, width)) : []
  }
  const centerVertically = style.alignContent.includes('center')
  return {
    tracks,
    rowGap: rowGap > 0 ? rowGap : fallbackGap,
    columnGap: columnGap > 0 ? columnGap : fallbackGap,
    paddingTop,
    paddingRight,
    paddingBottom,
    paddingLeft,
    viewportHeight: centerVertically && el === scrollEl ? el.clientHeight : 0,
    centerVertically
  }
}
