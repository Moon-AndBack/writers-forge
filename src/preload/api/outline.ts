import { ipcRenderer } from 'electron'
import type {
  DeletedOutlineContent,
  OutlineContentPayloadRow,
  OutlineItemRow,
  OutlinePurgeCounts,
  OutlineVolumeContentRefRow,
  OutlineVolumeRow
} from '../../main/database/outline'
import type { Api } from '../types/window'

/**
 * preload · 大纲域通道（`outline:*`）。
 *
 * 自 `index.ts` 拆出（§3 单文件 ≤500 行）。签名真源为 `types/window.d.ts` 的
 * `Api['outline']`，此处以 `satisfies` 结构校验。
 */
export const outlineApi = {
  listVolumes: (bookId: string): Promise<OutlineVolumeRow[]> =>
    ipcRenderer.invoke('outline:listVolumes', bookId),
  list: (bookId: string): Promise<OutlineItemRow[]> => ipcRenderer.invoke('outline:list', bookId),
  /** 创建正文卷；name 缺省 →「新卷」；同事务建卷级大纲行（scope='volume'） */
  createVolume: (bookId: string, name?: string): Promise<OutlineVolumeRow | null> =>
    ipcRenderer.invoke('outline:createVolume', bookId, name),
  /** 重命名卷（改 title 名段） */
  renameVolume: (id: number, name: string): Promise<OutlineVolumeRow | null> =>
    ipcRenderer.invoke('outline:renameVolume', id, name),
  /** 软删除卷（级联软删其下条目 + 卷纲行） */
  deleteVolume: (id: number): Promise<boolean> => ipcRenderer.invoke('outline:deleteVolume', id),
  reorderVolume: (id: number, index: number): Promise<boolean> =>
    ipcRenderer.invoke('outline:reorderVolume', id, index),
  /** 创建条目；title 可空 = 纯自定义名、无编号；volumeId 为 null = 独立条目（置顶），
   *  为数字 = 挂到该书的正文卷或分组卷（volumes.kind ∈ ('normal','group')）下 */
  create: (
    bookId: string,
    volumeId: number | null,
    title?: string
  ): Promise<OutlineItemRow | null> =>
    ipcRenderer.invoke('outline:create', bookId, volumeId, title),
  /** 创建分组容器（落一行 volumes.kind='group'，其下不产生条目行）；title 可空 */
  createGroup: (bookId: string, title?: string): Promise<OutlineVolumeRow | null> =>
    ipcRenderer.invoke('outline:createGroup', bookId, title),
  /** 重命名条目（改 title） */
  rename: (id: number, title: string): Promise<OutlineItemRow | null> =>
    ipcRenderer.invoke('outline:rename', id, title),
  /** 软删除条目 */
  delete: (id: number): Promise<boolean> => ipcRenderer.invoke('outline:delete', id),
  reorder: (id: number, index: number): Promise<boolean> =>
    ipcRenderer.invoke('outline:reorder', id, index),
  /** 跨卷移动（移至目标卷末尾） */
  move: (id: number, volumeId: number): Promise<boolean> =>
    ipcRenderer.invoke('outline:move', id, volumeId),
  /** 读取正文（条目 / 卷纲通用）；不存在或已软删返回 null */
  getContent: (itemId: number): Promise<OutlineContentPayloadRow | null> =>
    ipcRenderer.invoke('outline:getContent', itemId),
  /** 按卷 id 读取该卷的卷级大纲行（scope='volume'）正文载荷；无 / 已软删 / 卷不存在 → null */
  getVolumeOutline: (volumeId: number): Promise<OutlineContentPayloadRow | null> =>
    ipcRenderer.invoke('outline:getVolumeOutline', volumeId),
  /** 批量取全部卷纲行轻量引用（卷 id / 载体行 id / 最后编辑时间），不含正文 */
  listVolumeContentRefs: (bookId: string): Promise<OutlineVolumeContentRefRow[]> =>
    ipcRenderer.invoke('outline:listVolumeContentRefs', bookId),
  /** 保存正文：contentJson 非空须为合法 JSON 串（主进程复验）；空串/null = 清空；纯文本由主进程派生；行不存在返回 false */
  saveContent: (itemId: number, contentJson: string | null): Promise<boolean> =>
    ipcRenderer.invoke('outline:saveContent', itemId, contentJson),
  /** 回收站内容（软删卷 / 未删收拢卷 + 软删条目；条目含原归属卷名与父卷状态） */
  listDeleted: (bookId: string): Promise<DeletedOutlineContent> =>
    ipcRenderer.invoke('outline:listDeleted', bookId),
  /** 还原条目（追加到所属卷末尾） */
  restore: (id: number): Promise<boolean> => ipcRenderer.invoke('outline:restore', id),
  /** 还原卷及其下软删条目 */
  restoreVolume: (id: number): Promise<boolean> => ipcRenderer.invoke('outline:restoreVolume', id),
  /** 彻底删除条目 */
  purge: (id: number): Promise<boolean> => ipcRenderer.invoke('outline:purge', id),
  /** 彻底删除卷（含其下条目） */
  purgeVolume: (id: number): Promise<boolean> => ipcRenderer.invoke('outline:purgeVolume', id),
  /** 清空回收站 */
  purgeAllDeleted: (bookId: string): Promise<OutlinePurgeCounts> =>
    ipcRenderer.invoke('outline:purgeAllDeleted', bookId)
} satisfies Api['outline']
