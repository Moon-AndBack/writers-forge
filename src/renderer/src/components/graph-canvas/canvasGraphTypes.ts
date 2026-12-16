/**
 * CanvasGraph 对外类型：视口信息、命令式句柄与组件 props。
 * 独立成文件以控制主组件文件行数，导出名保持不变。
 */
import type { CanvasGraphLayoutMode } from './canvasGraphLayeredLayout'
import type { CanvasGraphModel } from './canvasGraphModel'

export interface CanvasGraphViewportInfo {
  x: number
  y: number
  scale: number
  width: number
  height: number
}

/** 命令式接口：搜索定位 / 外部“适应画布”按钮使用。 */
export interface CanvasGraphHandle {
  fit: () => void
  centerOn: (x: number, y: number, scale?: number) => void
  /** 将指定节点移到视口中心（不改变当前缩放，可传 scale 覆盖）。 */
  centerOnNode: (id: number, scale?: number) => void
  /** 丢弃节点拖拽位移并清会话缓存；力导向重新种子，分层重算 tidy tree。 */
  resetLayout: () => void
  getViewport: () => CanvasGraphViewportInfo
}

export interface CanvasGraphProps {
  /** 节点 / 边 / 类型 / 关系组。建议调用方用 useMemo 稳定引用。 */
  model: CanvasGraphModel
  /** 受控选中节点。 */
  selectedId?: number | null
  /** 受控折叠集合（只影响有后代的节点；节点自身保持可见）。 */
  collapsedIds?: ReadonlySet<number>
  onSelectNode?: (id: number) => void
  onToggleCollapse?: (id: number) => void
  /** 相机变化回调（含首次 fit 与每次平移 / 缩放）。 */
  onViewportChange?: (viewport: CanvasGraphViewportInfo) => void
  /** 缩放下限，默认 0.2。 */
  minScale?: number
  /** 缩放上限，默认 2.5。 */
  maxScale?: number
  /** 可访问名称；缺省取 graphCanvas.canvas.label。 */
  ariaLabel?: string
  visibleTypes?: ReadonlySet<string>
  visibleGroups?: ReadonlySet<string>
  /** 隐藏整个未连线托盘（主图只保留有边节点），默认 false。 */
  hideUnlinked?: boolean
  /** 未连线托盘标题；缺省取 `graphCanvas.unlinked.title`。 */
  unlinkedTitle?: string
  /** 未连线托盘说明；缺省取 `graphCanvas.unlinked.hint`。 */
  unlinkedHint?: string
  /** 未连线节点按类型分组；默认 true（单类型也显示组标题）。 */
  groupUnlinkedByType?: boolean
  /** 右下角缩放控件，默认显示。 */
  showControls?: boolean
  /** 边标签总开关，默认显示（低缩放下仍会自动隐藏）。 */
  showEdgeLabels?: boolean
  /** 布局模式：`force`（默认力导向）或 `layered`（确定性分层树）。 */
  layoutMode?: CanvasGraphLayoutMode
  /** 本次应用会话的拖拽位置缓存 key；省略则不缓存。 */
  positionCacheKey?: string
  className?: string
}
