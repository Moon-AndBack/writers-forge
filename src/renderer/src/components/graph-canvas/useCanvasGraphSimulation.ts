/**
 * CanvasGraph 模拟 hook：把可见节点 / 边同步进 `CanvasGraphForceSimulation`，
 * 用 rAF 逐步冷却并按帧通知调用方重绘；模型 / 折叠 / 显隐变化时以布局签名判断，
 * 仅在真正变化时 sync + reheat，避免相机 / 交互重渲染反复打散布局。
 *
 * 每次 sync 的同步 warmup 之后、自增 layoutVersion（首次 fit 依据）之前跑边-节点
 * 避让：首轮布局 3 轮，折叠 / 筛选等后续布局 1 轮；用户拖拽过的节点按 pin 保持原位。
 *
 * 拖拽位置写入 `pinnedPositionsRef` 并 pin 模拟节点；之后布局变化只对可见节点重放
 * 保存坐标，不再被力 / 避边 / 分层拉回。`initialPinnedPositions` 是挂载时的会话
 * 缓存，key 变化时替换；`resetLayout()` 清 pin / 位置表并重算。
 *
 * `layoutMode='layered'` 时改走确定性 tidy tree：每次可见集变化直接写入分层坐标并
 * 冻结模拟，不跑边-节点避让；pinned 节点跳过写入，`resetLayout()` 清 pin 后重排。
 *
 * fixedIds（未连线托盘节点）只随 `sync()` 进入模拟器，不参与避边 / 分层播种；
 * `onLayout` 在布局写入后触发，`onSettled` 在力导向冷却结束时触发一次。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MutableRefObject } from 'react'
import type { CanvasGraphEdge, CanvasGraphNode } from './canvasGraphModel'
import type { CanvasGraphNodeVisual, CanvasGraphPoint } from './canvasGraphGeometry'
import { CanvasGraphForceSimulation, toSimulationNodes } from './canvasGraphSimulation'
import { runCanvasGraphEdgeClearance } from './canvasGraphEdgeClearance'
import { computeCanvasGraphLayeredPositions } from './canvasGraphLayeredLayout'
import type { CanvasGraphLayoutMode } from './canvasGraphLayeredLayout'

export interface CanvasGraphSimulationHookOptions {
  nodes: readonly CanvasGraphNode[]
  edges: readonly CanvasGraphEdge[]
  visuals: ReadonlyMap<number, CanvasGraphNodeVisual>
  /** 模型内全部后代数（含隐藏）；用于边-节点避让的 hub 保护。 */
  descendantCounts?: ReadonlyMap<number, number>
  /** 布局模式；缺省 `force`。 */
  layoutMode?: CanvasGraphLayoutMode
  /** 未连线托盘节点：fixed，不参与主图模拟 / 分层 / 避边。 */
  fixedIds?: ReadonlySet<number>
  /** 挂载 / 缓存 key 变化时恢复的拖拽位置（本次会话缓存）。 */
  initialPinnedPositions?: ReadonlyMap<number, CanvasGraphPoint>
  /** 每推进一帧后调用；用于按帧重绘。 */
  onFrame: () => void
  /** 布局写入模拟器后调用（托盘可在此时读取主图包围盒）。 */
  onLayout?: () => void
  /** 力导向模拟冷却结束时调用一次。 */
  onSettled?: () => void
}

export interface CanvasGraphSimulationHookApi {
  simulationRef: MutableRefObject<CanvasGraphForceSimulation | null>
  /** 每次可见布局变化后自增；供调用方在首帧执行 fit。 */
  layoutVersion: number
  moveNode: (id: number, x: number, y: number) => void
  reheat: (alpha?: number) => void
  /** 丢弃拖拽位移：分层模式重算 tidy tree，力导向模式重新加热。 */
  resetLayout: () => void
}

const EMPTY_FIXED_IDS: ReadonlySet<number> = new Set<number>()

function createLayoutKey(
  nodes: readonly CanvasGraphNode[],
  edges: readonly CanvasGraphEdge[],
  visuals: ReadonlyMap<number, CanvasGraphNodeVisual>,
  fixedIds: ReadonlySet<number>
): string {
  const fixedPart = [...fixedIds].sort((left, right) => left - right).join(',')
  const nodePart = nodes
    .map((node) => {
      const visual = visuals.get(node.id)
      return `${node.id}:${node.type}:${node.parentId ?? ''}:${visual?.shape ?? ''}:${
        visual?.width ?? 0
      }x${visual?.height ?? 0}`
    })
    .join('|')
  const edgePart = edges
    .map((edge) => `${edge.id}:${edge.from}:${edge.to}:${edge.group ?? ''}`)
    .join('|')
  return `${nodePart}#${edgePart}#${fixedPart}`
}

export function useCanvasGraphSimulation({
  nodes,
  edges,
  visuals,
  descendantCounts,
  layoutMode = 'force',
  fixedIds,
  initialPinnedPositions,
  onFrame,
  onLayout,
  onSettled
}: CanvasGraphSimulationHookOptions): CanvasGraphSimulationHookApi {
  const simulationRef = useRef<CanvasGraphForceSimulation | null>(null)
  const [layoutVersion, setLayoutVersion] = useState(0)
  const lastLayoutKeyRef = useRef<string>('')
  const loopRef = useRef<() => void>(() => {})
  const frameRef = useRef(0)
  const wasActiveRef = useRef(false)
  const onLayoutRef = useRef(onLayout)
  const onSettledRef = useRef(onSettled)
  /** 用户拖拽过的节点：后续布局变化时不再被边-节点避让 / 分层推走。 */
  const pinnedIdsRef = useRef<Set<number>>(new Set())
  const pinnedPositionsRef = useRef<Map<number, CanvasGraphPoint>>(new Map())
  /** 已应用的挂载缓存引用；key 变化（而非每次布局）才替换位置表。 */
  const appliedInitialRef = useRef<ReadonlyMap<number, CanvasGraphPoint> | undefined>(undefined)

  useEffect(() => {
    onLayoutRef.current = onLayout
    onSettledRef.current = onSettled
  }, [onLayout, onSettled])

  // rAF 循环：每帧推进一次模拟并重绘；alpha 冷却后自动停止，reheat 可再次启动。
  useEffect(() => {
    let disposed = false

    const tick = (): void => {
      frameRef.current = 0
      if (disposed) return
      const simulation = simulationRef.current
      if (simulation === null) return
      const active = simulation.step(1)
      onFrame()
      if (active && !disposed) {
        frameRef.current = requestAnimationFrame(tick)
        return
      }
      if (wasActiveRef.current) {
        wasActiveRef.current = false
        onSettledRef.current?.()
      }
    }

    loopRef.current = (): void => {
      if (disposed || frameRef.current !== 0) return
      wasActiveRef.current = true
      frameRef.current = requestAnimationFrame(tick)
    }

    return () => {
      disposed = true
      loopRef.current = () => {}
      if (frameRef.current !== 0) {
        cancelAnimationFrame(frameRef.current)
        frameRef.current = 0
      }
    }
  }, [onFrame])

  const fixed = fixedIds ?? EMPTY_FIXED_IDS
  const layoutKey = useMemo(
    () => `${layoutMode}#${createLayoutKey(nodes, edges, visuals, fixed)}`,
    [edges, fixed, layoutMode, nodes, visuals]
  )

  useEffect(() => {
    if (
      lastLayoutKeyRef.current === layoutKey &&
      appliedInitialRef.current === initialPinnedPositions
    ) {
      if (simulationRef.current?.isActive()) loopRef.current()
      onFrame()
      return
    }
    lastLayoutKeyRef.current = layoutKey

    const simulationNodes = toSimulationNodes(nodes, visuals)
    const linkedNodes = simulationNodes.filter((node) => !fixed.has(node.id))
    const linkedNodeIds = new Set(linkedNodes.map((node) => node.id))
    const linkedEdges = edges.filter(
      (edge) => linkedNodeIds.has(edge.from) && linkedNodeIds.has(edge.to)
    )
    const previousNodeCount = simulationRef.current?.getPositions().size ?? 0
    let simulation = simulationRef.current
    if (simulation === null) {
      simulation = new CanvasGraphForceSimulation(
        simulationNodes,
        edges,
        layoutMode === 'layered' ? { warmupSteps: 0, fixedIds: fixed } : { fixedIds: fixed }
      )
      simulationRef.current = simulation
    } else {
      simulation.sync(simulationNodes, edges, fixed)
    }

    // 挂载缓存只在 key 变化时替换；之后每次布局变化都重放已 pin 坐标。
    if (appliedInitialRef.current !== initialPinnedPositions) {
      appliedInitialRef.current = initialPinnedPositions
      pinnedIdsRef.current.clear()
      pinnedPositionsRef.current.clear()
      simulation.clearPins()
      for (const [id, point] of initialPinnedPositions ?? []) {
        pinnedIdsRef.current.add(id)
        pinnedPositionsRef.current.set(id, { x: point.x, y: point.y })
      }
    }
    for (const [id, point] of pinnedPositionsRef.current) {
      if (!linkedNodeIds.has(id)) continue
      simulation.moveNode(id, point.x, point.y)
    }

    if (layoutMode === 'layered') {
      // 分层坐标覆盖未 pin 节点并冻结 alpha；pinned 跳过，由上面的位置表保持。
      simulation.applyPositions(computeCanvasGraphLayeredPositions(linkedNodes, linkedEdges))
      simulation.freeze()
    } else {
      // 空图挂载后首批数据到达也算首轮布局；之后折叠 / 筛选只跑一轮。
      const firstContent = previousNodeCount === 0 && linkedNodes.length > 0
      // warmup 后、layoutVersion 自增（首次 fit 依据）前做边-节点避让。
      runCanvasGraphEdgeClearance(simulation, linkedNodes, linkedEdges, {
        rounds: firstContent ? 3 : 1,
        pinnedIds: pinnedIdsRef.current,
        descendantCounts
      })
    }
    setLayoutVersion((version) => version + 1)
    if (layoutMode !== 'layered') loopRef.current()
    onFrame()
    onLayoutRef.current?.()
  }, [
    descendantCounts,
    edges,
    fixed,
    initialPinnedPositions,
    layoutKey,
    layoutMode,
    nodes,
    onFrame,
    visuals
  ])

  const moveNode = useCallback((id: number, x: number, y: number): void => {
    pinnedIdsRef.current.add(id)
    pinnedPositionsRef.current.set(id, { x, y })
    simulationRef.current?.moveNode(id, x, y)
  }, [])

  const reheat = useCallback(
    (alpha = 0.55): void => {
      // 分层布局不重新模拟；pinned 位置保持，复位由 resetLayout 负责。
      if (layoutMode === 'layered') return
      const simulation = simulationRef.current
      if (simulation === null) return
      simulation.reheat(alpha)
      loopRef.current()
    },
    [layoutMode]
  )

  const resetLayout = useCallback((): void => {
    const simulation = simulationRef.current
    if (simulation === null) return
    pinnedIdsRef.current.clear()
    pinnedPositionsRef.current.clear()

    const linkedNodes = toSimulationNodes(nodes, visuals).filter((node) => !fixed.has(node.id))
    const linkedNodeIds = new Set(linkedNodes.map((node) => node.id))
    const linkedEdges = edges.filter(
      (edge) => linkedNodeIds.has(edge.from) && linkedNodeIds.has(edge.to)
    )
    if (layoutMode === 'layered') {
      simulation.clearPins()
      simulation.applyPositions(computeCanvasGraphLayeredPositions(linkedNodes, linkedEdges))
      simulation.freeze()
    } else {
      // 力导向：丢弃现有坐标 / pin，重新种子 + warmup，再跑与首轮一致的避边。
      simulation.reset()
      runCanvasGraphEdgeClearance(simulation, linkedNodes, linkedEdges, {
        rounds: 3,
        pinnedIds: pinnedIdsRef.current,
        descendantCounts
      })
      loopRef.current()
    }
    setLayoutVersion((version) => version + 1)
    onFrame()
    onLayoutRef.current?.()
  }, [descendantCounts, edges, fixed, layoutMode, nodes, onFrame, visuals])

  return {
    simulationRef,
    layoutVersion,
    moveNode,
    reheat,
    resetLayout
  }
}
