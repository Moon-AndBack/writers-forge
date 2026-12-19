import { ipcRenderer } from 'electron'
import type { EntityMatch } from '../../main/match/entityMatcher'
import type { Api } from '../types/window'

/**
 * preload · 实体匹配通道（`entities:*`）。
 *
 * 自 `index.ts` 拆出（§3 单文件 ≤500 行）。签名真源为 `types/window.d.ts` 的
 * `Api['entities']`，此处以 `satisfies` 结构校验。
 */
export const entitiesApi = {
  /** 正文实体匹配：词表来自统一设定库主表（world_entities + world_aliases） */
  match: (bookId: string, text: string): Promise<EntityMatch[]> =>
    ipcRenderer.invoke('entities:match', bookId, text),
  /** 批量正文实体匹配：一次 IPC 匹配多段文本（结果与入参等长同序） */
  matchMany: (bookId: string, texts: string[]): Promise<EntityMatch[][]> =>
    ipcRenderer.invoke('entities:matchMany', bookId, texts),
  /** 词表版本签名（统一设定库实体 / 别名变更即变） */
  revision: (bookId: string): Promise<string> => ipcRenderer.invoke('entities:revision', bookId)
} satisfies Api['entities']
