/**
 * 人物关系图 · 边几何入口。
 *
 * 实现已上提为通用 `graphEdgeGeometry`（世界观四类图共用同一套矩形裁切 / 箭头 /
 * 标签锚点算法）。本文件保留旧导出名，人物关系图的调用方与输出均保持不变。
 */
export { buildGraphEdgeGeometry as buildCharacterGraphEdgeGeometry } from '../../graphEdgeGeometry'
export type {
  GraphEdgeGeometry as CharacterGraphEdgeGeometry,
  GraphEdgePoint as CharacterGraphPoint
} from '../../graphEdgeGeometry'
