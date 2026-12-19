/**
 * MCP 桥接协议 · outline 域操作参数表（只读 / 写入）。
 *
 * 新增本域操作时只改本文件：参数表与 op 名数组同步维护，
 * `src/shared/mcp/ops/index.ts` 会自动聚合进桥接协议。
 */

/** outline 域只读操作参数表。 */
export interface OutlineReadOpParamsMap {
  read_outline: { bookId: string; itemId?: number; volumeId?: number }
  list_outline_trash: { bookId: string }
}

/** outline 域只读操作名联合。 */
export type OutlineReadOp = keyof OutlineReadOpParamsMap

/** outline 域只读操作名白名单。 */
export const OUTLINE_READ_OPS = [
  'read_outline',
  'list_outline_trash'
] as const satisfies readonly OutlineReadOp[]

/** outline 域写操作参数表。 */
export interface OutlineWriteOpParamsMap {
  create_outline_item: { bookId: string; volumeId: number | null; title?: string }
  rename_outline_item: { itemId: number; title: string }
  delete_outline_item: { itemId: number }
  reorder_outline_item: { itemId: number; index: number }
  move_outline_item: { itemId: number; volumeId: number }
  save_outline_content: { itemId: number; contentJson?: string | null; text?: string }
  restore_outline_item: { itemId: number }
  restore_outline_volume: { volumeId: number }
  purge_outline_item: { itemId: number }
  purge_outline_volume: { volumeId: number }
  purge_all_deleted_outline: { bookId: string }
}

/** outline 域写操作名联合。 */
export type OutlineWriteOp = keyof OutlineWriteOpParamsMap

/** outline 域写操作名白名单。 */
export const OUTLINE_WRITE_OPS = [
  'create_outline_item',
  'rename_outline_item',
  'delete_outline_item',
  'reorder_outline_item',
  'move_outline_item',
  'save_outline_content',
  'restore_outline_item',
  'restore_outline_volume',
  'purge_outline_item',
  'purge_outline_volume',
  'purge_all_deleted_outline'
] as const satisfies readonly OutlineWriteOp[]
