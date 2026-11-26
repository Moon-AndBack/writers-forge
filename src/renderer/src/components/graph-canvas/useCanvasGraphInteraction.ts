/**
 * CanvasGraph 交互：空白拖拽平移、节点拖拽（4px 阈值区分点击）、点击选中、
 * 折叠徽标点击、悬停聚焦、双击适应画布，以及键盘 listbox 导航。
 *
 * 键盘：方向键在可见节点间按几何方向跳转，Enter / 空格选中，Shift+Enter 折叠 /
 * 展开，Home / End 跳到首尾节点，+ / - / 0（或 F）缩放与适应。Canvas 自身不接收
 * 焦点，焦点与 aria-activedescendant 由外层 listbox viewport 承担。
 */
import { useCallback, useRef } from 'react'
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject
} from 'react'
import { findCanvasGraphDirectionalNeighbor } from './canvasGraphModel'
import type { CanvasGraphNode, CanvasGraphViewState } from './canvasGraphModel'
import { hitTestCanvasGraphBadge, hitTestCanvasGraphNode } from './canvasGraphGeometry'
import type { CanvasGraphNodeBox, CanvasGraphNodeVisual } from './canvasGraphGeometry'
import { hitTestCanvasGraphEdge } from './canvasGraphEdgeHitTest'
import type { CanvasGraphRenderFrame } from './canvasGraphRender'
import type { CanvasGraphForceSimulation } from './canvasGraphSimulation'
import type { CanvasGraphCameraApi } from './useCanvasGraphCamera'

export interface CanvasGraphInteractionOptions {
  viewportRef: RefObject<HTMLDivElement | null>
  camera: CanvasGraphCameraApi
  view: CanvasGraphViewState
  visuals: ReadonlyMap<number, CanvasGraphNodeVisual>
  simulationRef: RefObject<CanvasGraphForceSimulation | null>
  selectedId: number | null
  activeId: number | null
  /** 上一帧渲染的边布局 / 标签矩形，用于与画面一致的边命中。 */
  edgeFrameRef: RefObject<CanvasGraphRenderFrame | null>
  /** 与渲染层一致：缩放达到名称 LOD 且存在折叠回调时才允许命中「+N」徽标。 */
  collapseEnabled: boolean
  onActivate: (id: number) => void
  onSelectNode?: (id: number) => void
  onToggleCollapse?: (id: number) => void
  onReheat: (alpha?: number) => void
  /** 拖拽中的节点新坐标；供调用方写会话位置缓存。 */
  onNodeMove?: (id: number, x: number, y: number) => void
  onRequestDraw: () => void
  /** 适应内容（含未连线托盘）；缺省退回模拟包围盒。 */
  onFit?: () => void
}

export interface CanvasGraphInteractionApi {
  handlers: {
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void
    onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void
    onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void
    onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void
    onPointerLeave: (event: ReactPointerEvent<HTMLDivElement>) => void
    onDoubleClick: (event: ReactMouseEvent<HTMLDivElement>) => void
    onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void
    onFocus: () => void
  }
  hoverRef: RefObject<number | null>
  /** 悬停边；渲染层读取后高亮该边与两端节点。 */
  edgeHoverRef: RefObject<number | null>
}

interface NodeHit {
  node: CanvasGraphNode
  box: CanvasGraphNodeBox
  badge: boolean
}

type PointerSession =
  | {
      kind: 'pan'
      pointerId: number
      startX: number
      startY: number
      originX: number
      originY: number
      moved: boolean
    }
  | {
      kind: 'node'
      pointerId: number
      nodeId: number
      startX: number
      startY: number
      originX: number
      originY: number
      moved: boolean
      /** 未连线托盘节点：可点击选中，不参与拖拽。 */
      fixed: boolean
    }
  | {
      kind: 'collapse'
      pointerId: number
      nodeId: number
      startX: number
      startY: number
      moved: boolean
    }

const POINTER_THRESHOLD = 4

export function useCanvasGraphInteraction(
  options: CanvasGraphInteractionOptions
): CanvasGraphInteractionApi {
  const {
    viewportRef,
    camera,
    view,
    visuals,
    simulationRef,
    selectedId,
    activeId,
    edgeFrameRef,
    collapseEnabled,
    onActivate,
    onSelectNode,
    onToggleCollapse,
    onReheat,
    onNodeMove,
    onRequestDraw,
    onFit
  } = options
  const hoverRef = useRef<number | null>(null)
  const edgeHoverRef = useRef<number | null>(null)
  const sessionRef = useRef<PointerSession | null>(null)
  const selectedVisibleId =
    selectedId !== null && view.visibleIds.has(selectedId) ? selectedId : null

  const screenToWorld = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } | null => {
      const viewport = viewportRef.current
      if (viewport === null) return null
      const rect = viewport.getBoundingClientRect()
      const current = camera.cameraRef.current
      return {
        x: (clientX - rect.left - current.x) / current.scale,
        y: (clientY - rect.top - current.y) / current.scale
      }
    },
    [camera.cameraRef, viewportRef]
  )

  const hitTestNode = useCallback(
    (clientX: number, clientY: number): NodeHit | null => {
      const point = screenToWorld(clientX, clientY)
      const positions = simulationRef.current?.getPositions()
      if (point === null || positions === undefined) return null
      for (let index = view.nodes.length - 1; index >= 0; index -= 1) {
        const node = view.nodes[index]
        const position = positions.get(node.id)
        const visual = visuals.get(node.id)
        if (position === undefined || visual === undefined) continue
        const box: CanvasGraphNodeBox = {
          x: position.x,
          y: position.y,
          width: visual.width,
          height: visual.height
        }
        const childCount = view.childCounts.get(node.id) ?? 0
        const badgeEligible =
          collapseEnabled &&
          !view.unlinkedIds.has(node.id) &&
          view.collapsibleIds.has(node.id) &&
          childCount > 0
        if (badgeEligible && hitTestCanvasGraphBadge(visual.shape, box, point.x, point.y)) {
          return { node, box, badge: true }
        }
        if (!hitTestCanvasGraphNode(visual.shape, box, point.x, point.y)) continue
        return { node, box, badge: false }
      }
      return null
    },
    [screenToWorld, simulationRef, view, visuals, collapseEnabled]
  )

  const hitTestEdge = useCallback(
    (clientX: number, clientY: number): number | null => {
      const point = screenToWorld(clientX, clientY)
      const frame = edgeFrameRef.current
      if (point === null || frame === null) return null
      const focusEdgeIds = new Set<number>()
      const focusNodeId = activeId ?? selectedId
      if (focusNodeId !== null) {
        for (const edge of view.edges) {
          if (edge.from === focusNodeId || edge.to === focusNodeId) focusEdgeIds.add(edge.id)
        }
      }
      return (
        hitTestCanvasGraphEdge({
          edges: view.edges,
          layouts: frame.edgeLayouts,
          labelRects: frame.labelRects,
          focusEdgeIds,
          pointX: point.x,
          pointY: point.y,
          scale: camera.cameraRef.current.scale
        })?.id ?? null
      )
    },
    [activeId, camera.cameraRef, edgeFrameRef, screenToWorld, selectedId, view.edges]
  )

  const setHover = useCallback(
    (id: number | null): void => {
      if (hoverRef.current === id) return
      hoverRef.current = id
      onRequestDraw()
    },
    [onRequestDraw]
  )

  const setHoverEdge = useCallback(
    (id: number | null): void => {
      if (edgeHoverRef.current === id) return
      edgeHoverRef.current = id
      onRequestDraw()
    },
    [onRequestDraw]
  )

  const setCursor = useCallback(
    (cursor: string): void => {
      const viewport = viewportRef.current
      if (viewport !== null) viewport.style.cursor = cursor
    },
    [viewportRef]
  )

  const fitToContent = useCallback((): void => {
    if (onFit !== undefined) {
      onFit()
      return
    }
    const bounds = simulationRef.current?.getBounds()
    if (bounds !== null && bounds !== undefined) camera.fit(bounds)
  }, [camera, onFit, simulationRef])

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    const viewport = viewportRef.current
    viewport?.focus({ preventScroll: true })
    const hit = hitTestNode(event.clientX, event.clientY)
    const simulation = simulationRef.current
    if (hit !== null && hit.badge && onToggleCollapse !== undefined) {
      sessionRef.current = {
        kind: 'collapse',
        pointerId: event.pointerId,
        nodeId: hit.node.id,
        startX: event.clientX,
        startY: event.clientY,
        moved: false
      }
    } else if (hit !== null) {
      const position = simulation?.getPositions().get(hit.node.id)
      if (position === undefined) return
      sessionRef.current = {
        kind: 'node',
        pointerId: event.pointerId,
        nodeId: hit.node.id,
        startX: event.clientX,
        startY: event.clientY,
        originX: position.x,
        originY: position.y,
        moved: false,
        fixed: view.unlinkedIds.has(hit.node.id)
      }
    } else {
      const current = camera.cameraRef.current
      sessionRef.current = {
        kind: 'pan',
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: current.x,
        originY: current.y,
        moved: false
      }
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const session = sessionRef.current
    if (session === null) {
      const hit = hitTestNode(event.clientX, event.clientY)
      if (hit !== null) {
        setHover(hit.node.id)
        setHoverEdge(null)
        setCursor('pointer')
        return
      }
      setHover(null)
      const edgeId = hitTestEdge(event.clientX, event.clientY)
      setHoverEdge(edgeId)
      setCursor(edgeId === null ? 'grab' : 'pointer')
      return
    }
    if (session.pointerId !== event.pointerId) return
    const deltaX = event.clientX - session.startX
    const deltaY = event.clientY - session.startY
    if (!session.moved) {
      if (Math.hypot(deltaX, deltaY) < POINTER_THRESHOLD) return
      session.moved = true
      if (session.kind === 'pan') {
        camera.setPanning(true)
        setCursor('grabbing')
      }
      setHover(null)
      setHoverEdge(null)
    }

    if (session.kind === 'pan') {
      camera.panTo(session.originX + deltaX, session.originY + deltaY)
    } else if (session.kind === 'node') {
      if (session.fixed) return
      const scale = camera.cameraRef.current.scale
      const x = session.originX + deltaX / scale
      const y = session.originY + deltaY / scale
      if (onNodeMove !== undefined) onNodeMove(session.nodeId, x, y)
      else simulationRef.current?.moveNode(session.nodeId, x, y)
      onRequestDraw()
    }
  }

  const finishPointer = (
    event: ReactPointerEvent<HTMLDivElement>,
    allowSelection: boolean
  ): void => {
    const session = sessionRef.current
    if (session === null || session.pointerId !== event.pointerId) return
    sessionRef.current = null
    camera.setPanning(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    setCursor('grab')

    if (session.kind === 'node' && session.moved) {
      if (!session.fixed) onReheat()
      return
    }
    if (!allowSelection || session.moved) return
    if (session.kind === 'node') {
      onActivate(session.nodeId)
      onSelectNode?.(session.nodeId)
    } else if (session.kind === 'collapse') {
      onToggleCollapse?.(session.nodeId)
    }
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    finishPointer(event, true)
  }

  const onPointerCancel = (event: ReactPointerEvent<HTMLDivElement>): void => {
    finishPointer(event, false)
  }

  const onPointerLeave = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (sessionRef.current !== null) return
    setHover(null)
    setHoverEdge(null)
    setCursor('grab')
    void event
  }

  const onDoubleClick = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if (hitTestNode(event.clientX, event.clientY) !== null) return
    fitToContent()
  }

  const navigate = useCallback(
    (direction: 'left' | 'right' | 'up' | 'down'): void => {
      const current = activeId ?? selectedVisibleId ?? view.nodes[0]?.id ?? null
      if (current === null) return
      const positions = simulationRef.current?.getPositions()
      if (positions === undefined) return
      const next = findCanvasGraphDirectionalNeighbor(view, positions, current, direction)
      if (next !== null) onActivate(next)
      else if (activeId === null) onActivate(current)
    },
    [activeId, onActivate, selectedVisibleId, simulationRef, view]
  )

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.defaultPrevented) return
    const current = activeId ?? selectedVisibleId ?? view.nodes[0]?.id ?? null

    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      navigate('left')
      return
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      navigate('right')
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      navigate('up')
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      navigate('down')
      return
    }
    if (event.key === 'Home') {
      event.preventDefault()
      if (view.nodes.length > 0) onActivate(view.nodes[0].id)
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      if (view.nodes.length > 0) onActivate(view.nodes[view.nodes.length - 1].id)
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (current === null) return
      if (event.key === 'Enter' && event.shiftKey && onToggleCollapse !== undefined) {
        if (view.collapsibleIds.has(current) && !view.unlinkedIds.has(current)) {
          onToggleCollapse(current)
        }
        return
      }
      onActivate(current)
      onSelectNode?.(current)
      return
    }
    if (event.key === '+' || event.key === '=') {
      event.preventDefault()
      camera.zoomIn()
      return
    }
    if (event.key === '-' || event.key === '_') {
      event.preventDefault()
      camera.zoomOut()
      return
    }
    if (event.key === '0' || event.key === 'f' || event.key === 'F') {
      event.preventDefault()
      fitToContent()
    }
  }

  const onFocus = (): void => {
    if (view.nodes.length === 0) return
    if (selectedId !== null && view.visibleIds.has(selectedId)) {
      onActivate(selectedId)
      return
    }
    if (activeId === null) onActivate(view.nodes[0].id)
  }

  return {
    hoverRef,
    edgeHoverRef,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onPointerLeave,
      onDoubleClick,
      onKeyDown,
      onFocus
    }
  }
}
