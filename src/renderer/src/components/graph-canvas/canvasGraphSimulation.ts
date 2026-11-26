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
import type { CanvasGraphEdge, CanvasGraphNodeShape } from './canvasGraphModel'
import { computeCanvasGraphSeedPositions } from './canvasGraphLayoutSeed'
import {
  computeCanvasGraphNodeBounds,
  separateCanvasGraphNodePairs
} from './canvasGraphSimulationCollision'
import type {
  CanvasGraphNodeVisual,
  CanvasGraphPoint,
  CanvasGraphBounds
} from './canvasGraphGeometry'

export interface CanvasGraphSimulationNode {
  id: number
  type: string
  parentId?: number | null
  shape: CanvasGraphNodeShape
  width: number
  height: number
}

export interface CanvasGraphSimulationOptions {
  /** 斥力强度（加速度系数）。 */
  repulsion?: number
  /** 弹簧强度。 */
  springStrength?: number
  /** 边的基础目标长度（世界坐标）。 */
  springLength?: number
  /** 向心系数。 */
  gravity?: number
  /** 速度阻尼（0–1）。 */
  damping?: number
  /** 防重叠额外间距。 */
  collisionPadding?: number
  /** 单步速度上限。 */
  velocityLimit?: number
  /** alpha 冷却系数。 */
  alphaDecay?: number
  /** 停止阈值。 */
  alphaMin?: number
  /** `sync()` 后的同步预热步数。 */
  warmupSteps?: number
  /** 固定节点 id：不参与力 / 积分 / 碰撞，坐标由托盘布局写入。 */
  fixedIds?: ReadonlySet<number>
}

interface ResolvedSimulationOptions {
  repulsion: number
  springStrength: number
  springLength: number
  gravity: number
  damping: number
  collisionPadding: number
  velocityLimit: number
  alphaDecay: number
  alphaMin: number
  warmupSteps: number
}

interface SimNode {
  id: number
  type: string
  parentId: number | null
  shape: CanvasGraphNodeShape
  width: number
  height: number
  radius: number
  x: number
  y: number
  vx: number
  vy: number
  fx: number
  fy: number
  fixed: boolean
  pinned: boolean
}

interface SimEdge {
  from: number
  to: number
  /** 父子边的中心目标距离；null 表示普通关系边。 */
  parentTarget: number | null
}

const DEFAULT_OPTIONS: ResolvedSimulationOptions = {
  // 三图共用：斥力 / 碰撞间距 / 弹簧目标分别上调约 19% / 23% / 7%，让节点与边
  // 更疏朗，减少密集图上的连线交叉、边-节点穿越与标签争位。
  repulsion: 10000,
  springStrength: 0.018,
  springLength: 210,
  gravity: 0.0011,
  damping: 0.82,
  collisionPadding: 32,
  velocityLimit: 24,
  alphaDecay: 0.94,
  alphaMin: 0.018,
  warmupSteps: 36
}

const PARENT_SPRING_STRENGTH = 0.03
const PARENT_SPRING_BASE = 120
const PARENT_SPRING_STEP = 10
const PARENT_SPRING_MAX = 170

function resolveOptions(options: CanvasGraphSimulationOptions): ResolvedSimulationOptions {
  return {
    repulsion: options.repulsion ?? DEFAULT_OPTIONS.repulsion,
    springStrength: options.springStrength ?? DEFAULT_OPTIONS.springStrength,
    springLength: options.springLength ?? DEFAULT_OPTIONS.springLength,
    gravity: options.gravity ?? DEFAULT_OPTIONS.gravity,
    damping: options.damping ?? DEFAULT_OPTIONS.damping,
    collisionPadding: options.collisionPadding ?? DEFAULT_OPTIONS.collisionPadding,
    velocityLimit: options.velocityLimit ?? DEFAULT_OPTIONS.velocityLimit,
    alphaDecay: options.alphaDecay ?? DEFAULT_OPTIONS.alphaDecay,
    alphaMin: options.alphaMin ?? DEFAULT_OPTIONS.alphaMin,
    warmupSteps: options.warmupSteps ?? DEFAULT_OPTIONS.warmupSteps
  }
}

function nodeRadius(width: number, height: number): number {
  return Math.max(width, height) / 2
}

/** 父子边目标随直接子节点数量微调：120 → 170。 */
function parentSpringTarget(childCount: number): number {
  const steps = Math.min(
    (PARENT_SPRING_MAX - PARENT_SPRING_BASE) / PARENT_SPRING_STEP,
    Math.max(0, childCount - 1)
  )
  return PARENT_SPRING_BASE + steps * PARENT_SPRING_STEP
}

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
      this.applyForces()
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
    this.separateCollisions()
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

  private applyForces(): void {
    const { nodes, edges, options } = this
    for (const node of nodes) {
      node.fx = 0
      node.fy = 0
    }

    for (let first = 0; first < nodes.length; first += 1) {
      const a = nodes[first]
      if (a.fixed) continue
      for (let second = first + 1; second < nodes.length; second += 1) {
        const b = nodes[second]
        if (b.fixed || (a.pinned && b.pinned)) continue
        let dx = b.x - a.x
        let dy = b.y - a.y
        if (Math.abs(dx) + Math.abs(dy) < 0.0001) {
          const angle = ((a.id * 31 + b.id * 17) % 360) * (Math.PI / 180)
          dx = Math.cos(angle) * 0.5
          dy = Math.sin(angle) * 0.5
        }
        const distance = Math.hypot(dx, dy)
        if (distance < 0.0001) continue
        const magnitude = Math.min(3, options.repulsion / Math.max(distance * distance, 2500))
        const forceX = (dx / distance) * magnitude
        const forceY = (dy / distance) * magnitude
        if (!a.pinned) {
          a.fx -= forceX
          a.fy -= forceY
        }
        if (!b.pinned) {
          b.fx += forceX
          b.fy += forceY
        }
      }
    }

    for (const edge of edges) {
      const a = this.nodeMap.get(edge.from)
      const b = this.nodeMap.get(edge.to)
      if (a === undefined || b === undefined) continue
      if (a.fixed || b.fixed || (a.pinned && b.pinned)) continue
      const dx = b.x - a.x
      const dy = b.y - a.y
      const distance = Math.hypot(dx, dy)
      if (distance < 0.0001) continue
      const target =
        edge.parentTarget !== null
          ? edge.parentTarget
          : options.springLength + (a.radius + b.radius) * 0.2
      const strength = edge.parentTarget !== null ? PARENT_SPRING_STRENGTH : options.springStrength
      const spring = (distance - target) * strength
      const forceX = (dx / distance) * spring
      const forceY = (dy / distance) * spring
      if (!a.pinned) {
        a.fx += forceX
        a.fy += forceY
      }
      if (!b.pinned) {
        b.fx -= forceX
        b.fy -= forceY
      }
    }

    for (const node of nodes) {
      if (node.fixed || node.pinned) continue
      node.fx -= node.x * options.gravity
      node.fy -= node.y * options.gravity
      node.vx = (node.vx + node.fx * this.alpha) * options.damping
      node.vy = (node.vy + node.fy * this.alpha) * options.damping
      const speed = Math.hypot(node.vx, node.vy)
      if (speed > options.velocityLimit) {
        node.vx = (node.vx / speed) * options.velocityLimit
        node.vy = (node.vy / speed) * options.velocityLimit
      }
      node.x += node.vx
      node.y += node.vy
    }

    this.separateCollisions()
  }

  /** 防重叠：位置修正放在积分之后，避免斥力与碰撞力互相放大。 */
  private separateCollisions(): void {
    separateCanvasGraphNodePairs(this.nodes, this.options.collisionPadding)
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

/** 由节点定义与主题尺寸构建模拟输入（供 hook 复用）。 */
export function toSimulationNodes(
  nodes: readonly {
    id: number
    type: string
    parentId?: number | null
  }[],
  visuals: ReadonlyMap<number, CanvasGraphNodeVisual | undefined>
): CanvasGraphSimulationNode[] {
  const result: CanvasGraphSimulationNode[] = []
  for (const node of nodes) {
    const visual = visuals.get(node.id)
    if (visual === undefined) continue
    result.push({
      id: node.id,
      type: node.type,
      parentId: node.parentId,
      shape: visual.shape,
      width: visual.width,
      height: visual.height
    })
  }
  return result
}
