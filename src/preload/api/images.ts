import { ipcRenderer } from 'electron'
import type { ImageDisplayPayload, ImagePayload, ImageRow, ImageThumbInput } from '../types/images'
import type { Api } from '../types/window'

/**
 * preload · 图片域通道（`images:*`）。
 *
 * 自 `index.ts` 拆出（§3 单文件 ≤500 行）。签名真源为 `types/window.d.ts` 的
 * `Api['images']`，此处以 `satisfies` 结构校验。
 */
export const imagesApi = {
  /** 写入一张图片（`bookId` = 归属书）；mime 白名单 / 20 MB 上限非法 → null */
  create: (
    bookId: string,
    mime: string,
    data: Uint8Array,
    thumb?: ImageThumbInput
  ): Promise<ImageRow | null> => ipcRenderer.invoke('images:create', bookId, mime, data, thumb),
  /** 按 id 取图片**原图**二进制（`data` 为 Uint8Array）；不存在 → null */
  get: (id: number): Promise<ImagePayload | null> => ipcRenderer.invoke('images:get', id),
  /** 取图：有缩略图返回缩略图，否则原图；`kind='original'` 即待回填信号 */
  getDisplay: (id: number): Promise<ImageDisplayPayload | null> =>
    ipcRenderer.invoke('images:getDisplay', id),
  /** 写入缩略图；`INSERT OR IGNORE` 已存在不覆盖，实际写入才为 true */
  setThumb: (id: number, thumb: ImageThumbInput): Promise<boolean> =>
    ipcRenderer.invoke('images:setThumb', id, thumb),
  /** 物理删除图片；不清理正文内引用（悬空 id 由正文按缺图占位容忍） */
  delete: (id: number): Promise<boolean> => ipcRenderer.invoke('images:delete', id)
} satisfies Api['images']
