/**
 * CanvasGraph 力导向模拟：父节点优先径向簇种子 + 斥力 / 弹簧 / 向心 / 阻尼 / 防重叠。
 *
 * 策略：
 * - 种子确定性：根节点按类型容量环铺开，子节点围绕可见父节点成簇；
 *   无 parentId 的平铺图按邻接顺序排环（见 `canvasGraphLayoutSeed`）；
 * - 已有节点在折叠 / 过滤 / 展开后保留当前位置，只有新节点重新播种，随后统一
 *   reheat；`sync()` 内同步预热固定步数（36）保证首帧布局稳定可复现；
 * - 父子边使用更短目标与更强弹簧，普通边沿用共享参数；
 * - 防重叠：圆形节点保持圆碰撞，圆角矩形 / 六边形 / 物品按 AABB 最小平移向量推开；
 * - fixed 节点（未连线托盘）跳过全部力与碰撞，坐标由 `setFixedPositions()` 写入，
 *   `getMainBounds()` 只统计非 fixed；pinned（拖拽过）跳过施力 / 向心 / 积分，
 *   坐标只由 `moveNode()` 写入且碰撞不可移动；`sync()` 保留标记，`clearPins()` / `reset()` 复位；
 * - 之后由 `useCanvasGraphSimulation` 用 rAF 逐步冷却，alpha 低于阈值即停止，
 *   避免持续满载；拖拽结束可 `reheat()` 让周围节点收敛。
 */
import type { CanvasGraphEdge } from './canvasGraphModel'
import { computeCanvasGraphSeedPositions } from './canvasGraphLayoutSeed'
import {
  computeCanvasGraphNodeBounds,
  separateCanvasGraphNodePairs
} from './canvasGraphSimulationCollision'
import { applyCanvasGraphSimulationForces } from './canvasGraphSimulationForces'
import type { CanvasGraphBounds, CanvasGraphPoint } from './canvasGraphGeometry'
import type {
  CanvasGraphSimulationNode,
  CanvasGraphSimulationOptions,
  ResolvedSimulationOptions,
  SimNode,
  SimEdge
} from './canvasGraphSimulationTypes'
import { nodeRadius, parentSpringTarget, resolveOptions } from './canvasGraphSimulationTypes'

export type {
  CanvasGraphSimulationNode,
  CanvasGraphSimulationOptions
} from './canvasGraphSimulationTypes'
export { toSimulationNodes } from './canvasGraphSimulationInput'

/**
 * 力导向模拟器（非 React）。节点位置以世界坐标中心点表示；画布相机 / DPR 由
 * 渲染层处理。一个实例可反复 `sync()`，未变化的节点保留坐标与速度。
 */
export class CanvasGraphForceSimulation {
  private readonly options: ResolvedSimulationOptions
  private nodeMap = new Map<number, SimNode>()
  private nodes: SimNode[] = []
  private edges: SimEdge[] = []
  private positions = new Map<number, CanvasGraphPoint>()
  private alpha = 0
  private fixedIds: ReadonlySet<number> = new Set<number>()
  private definitionNodes: CanvasGraphSimulationNode[] = []
  private definitionEdges: readonly CanvasGraphEdge[] = []

  constructor(
    nodes: readonly CanvasGraphSimulationNode[],
    edges: readonly CanvasGraphEdge[],
    options: CanvasGraphSimulationOptions = {}
  ) {
    this.options = resolveOptions(options)
    this.fixedIds = options.fixedIds ?? this.fixedIds
    this.sync(nodes, edges)
  }

  /** 用新的可见节点 / 边同步模拟器；新节点按父节点簇或类型容量环播种。 */
  sync(
    nodes: readonly CanvasGraphSimulationNode[],
    edges: readonly CanvasGraphEdge[],
    fixedIds: ReadonlySet<number> = this.fixedIds
  ): void {
    this.fixedIds = fixedIds
    this.definitionNodes = nodes.map((node) => ({ ...node }))
    this.definitionEdges = edges
    const existingPositions = new Map<number, CanvasGraphPoint>()
    for (const [id, node] of this.nodeMap) {
      existingPositions.set(id, { x: node.x, y: node.y })
    }

    const nextMap = new Map<number, SimNode>()
    const nextOrder: SimNode[] = []

    for (const definition of nodes) {
      const existing = this.nodeMap.get(definition.id)
      if (existing !== undefined) {
        existing.type = definition.type
        existing.parentId = definition.parentId ?? null
        existing.shape = definition.shape
        existing.width = definition.width
        existing.height = definition.height
        existing.radius = nodeRadius(definition.width, definition.height)
        existing.fixed = this.fixedIds.has(existing.id)
        nextMap.set(existing.id, existing)
        nextOrder.push(existing)
        continue
      }

      const node: SimNode = {
        id: definition.id,
        type: definition.type,
        parentId: definition.parentId ?? null,
        shape: definition.shape,
        width: definition.width,
        height: definition.height,
        radius: nodeRadius(definition.width, definition.height),
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        fx: 0,
        fy: 0,
        fixed: this.fixedIds.has(definition.id),
        pinned: false
      }
      nextMap.set(node.id, node)
      nextOrder.push(node)
    }

    // 主图只播种 linked 节点：fixed 孤立节点不占环位、不参与父簇半径计算。
    const seedNodes = nextOrder.filter((node) => !node.fixed)
    const seedNodeIds = new Set(seedNodes.map((node) => node.id))
    const seedEdges = edges.filter((edge) => seedNodeIds.has(edge.from) && seedNodeIds.has(edge.to))
    // 父链先于子节点、根节点按类型容量环；已有节点坐标原样保留。
    const seeded = computeCanvasGraphSeedPositions(seedNodes, seedEdges, existingPositions)
    for (const node of nextOrder) {
      if (node.fixed || node.pinned) continue
      const point = seeded.get(node.id)
      if (point === undefined) continue
      node.x = point.x
      node.y = point.y
    }

    const childCountByParent = new Map<number, number>()
    for (const node of nextOrder) {
      if (node.parentId === null || !nextMap.has(node.parentId)) continue
      childCountByParent.set(node.parentId, (childCountByParent.get(node.parentId) ?? 0) + 1)
    }

    this.nodeMap = nextMap
    this.nodes = nextOrder
    this.edges = []
    for (const edge of edges) {
      const from = nextMap.get(edge.from)
      const to = nextMap.get(edge.to)
      if (from === undefined || to === undefined) continue
      let parentTarget: number | null = null
      if (from.parentId === to.id) {
        parentTarget = parentSpringTarget(childCountByParent.get(from.id) ?? 1)
      } else if (to.parentId === from.id) {
        parentTarget = parentSpringTarget(childCountByParent.get(to.id) ?? 1)
      }
      this.edges.push({ from: edge.from, to: edge.to, parentTarget })
    }

    const positions = new Map<number, CanvasGraphPoint>()
    for (const node of nextOrder) positions.set(node.id, { x: node.x, y: node.y })
    this.positions = positions

    this.alpha = Math.max(this.alpha, 0.9)
    this.step(this.options.warmupSteps)
  }

  /** 推进模拟；返回是否仍需继续（alpha 高于停止阈值）。 */
  step(steps = 1): boolean {
    if (this.nodes.length === 0) {
      this.alpha = 0
      return false
    }
    for (let index = 0; index < steps; index += 1) {
      if (this.alpha <= this.options.alphaMin) break
      applyCanvasGraphSimulationForces(
        this.nodes,
        this.edges,
        this.nodeMap,
        this.options,
        this.alpha
      )
      this.alpha *= this.options.alphaDecay
    }
    this.syncPositions()
    return this.alpha > this.options.alphaMin
  }

  getPositions(): ReadonlyMap<number, CanvasGraphPoint> {
    return this.positions
  }

  /** 全部节点包围盒（含 fixed 托盘节点）。 */
  getBounds(): CanvasGraphBounds | null {
    return computeCanvasGraphNodeBounds(this.nodes, true)
  }

  /** 主图包围盒：排除 fixed 托盘节点，供托盘定位与主图 fit 使用。 */
  getMainBounds(): CanvasGraphBounds | null {
    return computeCanvasGraphNodeBounds(this.nodes, false)
  }

  /** 写入 fixed 节点坐标（托盘布局结果）；非 fixed 节点忽略。 */
  setFixedPositions(positions: ReadonlyMap<number, CanvasGraphPoint>): void {
    for (const [id, point] of positions) {
      const node = this.nodeMap.get(id)
      if (node === undefined || !node.fixed) continue
      node.x = point.x
      node.y = point.y
      node.vx = 0
      node.vy = 0
    }
    this.syncPositions()
  }

  /** 拖拽节点：直接改写坐标、清零速度并 pin，后续布局不再把它拉回。 */
  moveNode(id: number, x: number, y: number): void {
    const node = this.nodeMap.get(id)
    if (node === undefined || node.fixed) return
    node.pinned = true
    node.x = x
    node.y = y
    node.vx = 0
    node.vy = 0
    const point = this.positions.get(id)
    if (point !== undefined) {
      point.x = x
      point.y = y
    }
  }

  /** 重新加热；默认 0.55，用于拖拽结束或手动重排。 */
  reheat(alpha = 0.55): void {
    this.alpha = Math.max(this.alpha, alpha)
  }

  clearPins(): void {
    for (const node of this.nodes) {
      node.pinned = false
      node.vx = 0
      node.vy = 0
    }
  }
  reset(): void {
    this.clearPins()
    this.nodeMap.clear()
    this.positions.clear()
    this.sync(this.definitionNodes, this.definitionEdges, this.fixedIds)
  }

  /** 应用布局后避让得到的坐标：清零速度，避免微调位移叠加旧动量；pinned 保持原位。 */
  applyPositions(positions: ReadonlyMap<number, CanvasGraphPoint>): void {
    for (const node of this.nodes) {
      if (node.fixed || node.pinned) continue
      const point = positions.get(node.id)
      if (point === undefined) continue
      node.x = point.x
      node.y = point.y
      node.vx = 0
      node.vy = 0
    }
    this.syncPositions()
  }

  /** 重跑一次节点碰撞分离（供布局后避让复用），并同步位置表。 */
  separateOverlaps(): void {
    separateCanvasGraphNodePairs(this.nodes, this.options.collisionPadding)
    this.syncPositions()
  }

  /** 固定当前位置并停止模拟（分层布局使用；之后仍可拖拽单节点）。 */
  freeze(): void {
    this.alpha = 0
    this.syncPositions()
  }

  isActive(): boolean {
    return this.alpha > this.options.alphaMin
  }

  private syncPositions(): void {
    for (const node of this.nodes) {
      const point = this.positions.get(node.id)
      if (point === undefined) this.positions.set(node.id, { x: node.x, y: node.y })
      else {
        point.x = node.x
        point.y = node.y
      }
    }
  }
}
