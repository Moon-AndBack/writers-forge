/**
 * CanvasGraph 共享画布引擎出口（B1）。
 *
 * 业务接入只依赖 `CanvasGraph` + `canvasGraphModel` 的类型；渲染 / 模拟 / 几何
 * 工具按需导出，供 B2–B4 的筛选面板、详情定位（centerOn）与图例复用。
 */
export { CanvasGraph } from './CanvasGraph'
export type { CanvasGraphHandle, CanvasGraphProps, CanvasGraphViewportInfo } from './CanvasGraph'
export { CanvasGraphControls } from './CanvasGraphControls'
export type { CanvasGraphControlsProps } from './CanvasGraphControls'
export { CanvasGraphLegend } from './CanvasGraphLegend'
export type { CanvasGraphLegendProps } from './CanvasGraphLegend'

export * from './canvasGraphModel'
export * from './canvasGraphGeometry'
export * from './canvasGraphLayeredLayout'
export * from './canvasGraphEdgeRouting'
export * from './canvasGraphEdgeLabels'
export * from './canvasGraphEdgeHitTest'
export * from './canvasGraphSimulation'
export * from './canvasGraphSimulationCollision'
export * from './canvasGraphTheme'
export * from './canvasGraphPaint'
export * from './canvasGraphRender'
export * from './canvasGraphUnlinkedLayout'
export * from './canvasGraphUnlinkedRender'
export * from './useCanvasGraphCamera'
export * from './useCanvasGraphSimulation'
export * from './useCanvasGraphInteraction'
export * from './useCanvasGraphTheme'
export * from './useCanvasGraphUnlinkedZone'
