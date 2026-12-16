import { ipcRenderer } from 'electron'
import type { BookRow, CreateBookInput, UpdateBookPatch } from '../../main/database/books'
import type { GuideBookRestoreResult } from '../../shared/guideBook'
import type { BookStats } from '../../main/database/stats'
import type { CoverDisplayPayload, CoverPayload, CoverThumbInput } from '../types/plot'
import type { Api } from '../types/window'

/**
 * preload · 书籍域通道（`books:*` / `stats:bookStatsAll`）。
 *
 * 自 `index.ts` 拆出（§3 单文件 ≤500 行）。签名真源为 `types/window.d.ts` 的
 * `Api['books']`，此处以 `satisfies` 结构校验。
 */
export const booksApi = {
  list: (): Promise<BookRow[]> => ipcRenderer.invoke('books:list'),
  get: (id: string): Promise<BookRow | null> => ipcRenderer.invoke('books:get', id),
  create: (input: CreateBookInput): Promise<BookRow | null> =>
    ipcRenderer.invoke('books:create', input),
  update: (id: string, patch: UpdateBookPatch): Promise<BookRow | null> =>
    ipcRenderer.invoke('books:update', id, patch),
  delete: (id: string): Promise<boolean> => ipcRenderer.invoke('books:delete', id),
  /** 恢复教学书（幂等）：书行已存在时不重复灌入 */
  restoreGuide: (): Promise<GuideBookRestoreResult> => ipcRenderer.invoke('books:restoreGuide'),
  /**
   * 批量取全部书籍的真实统计（章数 / 定稿数 / 有效字数 / 进度），键为 bookId。
   * 书架一次性获取，避免逐书调 chapters:stats 的 N+1 IPC。
   */
  statsAll: (): Promise<Record<string, BookStats>> => ipcRenderer.invoke('stats:bookStatsAll'),
  cover: {
    get: (bookId: string): Promise<CoverPayload | null> =>
      ipcRenderer.invoke('books:cover:get', bookId),
    /** 取封面：有缩略图返回缩略图，否则原图；`kind='original'` 即待回填信号 */
    getDisplay: (bookId: string): Promise<CoverDisplayPayload | null> =>
      ipcRenderer.invoke('books:cover:getDisplay', bookId),
    /** data 传 Uint8Array / ArrayBuffer，主进程存为 BLOB；thumb 可选，同事务写入 */
    set: (
      bookId: string,
      mime: string,
      data: Uint8Array,
      thumb?: CoverThumbInput
    ): Promise<boolean> => ipcRenderer.invoke('books:cover:set', bookId, mime, data, thumb),
    /** 写入封面缩略图；已存在不覆盖（幂等），实际写入才为 true */
    setThumb: (bookId: string, thumb: CoverThumbInput): Promise<boolean> =>
      ipcRenderer.invoke('books:cover:setThumb', bookId, thumb),
    delete: (bookId: string): Promise<boolean> => ipcRenderer.invoke('books:cover:delete', bookId)
  }
} satisfies Api['books']
