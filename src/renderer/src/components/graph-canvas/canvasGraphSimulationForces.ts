/**
 * CanvasGraph 力导向模拟的力计算与积分（纯函数，无 React / DOM）。
 */
import { separateCanvasGraphNodePairs } from './canvasGraphSimulationCollision'
import {
  PARENT_SPRING_STRENGTH,
  type ResolvedSimulationOptions,
  type SimEdge,
  type SimNode
} from './canvasGraphSimulationTypes'

/** 应用一步斥力 / 弹簧 / 向心 / 阻尼 / 限速积分，并在积分后做碰撞分离。 */
export function applyCanvasGraphSimulationForces(
  nodes: readonly SimNode[],
  edges: readonly SimEdge[],
  nodeMap: ReadonlyMap<number, SimNode>,
  options: ResolvedSimulationOptions,
  alpha: number
): void {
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
    const a = nodeMap.get(edge.from)
    const b = nodeMap.get(edge.to)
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
    node.vx = (node.vx + node.fx * alpha) * options.damping
    node.vy = (node.vy + node.fy * alpha) * options.damping
    const speed = Math.hypot(node.vx, node.vy)
    if (speed > options.velocityLimit) {
      node.vx = (node.vx / speed) * options.velocityLimit
      node.vy = (node.vy / speed) * options.velocityLimit
    }
    node.x += node.vx
    node.y += node.vy
  }

  // 防重叠：位置修正放在积分之后，避免斥力与碰撞力互相放大。
  separateCanvasGraphNodePairs(nodes, options.collisionPadding)
}
