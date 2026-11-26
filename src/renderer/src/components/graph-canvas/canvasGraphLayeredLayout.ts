/**
 * CanvasGraph 分层布局：按 `parentId` / `hierarchy` 边构建确定性 tidy tree，
 * 根节点在上、子级逐层向下，父节点居中于子节点；同一层不重叠，根之间留间距。
 *
 * 口径：
 * - `parentId` 优先，缺失时用 `hierarchy` 边（`from → to`，to 挂到 from）补父；
 * - 角色成员等 `belonging` 节点由适配器写入 `parentId`，因此自然作为所属势力的叶子；
 * - 父子链成环时按输入顺序断开回边（最后访问的节点断开父链），不会死循环；
 * - 纯确定性：同一节点 / 边 / 尺寸输入总产生同一坐标，不依赖随机数或力导向。
 */
import type { CanvasGraphEdge } from './canvasGraphModel'
import type { CanvasGraphPoint } from './canvasGraphGeometry'

/** 布局模式：`force` 为共享力导向，`layered` 为确定性分层树。 */
export type CanvasGraphLayoutMode = 'force' | 'layered'

/** 分层布局输入节点：尺寸由主题视觉层解析后传入。 */
export interface CanvasGraphLayeredNode {
  id: number
  parentId?: number | null
  width: number
  height: number
}

export interface CanvasGraphLayeredLayoutOptions {
  /** 同一父节点下相邻子树的最小水平间距。 */
  siblingGap?: number
  /** 不同根节点之间的水平间距。 */
  rootGap?: number
  /** 相邻层中心线的垂直间距。 */
  levelGap?: number
}

type ResolvedLayoutOptions = Required<CanvasGraphLayeredLayoutOptions>

const DEFAULT_OPTIONS: ResolvedLayoutOptions = {
  siblingGap: 36,
  rootGap: 96,
  levelGap: 120
}

/** 仅该关系组的方向边可作为 `parentId` 缺失时的层级兜底。 */
const HIERARCHY_GROUP = 'hierarchy'

function resolveOptions(options: CanvasGraphLayeredLayoutOptions): ResolvedLayoutOptions {
  return {
    siblingGap: options.siblingGap ?? DEFAULT_OPTIONS.siblingGap,
    rootGap: options.rootGap ?? DEFAULT_OPTIONS.rootGap,
    levelGap: options.levelGap ?? DEFAULT_OPTIONS.levelGap
  }
}

/** 解析父子关系：节点字段优先，层级边只补缺失项。 */
function buildParentById(
  nodes: readonly CanvasGraphLayeredNode[],
  edges: readonly CanvasGraphEdge[]
): Map<number, number> {
  const nodeById = new Map<number, CanvasGraphLayeredNode>()
  for (const node of nodes) nodeById.set(node.id, node)

  const parentById = new Map<number, number>()
  for (const node of nodes) {
    const parentId = node.parentId
    if (parentId === undefined || parentId === null) continue
    if (parentId === node.id || !nodeById.has(parentId)) continue
    parentById.set(node.id, parentId)
  }

  for (const edge of edges) {
    if (edge.group !== HIERARCHY_GROUP) continue
    if (edge.from === edge.to) continue
    if (!nodeById.has(edge.from) || !nodeById.has(edge.to)) continue
    if (parentById.has(edge.to)) continue
    parentById.set(edge.to, edge.from)
  }
  return parentById
}

/**
 * 断开父子环：沿父链 DFS，发现父节点仍在当前栈中时删掉当前节点的父边。
 * 输入顺序固定，因此断开哪条回边也固定。
 */
function breakParentCycles(
  nodes: readonly CanvasGraphLayeredNode[],
  parentById: Map<number, number>
): void {
  const VISITING = 1
  const DONE = 2
  const state = new Map<number, number>()

  const visit = (id: number): void => {
    if (state.get(id) === DONE) return
    state.set(id, VISITING)
    const parentId = parentById.get(id)
    if (parentId !== undefined) {
      if (state.get(parentId) === VISITING) parentById.delete(id)
      else visit(parentId)
    }
    state.set(id, DONE)
  }

  for (const node of nodes) visit(node.id)
}

/** 按节点输入顺序构建子节点表（层级内顺序稳定）。 */
function buildChildrenByParent(
  nodes: readonly CanvasGraphLayeredNode[],
  parentById: ReadonlyMap<number, number>
): Map<number, CanvasGraphLayeredNode[]> {
  const childrenByParent = new Map<number, CanvasGraphLayeredNode[]>()
  for (const node of nodes) {
    const parentId = parentById.get(node.id)
    if (parentId === undefined) continue
    const siblings = childrenByParent.get(parentId)
    if (siblings === undefined) childrenByParent.set(parentId, [node])
    else siblings.push(node)
  }
  return childrenByParent
}

/**
 * 计算分层坐标。y 按深度固定间距；x 先自底向上量子树宽度，再自顶向下摆放，
 * 父节点取首末子节点中心的中点。整棵树以 x = 0 居中，便于首次 fit 取景。
 */
export function computeCanvasGraphLayeredPositions(
  nodes: readonly CanvasGraphLayeredNode[],
  edges: readonly CanvasGraphEdge[],
  options: CanvasGraphLayeredLayoutOptions = {}
): Map<number, CanvasGraphPoint> {
  const positions = new Map<number, CanvasGraphPoint>()
  if (nodes.length === 0) return positions

  const { siblingGap, rootGap, levelGap } = resolveOptions(options)
  const parentById = buildParentById(nodes, edges)
  breakParentCycles(nodes, parentById)
  const childrenByParent = buildChildrenByParent(nodes, parentById)

  const subtreeWidths = new Map<number, number>()

  const measureSubtree = (node: CanvasGraphLayeredNode): number => {
    const cached = subtreeWidths.get(node.id)
    if (cached !== undefined) return cached
    const children = childrenByParent.get(node.id) ?? []
    let width = node.width
    if (children.length > 0) {
      let childrenWidth = 0
      for (let index = 0; index < children.length; index += 1) {
        if (index > 0) childrenWidth += siblingGap
        childrenWidth += measureSubtree(children[index])
      }
      width = Math.max(width, childrenWidth)
    }
    subtreeWidths.set(node.id, width)
    return width
  }

  const centerById = new Map<number, number>()
  const placeSubtree = (node: CanvasGraphLayeredNode, left: number, depth: number): void => {
    const width = subtreeWidths.get(node.id) ?? node.width
    const children = childrenByParent.get(node.id) ?? []
    let centerX = left + width / 2

    if (children.length > 0) {
      let childrenWidth = 0
      for (let index = 0; index < children.length; index += 1) {
        if (index > 0) childrenWidth += siblingGap
        childrenWidth += subtreeWidths.get(children[index].id) ?? children[index].width
      }
      let cursor = left + (width - childrenWidth) / 2
      let firstCenter = 0
      let lastCenter = 0
      for (let index = 0; index < children.length; index += 1) {
        const child = children[index]
        placeSubtree(child, cursor, depth + 1)
        const childCenter = centerById.get(child.id) ?? cursor
        if (index === 0) firstCenter = childCenter
        lastCenter = childCenter
        cursor += (subtreeWidths.get(child.id) ?? child.width) + siblingGap
      }
      centerX = (firstCenter + lastCenter) / 2
      // 极端的单侧宽子树可能把父中心推到子树边缘；半宽夹取避免越界压到相邻子树。
      const halfWidth = node.width / 2
      centerX = Math.min(left + width - halfWidth, Math.max(left + halfWidth, centerX))
    }

    centerById.set(node.id, centerX)
    positions.set(node.id, { x: centerX, y: depth * levelGap })
  }

  const roots = nodes.filter((node) => !parentById.has(node.id))
  let totalRootWidth = 0
  for (let index = 0; index < roots.length; index += 1) {
    if (index > 0) totalRootWidth += rootGap
    totalRootWidth += measureSubtree(roots[index])
  }

  let cursor = -totalRootWidth / 2
  for (const root of roots) {
    placeSubtree(root, cursor, 0)
    cursor += measureSubtree(root) + rootGap
  }

  return positions
}
