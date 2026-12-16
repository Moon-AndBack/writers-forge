import { ipcRenderer } from 'electron'
import type {
  InspirationCreatePayload,
  InspirationRow,
  InspirationUpdatePatch
} from '../../main/database/inspirations'
import type { Api } from '../types/window'

/**
 * preload · 灵感域通道（`inspiration:*`）。
 *
 * 自 `index.ts` 拆出（§3 单文件 ≤500 行）。签名真源为 `types/window.d.ts` 的
 * `Api['inspiration']`，此处以 `satisfies` 结构校验。
 */
export const inspirationApi = {
  /** 列出灵感（`updated_at DESC`）；`tag` 非空时按标签筛选 */
  list: (bookId: string, tag?: string): Promise<InspirationRow[]> =>
    ipcRenderer.invoke('inspiration:list', bookId, tag),
  /** 列出该书已使用的去重标签（供筛选下拉） */
  tags: (bookId: string): Promise<string[]> => ipcRenderer.invoke('inspiration:tags', bookId),
  /** 新建灵感（标题 / 正文 / 标签均可选） */
  create: (bookId: string, payload?: InspirationCreatePayload): Promise<InspirationRow | null> =>
    ipcRenderer.invoke('inspiration:create', bookId, payload),
  /** 更新灵感（仅覆盖提供的字段） */
  update: (id: number, patch?: InspirationUpdatePatch): Promise<InspirationRow | null> =>
    ipcRenderer.invoke('inspiration:update', id, patch),
  /** 永久删除灵感 */
  delete: (id: number): Promise<boolean> => ipcRenderer.invoke('inspiration:delete', id)
} satisfies Api['inspiration']
