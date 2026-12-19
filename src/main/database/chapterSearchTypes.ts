/**
 * 章节「搜索 / 替换」数据层 · 公共类型、常量与扫描输入输出定义。
 *
 * 由 `chapterSearch.ts` 拆分而来；公共符号仍由 `chapterSearch.ts` 统一重新导出，调用方无需改动。
 */

/** 搜索范围：本章 / 全书。 */
export type ChapterSearchScope = 'chapter' | 'book'

/** 单条命中：`start` / `end` 为**段内绝对偏移**（UTF-16 code unit，左闭右开），`context` = 该段全文。 */
export interface ChapterSearchHit {
  chapterId: number
  chapterTitle: string
  paragraphIdx: number
  start: number
  end: number
  context: string
}

/** 搜索入参。 */
export interface ChapterSearchInput {
  query: string
  scope: ChapterSearchScope
  /** 本章范围时的当前章 id；全书范围忽略。 */
  currentChapterId: number | null
  offset?: number
  limit?: number
}

/** 搜索分页结果。 */
export interface ChapterSearchPage {
  items: ChapterSearchHit[]
  /** 真实命中总数（不截断）；`items` 明细仍受 `MAX_RESULTS` 限制，见 `truncated`。 */
  total: number
  offset: number
  limit: number
  hasMore: boolean
  /** 命中数达到上限（结果被截断，替换全部仍会处理整本书）。 */
  truncated: boolean
  /** 本次请求已被取消（仅取消路径返回；正常结果不带该字段）。 */
  cancelled?: boolean
}

/** 单条替换入参：定位到具体段落与段内偏移。 */
export interface ChapterReplaceInput {
  query: string
  replacement: string
  chapterId: number
  paragraphIdx: number
  start: number
  end: number
}

/** 单条替换结果。 */
export interface ChapterReplaceResult {
  replaced: number
  chapterId: number | null
}

/** 替换全部入参。 */
export interface ChapterReplaceAllInput {
  query: string
  replacement: string
  scope: ChapterSearchScope
  currentChapterId: number | null
}

/** 替换全部结果。 */
export interface ChapterReplaceAllResult {
  replaced: number
  chapters: number
  chapterIds: number[]
}

/** 替换全部可选控制项（MCP 跳过定稿章 / 取消信号；IPC 不传时行为完全不变）。 */
export interface ChapterReplaceAllOptions {
  skipChapterIds?: ReadonlySet<number>
  signal?: AbortSignal
}

/** 缓存命中上限：单次扫描最多保留的命中数，防止极端高频词撑爆内存。 */
export const MAX_RESULTS = 2000
/** 分页默认 / 上限。 */
export const DEFAULT_LIMIT = 50
export const MAX_LIMIT = 200
/** 缓存条目上限（保留最近若干组 query/scope）。 */
export const MAX_CACHE_ENTRIES = 8

export interface ScanRow {
  chapterId: number
  chapterTitle: string
  paragraphIdx: number
  text: string
}

export interface ScanResult {
  /** 命中明细（最多 `MAX_RESULTS` 条，受截断）。 */
  hits: ChapterSearchHit[]
  /** 真实命中总数（不做截断；仅用于计数展示，「替换全部」据此口径一致）。 */
  total: number
  truncated: boolean
}

export interface CacheEntry {
  version: number
  result: ScanResult
}
