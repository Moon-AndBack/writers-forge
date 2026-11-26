import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { CANVAS_PAN_THRESHOLD } from './useCanvasTransform'

export interface CanvasNodeDragPoint {
  x: number
  y: number
}

/** 可拖拽节点：坐标为卡片中心点，宽高用于 clamp。 */
export interface CanvasNodeDragNode extends CanvasNodeDragPoint {
  id: number
  width: number
  height: number
}

export interface CanvasNodeDragOptions {
  /** 画布布局宽高（clamp 边界）。 */
  layoutWidth: number
  layoutHeight: number
  /** 当前画布缩放比例：指针位移换算为画布坐标。 */
  scale: number
  /** 拖动过程中的最新落点（rAF 合并后写回）。 */
  onMove: (id: number, point: CanvasNodeDragPoint) => void
  /** 未发生拖动时点击节点。 */
  onSelect: (id: number) => void
}

export interface CanvasNodeDragApi {
  draggingId: number | null
  begin: (event: ReactPointerEvent<HTMLElement>, node: CanvasNodeDragNode) => void
  move: (event: ReactPointerEvent<HTMLElement>) => void
  finish: (event: ReactPointerEvent<HTMLElement>, select: boolean) => void
}

interface NodeDragSession {
  pointerId: number
  nodeId: number
  startX: number
  startY: number
  originX: number
  originY: number
  width: number
  height: number
  moved: boolean
  pending: CanvasNodeDragPoint | null
  frame: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * 画布节点拖拽：人物关系图 / 世界观四类图共用。
 *
 * 仅处理节点自身的拖拽会话；画布平移由 `useCanvasTransform` 负责，节点根元素需挂
 * `data-canvas-no-pan` 阻止平移抢事件。拖动落点经 rAF 合并后交给 `onMove`，释放时
 * 未超过 4px 阈值才触发 `onSelect`，避免拖动结束误触选中。
 */
export function useCanvasNodeDrag(options: CanvasNodeDragOptions): CanvasNodeDragApi {
  const { layoutWidth, layoutHeight, scale, onMove, onSelect } = options
  const [draggingId, setDraggingId] = useState<number | null>(null)
  const dragRef = useRef<NodeDragSession | null>(null)

  const commitDrag = useCallback(
    (session: NodeDragSession): void => {
      const point = session.pending
      if (point === null) return
      onMove(session.nodeId, point)
    },
    [onMove]
  )

  const begin = (event: ReactPointerEvent<HTMLElement>, node: CanvasNodeDragNode): void => {
    if (event.button !== 0) return
    event.stopPropagation()
    const previous = dragRef.current
    if (previous !== null && previous.frame !== 0) cancelAnimationFrame(previous.frame)
    dragRef.current = {
      pointerId: event.pointerId,
      nodeId: node.id,
      startX: event.clientX,
      startY: event.clientY,
      originX: node.x,
      originY: node.y,
      width: node.width,
      height: node.height,
      moved: false,
      pending: null,
      frame: 0
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const move = (event: ReactPointerEvent<HTMLElement>): void => {
    const session = dragRef.current
    if (session === null || session.pointerId !== event.pointerId) return
    const dx = event.clientX - session.startX
    const dy = event.clientY - session.startY
    if (!session.moved) {
      if (Math.hypot(dx, dy) < CANVAS_PAN_THRESHOLD) return
      session.moved = true
      setDraggingId(session.nodeId)
    }

    const halfWidth = session.width / 2
    const halfHeight = session.height / 2
    session.pending = {
      x: clamp(
        session.originX + dx / scale,
        halfWidth,
        Math.max(halfWidth, layoutWidth - halfWidth)
      ),
      y: clamp(
        session.originY + dy / scale,
        halfHeight,
        Math.max(halfHeight, layoutHeight - halfHeight)
      )
    }

    if (session.frame !== 0) return
    session.frame = requestAnimationFrame(() => {
      session.frame = 0
      if (dragRef.current !== session) return
      commitDrag(session)
    })
  }

  const finish = (event: ReactPointerEvent<HTMLElement>, select: boolean): void => {
    const session = dragRef.current
    if (session === null || session.pointerId !== event.pointerId) return
    if (session.frame !== 0) {
      cancelAnimationFrame(session.frame)
      session.frame = 0
    }
    commitDrag(session)
    dragRef.current = null
    setDraggingId(null)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    if (!select || session.moved) return
    onSelect(session.nodeId)
  }

  // 卸载时取消在途拖拽帧（重新布局由视图层 key 重挂载，覆盖随组件销毁清空）。
  useEffect(() => {
    return () => {
      const session = dragRef.current
      if (session !== null && session.frame !== 0) cancelAnimationFrame(session.frame)
    }
  }, [])

  return { draggingId, begin, move, finish }
}
