/**
 * CanvasGraph 节点拖拽位置的会话级缓存（内存 Map，不落库）。
 *
 * key 由业务图提供：`character:<bookId>` / `org:<bookId>` / `world:<bookId>`；
 * 同一应用会话内切视图、重开大图时恢复拖拽位置，重启自然清空。
 * 缓存只保存被拖拽过的节点；删除实体后残留的 id 在应用时因无可见节点被忽略。
 * `resetLayout` 清掉对应 key，回到自动布局。
 */
import type { CanvasGraphPoint } from './canvasGraphGeometry'

const cache = new Map<string, Map<number, CanvasGraphPoint>>()

/** 读取某张图的会话位置表；从未缓存时返回 undefined。 */
export function readGraphNodePositions(
  key: string
): ReadonlyMap<number, CanvasGraphPoint> | undefined {
  return cache.get(key)
}

/** 记录单个节点的拖拽位置；同一节点重复拖动覆盖。 */
export function writeGraphNodePosition(key: string, id: number, x: number, y: number): void {
  let positions = cache.get(key)
  if (positions === undefined) {
    positions = new Map<number, CanvasGraphPoint>()
    cache.set(key, positions)
  }
  positions.set(id, { x, y })
}

/** 清空某张图的缓存（重新布局 / 恢复自动布局）。 */
export function clearGraphNodePositions(key: string): void {
  cache.delete(key)
}
