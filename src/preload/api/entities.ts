import { ipcRenderer } from 'electron'
import type {
  CreateEntityInput,
  EntityDetail,
  EntityRow,
  UpdateEntityPatch
} from '../../main/database/entities'
import type { EntityMatch } from '../../main/match/entityMatcher'
import type { Api } from '../types/window'

/**
 * preload · 旧实体通道（`entities:*`）。
 *
 * 自 `index.ts` 拆出（§3 单文件 ≤500 行）。签名真源为 `types/window.d.ts` 的
 * `Api['entities']`，此处以 `satisfies` 结构校验。
 */
export const entitiesApi = {
  /** 旧实体表 CRUD（保留兼容；正文匹配链路已改用统一设定库） */
  list: (bookId: string): Promise<EntityRow[]> => ipcRenderer.invoke('entities:list', bookId),
  get: (id: number): Promise<EntityDetail | null> => ipcRenderer.invoke('entities:get', id),
  create: (input: CreateEntityInput): Promise<EntityDetail | null> =>
    ipcRenderer.invoke('entities:create', input),
  update: (id: number, patch: UpdateEntityPatch): Promise<EntityDetail | null> =>
    ipcRenderer.invoke('entities:update', id, patch),
  delete: (id: number): Promise<boolean> => ipcRenderer.invoke('entities:delete', id),
  /** 正文实体匹配：词表来自统一设定库主表（world_entities + world_aliases） */
  match: (bookId: string, text: string): Promise<EntityMatch[]> =>
    ipcRenderer.invoke('entities:match', bookId, text),
  /** 批量正文实体匹配：一次 IPC 匹配多段文本（结果与入参等长同序） */
  matchMany: (bookId: string, texts: string[]): Promise<EntityMatch[][]> =>
    ipcRenderer.invoke('entities:matchMany', bookId, texts),
  /** 词表版本签名（统一设定库实体 / 别名变更即变） */
  revision: (bookId: string): Promise<string> => ipcRenderer.invoke('entities:revision', bookId)
} satisfies Api['entities']
