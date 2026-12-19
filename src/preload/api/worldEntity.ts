import { ipcRenderer } from 'electron'
import type { Api } from '../types/window'

/**
 * preload · 统一设定库通道（`worldEntity:*`）。
 *
 * 自 `index.ts` 拆出（§3 单文件 ≤500 行）：主表 CRUD、别名 / 长文本 / 标签、通用引用。
 * 境界体系 `world_power_system` 已整表下线，无专属通道。签名真源为 `types/window.d.ts` 的
 * `Api['worldEntity']`，此处以 `satisfies` 结构校验，避免逐方法重复类型标注。
 */
export const worldEntityApi = {
  list: (bookId, type, subtypeId) =>
    ipcRenderer.invoke('worldEntity:list', bookId, type, subtypeId),
  get: (id) => ipcRenderer.invoke('worldEntity:get', id),
  create: (input) => ipcRenderer.invoke('worldEntity:create', input),
  update: (id, patch) => ipcRenderer.invoke('worldEntity:update', id, patch),
  delete: (id) => ipcRenderer.invoke('worldEntity:delete', id),
  listRefs: (id, semanticCode) => ipcRenderer.invoke('worldEntity:listRefs', id, semanticCode),
  listIncomingRefs: (id, semanticCode) =>
    ipcRenderer.invoke('worldEntity:listIncomingRefs', id, semanticCode),
  listSemanticCodes: () => ipcRenderer.invoke('worldEntity:listSemanticCodes'),
  listRefsByBook: (bookId, codes) =>
    ipcRenderer.invoke('worldEntity:listRefsByBook', { bookId, codes }),
  addRef: (input) => ipcRenderer.invoke('worldEntity:addRef', input),
  updateRef: (id, patch) => ipcRenderer.invoke('worldEntity:updateRef', id, patch),
  removeRef: (id) => ipcRenderer.invoke('worldEntity:removeRef', id),
  appearances: (bookId) => ipcRenderer.invoke('worldEntity:appearances', bookId)
} satisfies Api['worldEntity']
