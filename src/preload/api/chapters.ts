import { ipcRenderer } from 'electron'
import type {
  ChapterPin,
  ChapterRow,
  ChapterStats,
  ChapterStatus,
  CreateChapterInput,
  CreateVolumeInput,
  RenameChapterPatch,
  VolumeDeleteImpact,
  VolumeRow
} from '../../main/database/chapters'
import type { DeletedContent, PurgeCounts } from '../../main/database/chapterTrash'
import type {
  ChapterReplaceAllInput,
  ChapterReplaceAllResult,
  ChapterReplaceInput,
  ChapterReplaceResult,
  ChapterSearchInput,
  ChapterSearchPage
} from '../../main/database/chapterSearch'
import type { ParagraphRow } from '../../main/database/paragraphs'
import type { Api } from '../types/window'

/**
 * preload · 章节域通道（`chapters:*`）。
 *
 * 自 `index.ts` 拆出（§3 单文件 ≤500 行）。签名真源为 `types/window.d.ts` 的
 * `Api['chapters']`，此处以 `satisfies` 结构校验。
 */
export const chaptersApi = {
  listVolumes: (bookId: string): Promise<VolumeRow[]> =>
    ipcRenderer.invoke('chapters:listVolumes', bookId),
  list: (bookId: string): Promise<ChapterRow[]> => ipcRenderer.invoke('chapters:list', bookId),
  createVolume: (bookId: string, input?: CreateVolumeInput): Promise<VolumeRow | null> =>
    ipcRenderer.invoke('chapters:createVolume', bookId, input ?? {}),
  /** 改卷名段（title）；空白归空串。「卷X」编号由渲染层按序号动态拼出 */
  renameVolume: (id: number, title: string): Promise<VolumeRow | null> =>
    ipcRenderer.invoke('chapters:renameVolume', id, title),
  deleteVolume: (id: number): Promise<boolean> => ipcRenderer.invoke('chapters:deleteVolume', id),
  /** 删除卷前的跨域影响预检（章节数 / 大纲条目数）；卷不存在 / 已删 / 未分卷 → null */
  volumeDeleteImpact: (id: number): Promise<VolumeDeleteImpact | null> =>
    ipcRenderer.invoke('chapters:volumeDeleteImpact', id),
  reorderVolume: (id: number, index: number): Promise<boolean> =>
    ipcRenderer.invoke('chapters:reorderVolume', id, index),
  create: (bookId: string, input: CreateChapterInput): Promise<ChapterRow | null> =>
    ipcRenderer.invoke('chapters:create', bookId, input),
  rename: (id: number, patch: RenameChapterPatch): Promise<ChapterRow | null> =>
    ipcRenderer.invoke('chapters:rename', id, patch),
  setStatus: (id: number, status: ChapterStatus): Promise<ChapterRow | null> =>
    ipcRenderer.invoke('chapters:setStatus', id, status),
  /** 特殊章置顶 / 置底（'top' | 'bottom'）；普通章 / 不存在返回 null */
  setPin: (id: number, pin: ChapterPin): Promise<ChapterRow | null> =>
    ipcRenderer.invoke('chapters:setPin', id, pin),
  delete: (id: number): Promise<boolean> => ipcRenderer.invoke('chapters:delete', id),
  reorder: (id: number, index: number): Promise<boolean> =>
    ipcRenderer.invoke('chapters:reorder', id, index),
  /** 跨卷移动（volumeId 必填，未分卷语义已移除） */
  move: (id: number, volumeId: number): Promise<boolean> =>
    ipcRenderer.invoke('chapters:move', id, volumeId),
  /** 读取该章全部段落（idx 升序；documents 域已废除，正文直接归属章节） */
  getParagraphs: (chapterId: number): Promise<ParagraphRow[]> =>
    ipcRenderer.invoke('chapters:getParagraphs', chapterId),
  /** 全量重写该章段落（idx 0..n-1）；入参非法 / 章不存在 / 超单篇上限返回 { ok: false } */
  saveParagraphs: (
    chapterId: number,
    paragraphs: Array<{ text: string; contentJson?: string | null }>
  ): Promise<{ ok: boolean; count?: number }> =>
    ipcRenderer.invoke('chapters:saveParagraphs', chapterId, paragraphs),
  stats: (bookId: string): Promise<ChapterStats> => ipcRenderer.invoke('chapters:stats', bookId),
  nextVolumeTitle: (bookId: string): Promise<string> =>
    ipcRenderer.invoke('chapters:nextVolumeTitle', bookId),
  /** 下一个默认章名（卷内独立编号）；达卷内上限返回空串 */
  nextChapterTitle: (bookId: string, volumeId: number): Promise<string> =>
    ipcRenderer.invoke('chapters:nextChapterTitle', bookId, volumeId),
  listDeleted: (bookId: string): Promise<DeletedContent> =>
    ipcRenderer.invoke('chapters:listDeleted', bookId),
  restore: (id: number): Promise<boolean> => ipcRenderer.invoke('chapters:restore', id),
  restoreVolume: (id: number): Promise<boolean> => ipcRenderer.invoke('chapters:restoreVolume', id),
  purge: (id: number): Promise<boolean> => ipcRenderer.invoke('chapters:purge', id),
  purgeVolume: (id: number): Promise<boolean> => ipcRenderer.invoke('chapters:purgeVolume', id),
  purgeAllDeleted: (bookId: string): Promise<PurgeCounts> =>
    ipcRenderer.invoke('chapters:purgeAllDeleted', bookId),
  /** 搜索（本章 / 全书）：子串全表扫描，缓存 + 分页，返回一页命中 */
  search: (bookId: string, input: ChapterSearchInput): Promise<ChapterSearchPage> =>
    ipcRenderer.invoke('chapters:search', bookId, input),
  cancelSearch: (bookId: string): void => {
    ipcRenderer.send('chapters:cancelSearch', bookId)
  },
  /** 单条替换（定位到具体段落 + 段内偏移）；过期命中返回 replaced=0 */
  replace: (bookId: string, input: ChapterReplaceInput): Promise<ChapterReplaceResult> =>
    ipcRenderer.invoke('chapters:replace', bookId, input),
  /** 替换全部（本章 / 全书）；返回替换命中总数 / 受影响章数 / 章 id */
  replaceAll: (bookId: string, input: ChapterReplaceAllInput): Promise<ChapterReplaceAllResult> =>
    ipcRenderer.invoke('chapters:replaceAll', bookId, input)
} satisfies Api['chapters']
