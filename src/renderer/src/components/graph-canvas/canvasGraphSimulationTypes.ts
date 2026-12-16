/**
 * CanvasGraph 模拟的类型、选项解析与派生常量（纯数据，无 React / DOM）。
 */
import type { CanvasGraphNodeShape } from './canvasGraphModel'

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

export interface ResolvedSimulationOptions {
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

export interface SimNode {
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

export interface SimEdge {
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

export const PARENT_SPRING_STRENGTH = 0.03
const PARENT_SPRING_BASE = 120
const PARENT_SPRING_STEP = 10
const PARENT_SPRING_MAX = 170

export function resolveOptions(options: CanvasGraphSimulationOptions): ResolvedSimulationOptions {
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

export function nodeRadius(width: number, height: number): number {
  return Math.max(width, height) / 2
}

/** 父子边目标随直接子节点数量微调：120 → 170。 */
export function parentSpringTarget(childCount: number): number {
  const steps = Math.min(
    (PARENT_SPRING_MAX - PARENT_SPRING_BASE) / PARENT_SPRING_STEP,
    Math.max(0, childCount - 1)
  )
  return PARENT_SPRING_BASE + steps * PARENT_SPRING_STEP
}
