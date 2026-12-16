/**
 * CanvasGraph 命令式动作 hook：fit / centerOn / centerOnNode / resetLayout /
 * getViewport 句柄与拖拽位置缓存写入。
 */
import { useCallback, useImperativeHandle } from 'react'
import type { ForwardedRef } from 'react'
import type { CanvasGraphBounds } from './canvasGraphGeometry'
import type { CanvasGraphHandle } from './canvasGraphTypes'
import { clearGraphNodePositions, writeGraphNodePosition } from './graphNodePositionCache'
import type { CanvasGraphCameraApi } from './useCanvasGraphCamera'
import type { CanvasGraphSimulationHookApi } from './useCanvasGraphSimulation'

export interface CanvasGraphActionsOptions {
  ref: ForwardedRef<CanvasGraphHandle>
  camera: CanvasGraphCameraApi
  contentBounds: CanvasGraphBounds | null
  simulation: CanvasGraphSimulationHookApi
  positionCacheKey?: string
}

export interface CanvasGraphActionsApi {
  fitToContent: () => void
  resetLayout: () => void
  handleNodeMove: (id: number, x: number, y: number) => void
}

export function useCanvasGraphActions({
  ref,
  camera,
  contentBounds,
  simulation,
  positionCacheKey
}: CanvasGraphActionsOptions): CanvasGraphActionsApi {
  const cameraFit = camera.fit
  const fitToContent = useCallback((): void => {
    const bounds = contentBounds ?? simulation.simulationRef.current?.getBounds() ?? null
    if (bounds !== null) cameraFit(bounds)
  }, [cameraFit, contentBounds, simulation.simulationRef])

  const cameraCenterOn = camera.centerOn
  const centerOnNode = useCallback(
    (id: number, scale?: number): void => {
      const position = simulation.simulationRef.current?.getPositions().get(id)
      if (position !== undefined) cameraCenterOn(position.x, position.y, scale)
    },
    [cameraCenterOn, simulation.simulationRef]
  )

  const simulationResetLayout = simulation.resetLayout
  const simulationRef = simulation.simulationRef
  const resetLayout = useCallback((): void => {
    if (positionCacheKey !== undefined) clearGraphNodePositions(positionCacheKey)
    simulationResetLayout()
    const bounds = contentBounds ?? simulationRef.current?.getBounds() ?? null
    if (bounds !== null) cameraFit(bounds)
  }, [cameraFit, contentBounds, positionCacheKey, simulationRef, simulationResetLayout])

  const simulationMoveNode = simulation.moveNode
  const handleNodeMove = useCallback(
    (id: number, x: number, y: number): void => {
      simulationMoveNode(id, x, y)
      if (positionCacheKey !== undefined) writeGraphNodePosition(positionCacheKey, id, x, y)
    },
    [positionCacheKey, simulationMoveNode]
  )

  useImperativeHandle(
    ref,
    () => ({
      fit: fitToContent,
      centerOn: cameraCenterOn,
      centerOnNode,
      resetLayout,
      getViewport: () => ({
        x: camera.camera.x,
        y: camera.camera.y,
        scale: camera.camera.scale,
        width: camera.size.width,
        height: camera.size.height
      })
    }),
    [
      camera.camera,
      camera.size.height,
      camera.size.width,
      cameraCenterOn,
      centerOnNode,
      fitToContent,
      resetLayout
    ]
  )

  return { fitToContent, resetLayout, handleNodeMove }
}
