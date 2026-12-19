import Database from 'better-sqlite3'
import { getDatabasePath, getDb } from './index'
import { logger } from '../logger'
import {
  buildSearchPage,
  collectHits,
  createEmptySearchPage,
  normalizeSearchOffsetLimit
} from './chapterSearchCore'
import {
  MAX_CACHE_ENTRIES,
  type CacheEntry,
  type ChapterReplaceAllInput,
  type ChapterReplaceAllOptions,
  type ChapterReplaceAllResult,
  type ChapterReplaceInput,
  type ChapterReplaceResult,
  type ChapterSearchInput,
  type ChapterSearchPage,
  type ChapterSearchScope,
  type ScanResult,
  type ScanRow
} from './chapterSearchTypes'
import {
  replaceAllChapters as replaceAllChaptersImpl,
  replaceHit as replaceHitImpl
} from './chapterSearchReplace'
import {
  invalidateChapterSearchWorkerCache,
  searchChaptersInWorker
} from './chapterSearchWorkerClient'

export type {
  ChapterReplaceAllInput,
  ChapterReplaceAllOptions,
  ChapterReplaceAllResult,
  ChapterReplaceInput,
  ChapterReplaceResult,
  ChapterSearchHit,
  ChapterSearchInput,
  ChapterSearchPage,
  ChapterSearchScope
} from './chapterSearchTypes'

/**
 * 章节「搜索 / 替换」数据层：对 `paragraphs` 做**子串全表扫描**（不引 FTS）。
 *
 * 口径与设计（单书可达千万字）：
 * - **扫描在 worker**：`chapterSearchWorkerClient` 懒启动只读连接 worker，`searchChapters()` 异步返回一页命中；
 *   worker 不可用 / 失败时自动回退本模块同步全表扫描（Phase 1 口径，功能始终可用）；
 * - **SQL 预筛**：范围查询用 `instr(p.text, ?) > 0` 只取含查询词的段落，命中计算在 JS 纯函数完成；
 * - **缓存**：worker 内按查询缓存完整扫描结果（key 含 bookId/scope/章节/query + 失效代数），
 *   主进程本地缓存只服务同步回退；数据变更（段落保存 / 章节结构写 / 替换）经
 *   `invalidateChapterSearchCache()` 同步递增本地代数并通知 worker 失效；
 * - **分页**：缓存整份命中（上限 `MAX_RESULTS`，超出置 `truncated`），按 `offset/limit` 切页返回；
 *   渲染层「可中断」由请求序号丢弃过期响应 + `chapters:cancelSearch` 取消在途任务实现；
 * - **不重叠**：命中与替换均按 `query.length` 步进（如 "aa" 在 "aaa" 中只算 1 处），保证
 *   「搜索计数」与「替换全部计数」一致。
 *
 * 拆分：类型 / 常量见 `chapterSearchTypes.ts`，纯扫描计算见 `chapterSearchCore.ts`，
 * 替换写路径见 `chapterSearchReplace.ts`；本文件保留缓存与查询 / 替换门面并重新导出全部公共符号。
 *
 * 替换落库经 `updateChangedParagraphs` 只更新变化段落（同事务重算 `chapters.word_count`），
 * 并按 chapters IPC 同口径记录「当日净增量」（原文本有效字数 → 落库 → `recordDailyDelta`）。
 * 替换绕开 `chapters:saveParagraphs` 通道，故在落库前**自行**做单篇上限校验（W10 遗留补齐）。
 */

/** 章节搜索域日志 scope。 */
const log = logger.scope('chapterSearch')

/** 数据版本：任何相关写操作自增，使旧缓存失效。 */
let cacheVersion = 0
const scanCache = new Map<string, CacheEntry>()

/** 失效搜索缓存（段落保存 / 章节结构写 / 替换后调用；同时通知 worker 失效）。 */
export function invalidateChapterSearchCache(): void {
  cacheVersion += 1
  scanCache.clear()
  invalidateChapterSearchWorkerCache()
}

function cacheKey(
  bookId: string,
  scope: ChapterSearchScope,
  currentChapterId: number | null,
  query: string
): string {
  return `${bookId}\u0000${scope}\u0000${currentChapterId ?? ''}\u0000${query}`
}

/** 取（并缓存）一次扫描结果。 */
function getScan(
  bookId: string,
  scope: ChapterSearchScope,
  currentChapterId: number | null,
  query: string
): ScanResult {
  const key = cacheKey(bookId, scope, currentChapterId, query)
  const cached = scanCache.get(key)
  if (cached && cached.version === cacheVersion) {
    // 真 LRU：命中后移到末尾，刷新最近使用顺序。
    scanCache.delete(key)
    scanCache.set(key, cached)
    return cached.result
  }

  const db = getDb()
  let rows: ScanRow[]
  if (scope === 'chapter') {
    if (currentChapterId === null) {
      rows = []
    } else {
      const statement: Database.Statement<[number, string, string], ScanRow> = db.prepare(
        `SELECT c.id AS chapterId, c.title AS chapterTitle,
                p.idx AS paragraphIdx, p.text AS text
         FROM paragraphs p JOIN chapters c ON c.id = p.chapter_id
         WHERE c.id = ? AND c.book_id = ? AND c.deleted_at IS NULL AND instr(p.text, ?) > 0
         ORDER BY p.idx ASC`
      )
      rows = statement.all(currentChapterId, bookId, query)
    }
  } else {
    const statement: Database.Statement<[string, string], ScanRow> = db.prepare(
      `SELECT c.id AS chapterId, c.title AS chapterTitle,
              p.idx AS paragraphIdx, p.text AS text
       FROM paragraphs p JOIN chapters c ON c.id = p.chapter_id
       WHERE c.book_id = ? AND c.deleted_at IS NULL AND instr(p.text, ?) > 0
       ORDER BY c.sort_order, c.id, p.idx ASC`
    )
    rows = statement.all(bookId, query)
  }

  const result = collectHits(rows, query)
  // LRU：超上限时淘汰最久未使用的一条（Map 迭代顺序首项）。
  if (scanCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = scanCache.keys().next().value
    if (oldest !== undefined) scanCache.delete(oldest)
  }
  scanCache.set(key, { version: cacheVersion, result })
  return result
}

/** 同步扫描实现（Phase 1 口径；worker 不可用 / 失败时回退）。 */
function searchChaptersSync(bookId: string, input: ChapterSearchInput): ChapterSearchPage {
  const { offset, limit } = normalizeSearchOffsetLimit(input)
  const empty = createEmptySearchPage(offset, limit)
  if (bookId === '' || input.query === '') return empty
  if (input.scope === 'chapter' && !input.currentChapterId) return empty

  const result = getScan(bookId, input.scope, input.currentChapterId, input.query)
  return buildSearchPage(result, offset, limit)
}

/** 搜索取消选项（IPC 按发送者取消旧请求）。 */
export interface ChapterSearchRequestOptions {
  signal?: AbortSignal
}

/**
 * 搜索：返回一页命中；query 为空 / bookId 为空 / 本章范围无当前章 → 空页。
 * 经 worker 只读连接扫描，失败自动回退主进程同步扫描。
 */
export async function searchChapters(
  bookId: string,
  input: ChapterSearchInput,
  options?: ChapterSearchRequestOptions
): Promise<ChapterSearchPage> {
  const { offset, limit } = normalizeSearchOffsetLimit(input)
  const empty = createEmptySearchPage(offset, limit)
  const signal = options?.signal
  if (signal?.aborted) return createEmptySearchPage(offset, limit, true)
  if (bookId === '' || input.query === '') return empty
  if (input.scope === 'chapter' && !input.currentChapterId) return empty

  try {
    return await searchChaptersInWorker(getDatabasePath(), bookId, input, signal)
  } catch (error) {
    if (signal?.aborted) return createEmptySearchPage(offset, limit, true)
    log.warn('章节搜索 worker 不可用，回退主进程同步扫描', { bookId, error })
    return searchChaptersSync(bookId, input)
  }
}

/**
 * 单条替换门面：执行替换写路径，成功后失效搜索缓存
 * （缓存状态保留在本模块，避免与 `chapterSearchReplace.ts` 循环依赖）。
 */
export function replaceHit(bookId: string, input: ChapterReplaceInput): ChapterReplaceResult {
  const result = replaceHitImpl(bookId, input)
  if (result.replaced > 0) invalidateChapterSearchCache()
  return result
}

/**
 * 替换全部门面：执行替换写路径，有章节落库后失效搜索缓存
 * （缓存状态保留在本模块，避免与 `chapterSearchReplace.ts` 循环依赖）。
 */
export function replaceAllChapters(
  bookId: string,
  input: ChapterReplaceAllInput,
  options?: ChapterReplaceAllOptions
): ChapterReplaceAllResult {
  const result = replaceAllChaptersImpl(bookId, input, options)
  if (result.chapterIds.length > 0) invalidateChapterSearchCache()
  return result
}
