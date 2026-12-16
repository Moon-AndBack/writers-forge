import { ipcRenderer } from 'electron'
import type { BookStats } from '../../main/database/stats'
import type { Api } from '../types/window'

/**
 * preload · 统计域通道（`stats:*`）。
 *
 * 自 `index.ts` 拆出（§3 单文件 ≤500 行）。签名真源为 `types/window.d.ts` 的
 * `Api['stats']`，此处以 `satisfies` 结构校验。
 */
export const statsApi = {
  /** 全书累计有效字数 */
  totalWords: (): Promise<number> => ipcRenderer.invoke('stats:totalWords'),
  /** 今日写作字数（净增量，展示取 max(0, …)） */
  todayWords: (): Promise<number> => ipcRenderer.invoke('stats:todayWords'),
  /** 连续写作天数 */
  streakDays: (): Promise<number> => ipcRenderer.invoke('stats:streakDays'),
  /** 批量取全部书籍真实统计（键为 bookId） */
  bookStatsAll: (): Promise<Record<string, BookStats>> => ipcRenderer.invoke('stats:bookStatsAll')
} satisfies Api['stats']
