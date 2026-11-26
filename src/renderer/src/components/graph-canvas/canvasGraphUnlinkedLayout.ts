/**
 * CanvasGraph 未连线托盘布局：纯函数，输入未连线节点 / 视觉尺寸 / 类型定义 /
 * 主图包围盒，输出托盘区域、标题带、类型分组标题与节点中心坐标。
 *
 * 口径：
 * - 托盘顶部 = 主图 `maxY + 80`，整体以主图中心水平居中；
 * - 标题带 44，组标题 18，组间距 24，网格间距 24×20；
 * - 每组列数 `clamp(ceil(sqrt(count)), 1, 10)`，组内按 id 升序，组顺序按类型
 *   定义顺序、其余类型按 key 升序，保证同一输入输出完全一致；
 * - 单类型图仍输出组标题；`groupByType = false` 时只输出一个无标题分组；
 * - 内容宽取各分组网格宽与调用方实测的 `minContentWidth` 较大者，网格在内容内
 *   居中；单点分组不会再把标题带压到节点宽；
 * - 仅做 O(n) 定位，不测量文字、不依赖 DOM / React / i18n。
 */
import type { CanvasGraphBounds, CanvasGraphNodeVisual } from './canvasGraphGeometry'
import type { CanvasGraphNode, CanvasGraphTypeDef } from './canvasGraphModel'

/** 主图底部到托盘顶部的间隔。 */
export const CANVAS_GRAPH_UNLINKED_SECTION_GAP = 80
/** 标题带高度。 */
export const CANVAS_GRAPH_UNLINKED_TITLE_HEIGHT = 44
/** 类型分组标题高度。 */
export const CANVAS_GRAPH_UNLINKED_GROUP_TITLE_HEIGHT = 18
/** 相邻分组之间的垂直间隔。 */
export const CANVAS_GRAPH_UNLINKED_GROUP_GAP = 24
/** 组标题与组内网格之间的间隔。 */
export const CANVAS_GRAPH_UNLINKED_GROUP_TITLE_GAP = 8
/** 网格水平 / 垂直间距。 */
export const CANVAS_GRAPH_UNLINKED_CELL_GAP_X = 24
export const CANVAS_GRAPH_UNLINKED_CELL_GAP_Y = 20
/** 每组列数范围。 */
export const CANVAS_GRAPH_UNLINKED_MAX_COLUMNS = 10
/** 托盘左右 / 底部内衬。 */
export const CANVAS_GRAPH_UNLINKED_PADDING = 24
/** 标题与计数的水平间隔；测量最小内容宽时同口径。 */
export const CANVAS_GRAPH_UNLINKED_TITLE_GAP = 10
/** 实测文字宽之外的内衬，避免标题 / 计数 / 说明贴住内容边缘。 */
export const CANVAS_GRAPH_UNLINKED_TEXT_INSET = 8

export interface CanvasGraphUnlinkedRect {
  x: number
  y: number
  width: number
  height: number
}

export interface CanvasGraphUnlinkedTitle {
  rect: CanvasGraphUnlinkedRect
  text: string
  hint: string | null
  count: number
}

export interface CanvasGraphUnlinkedGroup {
  key: string
  label: string
  count: number
  /** 组标题矩形；`groupByType = false` 时高度为 0。 */
  title: CanvasGraphUnlinkedRect
  /** 组网格包围盒（世界坐标）。 */
  grid: CanvasGraphUnlinkedRect
  columns: number
}

export interface CanvasGraphUnlinkedNode {
  id: number
  /** 节点中心（世界坐标）。 */
  x: number
  y: number
}

export interface CanvasGraphUnlinkedZone {
  area: CanvasGraphUnlinkedRect
  title: CanvasGraphUnlinkedTitle
  groups: readonly CanvasGraphUnlinkedGroup[]
  nodes: readonly CanvasGraphUnlinkedNode[]
}

export interface CanvasGraphUnlinkedLayoutOptions {
  nodes: readonly CanvasGraphNode[]
  visuals: ReadonlyMap<number, CanvasGraphNodeVisual>
  typeByKey: ReadonlyMap<string, CanvasGraphTypeDef>
  /** 主图（不含 fixed 托盘节点）包围盒。 */
  mainBounds: CanvasGraphBounds
  title: string
  hint?: string
  /** 调用方按实际字体实测的标题带最小内容宽（含标题 / 计数 / 说明与间隔）。 */
  minContentWidth?: number
  /** 是否按类型分组；默认 true，单类型也显示组标题。 */
  groupByType?: boolean
}

interface MeasuredGroup {
  key: string
  label: string
  nodes: readonly CanvasGraphNode[]
  cellWidth: number
  cellHeight: number
  columns: number
  rowCount: number
  gridWidth: number
  gridHeight: number
}

interface GroupBucket {
  key: string
  label: string
  nodes: CanvasGraphNode[]
}

function compareId(left: CanvasGraphNode, right: CanvasGraphNode): number {
  return left.id - right.id
}

function buildBuckets(
  nodes: readonly CanvasGraphNode[],
  typeByKey: ReadonlyMap<string, CanvasGraphTypeDef>,
  groupByType: boolean
): GroupBucket[] {
  if (!groupByType) {
    return [{ key: 'all', label: '', nodes: [...nodes].sort(compareId) }]
  }

  const byType = new Map<string, CanvasGraphNode[]>()
  for (const node of nodes) {
    const list = byType.get(node.type)
    if (list === undefined) byType.set(node.type, [node])
    else list.push(node)
  }

  const order: string[] = []
  for (const key of typeByKey.keys()) {
    if (byType.has(key)) order.push(key)
  }
  const rest = [...byType.keys()].filter((key) => !order.includes(key)).sort()
  order.push(...rest)

  return order.map((key) => {
    const type = typeByKey.get(key)
    return {
      key,
      label: type?.label ?? key,
      nodes: (byType.get(key) ?? []).sort(compareId)
    }
  })
}

function measureGroup(
  bucket: GroupBucket,
  visuals: ReadonlyMap<number, CanvasGraphNodeVisual>
): MeasuredGroup | null {
  const nodes: CanvasGraphNode[] = []
  let cellWidth = 0
  let cellHeight = 0
  for (const node of bucket.nodes) {
    const visual = visuals.get(node.id)
    if (visual === undefined) continue
    nodes.push(node)
    cellWidth = Math.max(cellWidth, visual.width)
    cellHeight = Math.max(cellHeight, visual.height)
  }
  if (nodes.length === 0) return null

  const columns = Math.max(
    1,
    Math.min(CANVAS_GRAPH_UNLINKED_MAX_COLUMNS, Math.ceil(Math.sqrt(nodes.length)))
  )
  const rowCount = Math.ceil(nodes.length / columns)
  return {
    key: bucket.key,
    label: bucket.label,
    nodes,
    cellWidth,
    cellHeight,
    columns,
    rowCount,
    gridWidth: columns * cellWidth + (columns - 1) * CANVAS_GRAPH_UNLINKED_CELL_GAP_X,
    gridHeight: rowCount * cellHeight + (rowCount - 1) * CANVAS_GRAPH_UNLINKED_CELL_GAP_Y
  }
}

/**
 * 计算未连线托盘几何；没有可摆放节点时返回 null。
 * 返回坐标为世界坐标，渲染层在相机变换内直接使用。
 */
export function layoutCanvasGraphUnlinkedZone(
  options: CanvasGraphUnlinkedLayoutOptions
): CanvasGraphUnlinkedZone | null {
  const { nodes, visuals, typeByKey, mainBounds, title, hint } = options
  const groupByType = options.groupByType ?? true
  const measured = buildBuckets(nodes, typeByKey, groupByType)
    .map((bucket) => measureGroup(bucket, visuals))
    .filter((group): group is MeasuredGroup => group !== null)
  if (measured.length === 0) return null

  const gridContentWidth = measured.reduce((width, group) => Math.max(width, group.gridWidth), 0)
  const requestedContentWidth = options.minContentWidth ?? 0
  const contentWidth = Math.max(
    gridContentWidth,
    Number.isFinite(requestedContentWidth) ? Math.max(0, requestedContentWidth) : 0
  )
  const areaWidth = contentWidth + CANVAS_GRAPH_UNLINKED_PADDING * 2
  const mainCenterX = (mainBounds.minX + mainBounds.maxX) / 2
  const areaX = mainCenterX - areaWidth / 2
  const areaY = mainBounds.maxY + CANVAS_GRAPH_UNLINKED_SECTION_GAP
  const contentLeft = areaX + CANVAS_GRAPH_UNLINKED_PADDING

  const titleRect: CanvasGraphUnlinkedRect = {
    x: contentLeft,
    y: areaY,
    width: contentWidth,
    height: CANVAS_GRAPH_UNLINKED_TITLE_HEIGHT
  }

  const groups: CanvasGraphUnlinkedGroup[] = []
  const placements: CanvasGraphUnlinkedNode[] = []
  let cursorY = areaY + CANVAS_GRAPH_UNLINKED_TITLE_HEIGHT

  for (let index = 0; index < measured.length; index += 1) {
    const group = measured[index]
    const hasGroupTitle = groupByType
    const titleHeight = hasGroupTitle ? CANVAS_GRAPH_UNLINKED_GROUP_TITLE_HEIGHT : 0
    const titleBand: CanvasGraphUnlinkedRect = {
      x: contentLeft,
      y: cursorY,
      width: contentWidth,
      height: titleHeight
    }
    const gridTop =
      cursorY + titleHeight + (hasGroupTitle ? CANVAS_GRAPH_UNLINKED_GROUP_TITLE_GAP : 0)
    const gridLeft = contentLeft + (contentWidth - group.gridWidth) / 2
    const grid: CanvasGraphUnlinkedRect = {
      x: gridLeft,
      y: gridTop,
      width: group.gridWidth,
      height: group.gridHeight
    }

    for (let nodeIndex = 0; nodeIndex < group.nodes.length; nodeIndex += 1) {
      const node = group.nodes[nodeIndex]
      const row = Math.floor(nodeIndex / group.columns)
      const column = nodeIndex % group.columns
      placements.push({
        id: node.id,
        x:
          gridLeft +
          group.cellWidth / 2 +
          column * (group.cellWidth + CANVAS_GRAPH_UNLINKED_CELL_GAP_X),
        y:
          gridTop +
          group.cellHeight / 2 +
          row * (group.cellHeight + CANVAS_GRAPH_UNLINKED_CELL_GAP_Y)
      })
    }

    groups.push({
      key: group.key,
      label: group.label,
      count: group.nodes.length,
      title: titleBand,
      grid,
      columns: group.columns
    })

    cursorY = grid.y + grid.height
    if (index < measured.length - 1) cursorY += CANVAS_GRAPH_UNLINKED_GROUP_GAP
  }

  return {
    area: {
      x: areaX,
      y: areaY,
      width: areaWidth,
      height: cursorY - areaY + CANVAS_GRAPH_UNLINKED_PADDING
    },
    title: {
      rect: titleRect,
      text: title,
      hint: hint ?? null,
      count: placements.length
    },
    groups,
    nodes: placements
  }
}
