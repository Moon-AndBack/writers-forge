import type {
  ChapterPin,
  ChapterReplaceAllInput,
  ChapterReplaceAllResult,
  ChapterReplaceInput,
  ChapterReplaceResult,
  ChapterRow,
  ChapterSearchInput,
  ChapterSearchPage,
  ChapterStats,
  ChapterStatus,
  CreateChapterInput,
  CreateVolumeInput,
  DeletedContent,
  ParagraphRow,
  PurgeCounts,
  RenameChapterPatch,
  VolumeDeleteImpact,
  VolumeRow
} from './database'

/**
 * preload 类型域 · 章节通道签名。
 *
 * 自 `window.d.ts` 按域拆出（§3 单文件 ≤500 行），由 `window.d.ts` 的 `Api`
 * 组合导出；与 `index.ts` 的 `api` 对象逐一对应。
 */

/** 段落保存结果：`ok=false` 表示入参非法或章节不存在。 */
interface SaveParagraphsResult {
  ok: boolean
  count?: number
}

export interface ChaptersApi {
  chapters: {
    listVolumes: (bookId: string) => Promise<VolumeRow[]>
    list: (bookId: string) => Promise<ChapterRow[]>
    createVolume: (bookId: string, input?: CreateVolumeInput) => Promise<VolumeRow | null>
    /** 改卷名段（title）；空白归空串。「卷X」编号由渲染层按序号动态拼出 */
    renameVolume: (id: number, title: string) => Promise<VolumeRow | null>
    deleteVolume: (id: number) => Promise<boolean>
    /** 删除卷前的跨域影响预检（章节数 / 大纲条目数）；卷不存在 / 已删 / 未分卷 → null */
    volumeDeleteImpact: (id: number) => Promise<VolumeDeleteImpact | null>
    reorderVolume: (id: number, index: number) => Promise<boolean>
    create: (bookId: string, input: CreateChapterInput) => Promise<ChapterRow | null>
    rename: (id: number, patch: RenameChapterPatch) => Promise<ChapterRow | null>
    /** 改章节状态（两态：draft=草稿 / done=定稿） */
    setStatus: (id: number, status: ChapterStatus) => Promise<ChapterRow | null>
    /** 特殊章置顶 / 置底（'top' | 'bottom'）；普通章 / 不存在返回 null */
    setPin: (id: number, pin: ChapterPin) => Promise<ChapterRow | null>
    delete: (id: number) => Promise<boolean>
    reorder: (id: number, index: number) => Promise<boolean>
    /** 跨卷移动（volumeId 必填，未分卷语义已移除） */
    move: (id: number, volumeId: number) => Promise<boolean>
    /** 读取该章全部段落（idx 升序；documents 域已废除，正文直接归属章节） */
    getParagraphs: (chapterId: number) => Promise<ParagraphRow[]>
    /** 全量重写该章段落（idx 0..n-1）；入参非法 / 章不存在返回 { ok: false } */
    saveParagraphs: (
      chapterId: number,
      paragraphs: Array<{ text: string; contentJson?: string | null }>
    ) => Promise<SaveParagraphsResult>
    stats: (bookId: string) => Promise<ChapterStats>
    /** 下一个默认卷名（「卷X」），供创建前预览 */
    nextVolumeTitle: (bookId: string) => Promise<string>
    /** 下一个默认章名（「第X章」，卷内独立编号）；达上限返回空串 */
    nextChapterTitle: (bookId: string, volumeId: number) => Promise<string>
    /** 回收站内容（只列软删章，含原归属卷名与卷状态） */
    listDeleted: (bookId: string) => Promise<DeletedContent>
    /** 还原章（追加到所属分组末尾） */
    restore: (id: number) => Promise<boolean>
    /** 还原卷及其下软删章 */
    restoreVolume: (id: number) => Promise<boolean>
    /** 彻底删除章（含关联文档） */
    purge: (id: number) => Promise<boolean>
    /** 彻底删除卷（含其下章与文档） */
    purgeVolume: (id: number) => Promise<boolean>
    /** 清空章节回收站（只删章，不动软删卷与大纲条目） */
    purgeAllDeleted: (bookId: string) => Promise<PurgeCounts>
    /** 搜索（本章 / 全书）：子串全表扫描，缓存 + 分页，返回一页命中 */
    search: (bookId: string, input: ChapterSearchInput) => Promise<ChapterSearchPage>
    cancelSearch?: (bookId: string) => void
    /** 单条替换（段落 + 段内偏移）；过期命中返回 replaced=0 */
    replace: (bookId: string, input: ChapterReplaceInput) => Promise<ChapterReplaceResult>
    /** 替换全部（本章 / 全书） */
    replaceAll: (bookId: string, input: ChapterReplaceAllInput) => Promise<ChapterReplaceAllResult>
  }
}
