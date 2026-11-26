/**
 * 关系图 · 通用边几何（纯函数，无 React / DOM）。
 *
 * 从人物关系图的 `characterGraphGeometry.ts` 上提，供人物关系图与世界观四类图共用：
 * 节点坐标是卡片中心点，边从起点卡片矩形边界裁切到终点卡片矩形边界，避免直线
 * 伸进卡片内部；连线为轻微二次曲线（控制点沿法向偏移），标签锚点以曲线中点为基准
 * 再沿法向外移，箭头由裁剪后的终点朝 `to` 方向绘制。字段与旧输出逐项兼容，仅新增 `path`。
 */
export interface GraphEdgePoint {
  x: number
  y: number
}

/** 几何计算所需的最小节点矩形（坐标为中心点）。 */
export interface GraphEdgeNode {
  x: number
  y: number
  width: number
  height: number
}

/** 箭头长度 / 半宽（画布坐标，随画布缩放）。 */
const ARROW_LENGTH = 8
const ARROW_HALF_WIDTH = 3.5
/** 边标签相对曲线中点的法向偏移。 */
const LABEL_OFFSET = 10
/** 曲线控制点法向偏移：长度 6% ，夹在 [6, 18]，保证长边不过弯、短边仍有弧度。 */
const CURVE_MIN_OFFSET = 6
const CURVE_MAX_OFFSET = 18
const CURVE_LENGTH_RATIO = 0.06

/** 从节点中心朝 `toward` 方向射出，取与节点矩形的交点。 */
function clipToNode(node: GraphEdgeNode, toward: GraphEdgePoint): GraphEdgePoint {
  const dx = toward.x - node.x
  const dy = toward.y - node.y
  if (dx === 0 && dy === 0) return { x: node.x, y: node.y }

  const halfWidth = node.width / 2
  const halfHeight = node.height / 2
  const scale = Math.min(
    dx === 0 ? Number.POSITIVE_INFINITY : halfWidth / Math.abs(dx),
    dy === 0 ? Number.POSITIVE_INFINITY : halfHeight / Math.abs(dy)
  )
  return { x: node.x + dx * scale, y: node.y + dy * scale }
}

export interface GraphEdgeGeometry {
  /** 起点卡片边界上的连接点。 */
  start: GraphEdgePoint
  /** 终点卡片边界上的连接点（箭头尖端）。 */
  end: GraphEdgePoint
  /** 标签锚点（曲线中点 + 法向偏移）。 */
  label: GraphEdgePoint
  /** 二次贝塞尔曲线路径（`M start Q control end`）。 */
  path: string
  /** 有向边的箭头三角形路径；无向边为空串。 */
  arrowPath: string
}

/**
 * 计算一条边的可绘制几何。
 *
 * 无向边只返回曲线 / 箭头（无）与标签点；有向边额外返回箭头路径，箭头尖端贴在 `to`
 * 卡片边界。曲线控制点沿起点→终点方向的法向偏移，同一方向输入始终向同侧弯曲。
 */
export function buildGraphEdgeGeometry(
  from: GraphEdgeNode,
  to: GraphEdgeNode,
  undirected: boolean
): GraphEdgeGeometry {
  const start = clipToNode(from, to)
  const end = clipToNode(to, from)
  const dx = end.x - start.x
  const dy = end.y - start.y
  const length = Math.hypot(dx, dy)

  if (length === 0) {
    const point = { x: start.x, y: start.y }
    return { start, end, label: point, path: `M ${start.x} ${start.y}`, arrowPath: '' }
  }

  const unitX = dx / length
  const unitY = dy / length
  const normalX = -unitY
  const normalY = unitX
  const curveOffset = Math.min(
    CURVE_MAX_OFFSET,
    Math.max(CURVE_MIN_OFFSET, length * CURVE_LENGTH_RATIO)
  )
  const midX = (start.x + end.x) / 2
  const midY = (start.y + end.y) / 2
  const control = {
    x: midX + normalX * curveOffset,
    y: midY + normalY * curveOffset
  }
  // 二次贝塞尔 t=0.5：曲线中点；标签再沿法向外移，避免压在线上。
  const curveMid = {
    x: (start.x + 2 * control.x + end.x) / 4,
    y: (start.y + 2 * control.y + end.y) / 4
  }
  const label = {
    x: curveMid.x + normalX * LABEL_OFFSET,
    y: curveMid.y + normalY * LABEL_OFFSET
  }
  const path = `M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`

  if (undirected) return { start, end, label, path, arrowPath: '' }

  const baseX = end.x - unitX * ARROW_LENGTH
  const baseY = end.y - unitY * ARROW_LENGTH
  const perpX = -unitY * ARROW_HALF_WIDTH
  const perpY = unitX * ARROW_HALF_WIDTH
  const arrowPath = [
    `M ${end.x} ${end.y}`,
    `L ${baseX + perpX} ${baseY + perpY}`,
    `L ${baseX - perpX} ${baseY - perpY}`,
    'Z'
  ].join(' ')

  return { start, end, label, path, arrowPath }
}
