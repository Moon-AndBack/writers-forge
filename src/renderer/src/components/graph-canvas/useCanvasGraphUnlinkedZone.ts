/**
 * CanvasGraph 未连线托盘装配：按布局版本读取主图包围盒，计算托盘几何，并把
 * 托盘节点中心写回模拟器的 fixed 坐标。托盘布局只在布局版本 / 模拟收敛版本
 * 变化时执行一次，不进入每帧 rAF。
 */
import { useLayoutEffect, useMemo, useState } from 'react'
import type { RefObject } from 'react'
import type { CanvasGraphViewState } from './canvasGraphModel'
import type {
  CanvasGraphBounds,
  CanvasGraphNodeVisual,
  CanvasGraphPoint
} from './canvasGraphGeometry'
import type { CanvasGraphForceSimulation } from './canvasGraphSimulation'
import {
  CANVAS_GRAPH_UNLINKED_TEXT_INSET,
  CANVAS_GRAPH_UNLINKED_TITLE_GAP,
  layoutCanvasGraphUnlinkedZone
} from './canvasGraphUnlinkedLayout'
import type { CanvasGraphUnlinkedZone } from './canvasGraphUnlinkedLayout'
import type { CanvasGraphTheme } from './canvasGraphTheme'
import {
  canvasGraphMicroFont,
  canvasGraphTitleFont,
  measureCanvasGraphText
} from './canvasGraphTextMeasure'

/** 主图为空时托盘仍以原点为锚点，保证全孤立图可居中取景。 */
const EMPTY_MAIN_BOUNDS: CanvasGraphBounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 }

export interface CanvasGraphUnlinkedZoneOptions {
  view: CanvasGraphViewState
  visuals: ReadonlyMap<number, CanvasGraphNodeVisual>
  /** 当前画布主题；字体变化时重新实测标题带最小宽。 */
  theme: CanvasGraphTheme
  simulationRef: RefObject<CanvasGraphForceSimulation | null>
  /** 每次可见布局变化后自增。 */
  layoutVersion: number
  /** 力导向模拟收敛版本；用于按最终主图包围盒重排一次托盘。 */
  settleVersion?: number
  title: string
  hint?: string
  groupByType?: boolean
}

export interface CanvasGraphUnlinkedZoneApi {
  zone: CanvasGraphUnlinkedZone | null
  /** 主图 + 托盘的完整内容包围盒；无内容时为 null。 */
  contentBounds: CanvasGraphBounds | null
}

interface UnlinkedZoneSnapshot {
  zone: CanvasGraphUnlinkedZone | null
  contentBounds: CanvasGraphBounds | null
}

function unionBounds(
  first: CanvasGraphBounds | null,
  second: CanvasGraphBounds | null
): CanvasGraphBounds | null {
  if (first === null) return second
  if (second === null) return first
  return {
    minX: Math.min(first.minX, second.minX),
    minY: Math.min(first.minY, second.minY),
    maxX: Math.max(first.maxX, second.maxX),
    maxY: Math.max(first.maxY, second.maxY)
  }
}

const EMPTY_SNAPSHOT: UnlinkedZoneSnapshot = { zone: null, contentBounds: null }

export function useCanvasGraphUnlinkedZone({
  view,
  visuals,
  theme,
  simulationRef,
  layoutVersion,
  settleVersion = 0,
  title,
  hint,
  groupByType
}: CanvasGraphUnlinkedZoneOptions): CanvasGraphUnlinkedZoneApi {
  const [snapshot, setSnapshot] = useState<UnlinkedZoneSnapshot>(EMPTY_SNAPSHOT)
  const unlinkedNodes = useMemo(
    () => view.nodes.filter((node) => view.unlinkedIds.has(node.id)),
    [view]
  )
  const unlinkedCount = useMemo(
    () => unlinkedNodes.reduce((count, node) => count + (visuals.has(node.id) ? 1 : 0), 0),
    [unlinkedNodes, visuals]
  )
  const titleFont = canvasGraphTitleFont(theme)
  const microFont = canvasGraphMicroFont(theme)
  const minContentWidth = useMemo(() => {
    if (unlinkedCount === 0) return 0
    const titleWidth = measureCanvasGraphText(title, titleFont)
    const countWidth = measureCanvasGraphText(String(unlinkedCount), microFont)
    const hintWidth =
      hint === undefined || hint === '' ? 0 : measureCanvasGraphText(hint, microFont)
    return (
      Math.max(titleWidth + CANVAS_GRAPH_UNLINKED_TITLE_GAP + countWidth, hintWidth) +
      CANVAS_GRAPH_UNLINKED_TEXT_INSET
    )
  }, [hint, microFont, title, titleFont, unlinkedCount])

  useLayoutEffect(() => {
    const simulation = simulationRef.current
    const mainBounds = simulation?.getMainBounds() ?? null
    if (unlinkedNodes.length === 0) {
      setSnapshot({ zone: null, contentBounds: mainBounds })
      return
    }

    const zone = layoutCanvasGraphUnlinkedZone({
      nodes: unlinkedNodes,
      visuals,
      typeByKey: view.typeByKey,
      mainBounds: mainBounds ?? EMPTY_MAIN_BOUNDS,
      title,
      hint,
      minContentWidth,
      groupByType
    })
    if (zone !== null && simulation !== null) {
      const positions = new Map<number, CanvasGraphPoint>()
      for (const node of zone.nodes) positions.set(node.id, { x: node.x, y: node.y })
      simulation.setFixedPositions(positions)
    }
    setSnapshot({
      zone,
      contentBounds: unionBounds(
        mainBounds,
        zone === null
          ? null
          : {
              minX: zone.area.x,
              minY: zone.area.y,
              maxX: zone.area.x + zone.area.width,
              maxY: zone.area.y + zone.area.height
            }
      )
    })
  }, [
    groupByType,
    hint,
    layoutVersion,
    minContentWidth,
    settleVersion,
    simulationRef,
    title,
    unlinkedNodes,
    view.typeByKey,
    visuals
  ])

  return snapshot
}
