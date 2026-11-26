/**
 * 关系图共用布局原语（纯函数，无 React / IPC / DOM）。
 *
 * 抽取自 `characterGraphLayout.ts` 的环半径、货架排布与未连线托盘几何，
 * 供人物关系图与世界观 / 势力 / 人物 / 物品四类图共用。所有排序与坐标均为
 * 数值直接比较 / 四则运算，同一输入输出完全一致。
 */

/**
 * 画布节点卡假设尺寸。
 * 与 `styles/components/graph-node-card.css` 的宽高（260×96）必须同步；
 * 两处不一致会让布局包围盒、fit 与拖拽边界出现累计偏移。
 */
export const GRAPH_NODE_WIDTH = 260
export const GRAPH_NODE_HEIGHT = 96

/** 主图与未连线区之间的间隔，以及未连线区标题带高度（标题行，无分隔线）。 */
export const GRAPH_UNLINKED_SECTION_GAP = 56
export const GRAPH_UNLINKED_TITLE_HEIGHT = 32

/**
 * 环半径：先保证相邻卡片弦长不小于卡片长边 + 间距，再按边密度放宽，
 * 避免稠密分量里连线挤在窄环内。
 */
export function ringRadius(
  nodeCount: number,
  edgeCount: number,
  nodeWidth: number,
  nodeHeight: number,
  nodeGap: number,
  minRingRadius: number
): number {
  if (nodeCount <= 1) return 0
  const spacing = Math.max(nodeWidth, nodeHeight) + nodeGap
  // 相邻两点弦长 = 2r·sin(π/n)，反解出半径下限。
  const separationRadius = spacing / (2 * Math.sin(Math.PI / nodeCount))
  const density = edgeCount / nodeCount
  const densityFactor = 1 + Math.min(0.6, Math.max(0, density - 1) * 0.15)
  return Math.max(minRingRadius, separationRadius * densityFactor)
}

/** 货架排布项：只要求尺寸。 */
export interface ShelfItem {
  width: number
  height: number
}

export interface ShelfPackOptions {
  /** 画布可用总宽（含留白）；单项超宽时独占一行并允许横向溢出。 */
  maxWidth: number
  /** 内容区最小宽度（人物关系图传节点宽，避免 maxWidth 过小时出现负内容宽）。 */
  minContentWidth?: number
  /** 同排相邻项的水平净间距。 */
  gapX: number
  /** 相邻两排的垂直净间距。 */
  gapY: number
  /** 画布四缘留白，参与内容宽计算。 */
  padding: number
  /** 首个货架项左上角的绝对 x；缺省为 `padding`。 */
  originX?: number
  /** 首个货架项左上角的绝对 y；缺省为 `padding`。 */
  originY?: number
}

export interface ShelfPlacement {
  /** 项左上角绝对坐标。 */
  x: number
  y: number
  width: number
  height: number
}

export interface ShelfPackResult {
  placements: ShelfPlacement[]
  /** 已占用内容宽（不含左右留白）。 */
  contentWidth: number
  /** 货架行总高（不含顶部 originY 之前的留白与底部留白）。 */
  contentHeight: number
}

/**
 * 货架排布：从左到右放置，超出可用宽则换行；同一排按最高项对齐下一排。
 * 坐标包含画布留白，返回的宽高不含留白，供调用方拼总画布尺寸。
 */
export function packShelf(items: readonly ShelfItem[], options: ShelfPackOptions): ShelfPackResult {
  const { padding, gapX, gapY } = options
  const originX = options.originX ?? padding
  const originY = options.originY ?? padding
  const contentMaxWidth = Math.max(options.minContentWidth ?? 0, options.maxWidth - padding * 2)

  const placements: ShelfPlacement[] = []
  let cursorX = 0
  let cursorY = 0
  let rowHeight = 0
  let contentWidth = 0

  for (const item of items) {
    if (cursorX > 0 && cursorX + item.width > contentMaxWidth) {
      cursorX = 0
      cursorY += rowHeight + gapY
      rowHeight = 0
    }

    placements.push({
      x: originX + cursorX,
      y: originY + cursorY,
      width: item.width,
      height: item.height
    })

    cursorX += item.width + gapX
    rowHeight = Math.max(rowHeight, item.height)
    contentWidth = Math.max(contentWidth, cursorX - gapX)
  }

  return {
    placements,
    contentWidth,
    contentHeight: items.length > 0 ? cursorY + rowHeight : 0
  }
}

export interface UnlinkedTrayOptions {
  count: number
  /** 标题带左缘 / 区域左缘（绝对坐标）。 */
  x: number
  /** 标题带顶部（绝对坐标）。 */
  y: number
  /** 托盘最小宽度（主图内容宽），实际宽度取 `max(最小宽度, 行宽)`。 */
  minWidth: number
  /** 画布可用总宽（含留白），用于计算列数。 */
  maxWidth: number
  nodeWidth: number
  nodeHeight: number
  nodeGap: number
  titleHeight: number
}

export interface UnlinkedTrayArea {
  x: number
  y: number
  width: number
  titleHeight: number
  height: number
}

export interface UnlinkedTrayResult {
  area: UnlinkedTrayArea
  /** 卡片中心点（绝对坐标），按输入顺序行优先。 */
  centers: Array<{ x: number; y: number }>
}

/**
 * 未连线托盘：标题带 + 多行卡片，列数按 `maxWidth` 均分（至少 1 列），
 * 最后一行左对齐。没有节点时返回 `null`。
 */
export function layoutUnlinkedTray(options: UnlinkedTrayOptions): UnlinkedTrayResult | null {
  const { count, x, y, minWidth, maxWidth, nodeWidth, nodeHeight, nodeGap, titleHeight } = options
  if (count <= 0) return null

  const columns = Math.max(1, Math.floor((maxWidth + nodeGap) / (nodeWidth + nodeGap)))
  const rowCount = Math.ceil(count / columns)
  const visibleColumns = Math.min(columns, count)
  const rowWidth = visibleColumns * nodeWidth + (visibleColumns - 1) * nodeGap
  const areaWidth = Math.max(rowWidth, minWidth)
  const areaHeight = titleHeight + rowCount * nodeHeight + (rowCount - 1) * nodeGap

  const centers: Array<{ x: number; y: number }> = []
  for (let index = 0; index < count; index += 1) {
    const row = Math.floor(index / columns)
    const column = index % columns
    centers.push({
      x: x + nodeWidth / 2 + column * (nodeWidth + nodeGap),
      y: y + titleHeight + nodeHeight / 2 + row * (nodeHeight + nodeGap)
    })
  }

  return {
    area: { x, y, width: areaWidth, titleHeight, height: areaHeight },
    centers
  }
}
