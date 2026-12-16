import { ipcRenderer } from 'electron'
import type {
  AttachForeshadowAnchorResult,
  ForeshadowAnchor,
  ForeshadowCreatePayload,
  ForeshadowRow,
  ForeshadowUpdatePatch,
  SetForeshadowAbandonedResult
} from '../../main/database/foreshadows'
import type { ClearForeshadowAnchorResult } from '../../main/database/foreshadowsClear'
import type { ForeshadowAnchorHit } from '../../main/database/foreshadowsQuery'
import type { Api } from '../types/window'

/**
 * preload · 伏笔域通道（`foreshadow:*`）。
 *
 * 自 `index.ts` 拆出（§3 单文件 ≤500 行）。签名真源为 `types/window.d.ts` 的
 * `Api['foreshadow']`，此处以 `satisfies` 结构校验。
 */
export const foreshadowApi = {
  list: (bookId: string): Promise<ForeshadowRow[]> => ipcRenderer.invoke('foreshadow:list', bookId),
  get: (id: number): Promise<ForeshadowRow | null> => ipcRenderer.invoke('foreshadow:get', id),
  create: (bookId: string, payload: ForeshadowCreatePayload): Promise<ForeshadowRow | null> =>
    ipcRenderer.invoke('foreshadow:create', bookId, payload),
  update: (id: number, patch: ForeshadowUpdatePatch): Promise<ForeshadowRow | null> =>
    ipcRenderer.invoke('foreshadow:update', id, patch),
  /** 永久删除伏笔（物理删整行，双埋点 / 回收点一并消失） */
  delete: (id: number): Promise<boolean> => ipcRenderer.invoke('foreshadow:delete', id),
  /** 按章节或大纲条目取锚定伏笔（章节 → 正文埋点 / 大纲 → 大纲埋点；优先 chapterId） */
  listByAnchor: (chapterId?: number, outlineItemId?: number): Promise<ForeshadowRow[]> =>
    ipcRenderer.invoke('foreshadow:listByAnchor', chapterId, outlineItemId),
  /** 锚点反查命中（同上匹配，回传命中槽位 `body` / `outline`） */
  listByAnchorHit: (chapterId?: number, outlineItemId?: number): Promise<ForeshadowAnchorHit[]> =>
    ipcRenderer.invoke('foreshadow:listByAnchorHit', chapterId, outlineItemId),
  /** 给伏笔补缺失的埋点槽位（槽位由锚点 kind 决定；槽位已占用以 `{ ok: false }` 返回） */
  attachAnchor: (id: number, anchor: ForeshadowAnchor): Promise<AttachForeshadowAnchorResult> =>
    ipcRenderer.invoke('foreshadow:attachAnchor', id, anchor),
  /** 清空正文埋点（`body_*` → none）；已回收 → `recovered`，不存在 → `notFound` */
  clearBodyAnchor: (id: number): Promise<ClearForeshadowAnchorResult> =>
    ipcRenderer.invoke('foreshadow:clearBodyAnchor', id),
  /** 清空大纲埋点（`outline_*` → none）；已回收 → `recovered`，不存在 → `notFound` */
  clearOutlineAnchor: (id: number): Promise<ClearForeshadowAnchorResult> =>
    ipcRenderer.invoke('foreshadow:clearOutlineAnchor', id),
  /** 清空回收点（`recover_*` → none）；不存在 → null（撤销回收不受限） */
  clearRecoverAnchor: (id: number): Promise<ForeshadowRow | null> =>
    ipcRenderer.invoke('foreshadow:clearRecoverAnchor', id),
  /** 切换废弃标记（可撤销）；有回收点的伏笔拒绝废弃（`reason: 'recovered'`） */
  setAbandoned: (id: number, abandoned: boolean): Promise<SetForeshadowAbandonedResult> =>
    ipcRenderer.invoke('foreshadow:setAbandoned', id, abandoned),
  /** 回收点锚点反查（章节 / 大纲条目，两者都给时优先 chapterId） */
  listByRecoverAnchor: (chapterId?: number, outlineItemId?: number): Promise<ForeshadowRow[]> =>
    ipcRenderer.invoke('foreshadow:listByRecoverAnchor', chapterId, outlineItemId)
} satisfies Api['foreshadow']
