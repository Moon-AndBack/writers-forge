/**
 * 实体匹配批量管线（伏笔卡片 / 剧情时间线场景卡共用）。
 *
 * 口径：
 * - 一次加载仅 1 次 `entities:revision` + 至多 1 次 `entities:matchMany`；
 * - 先查调用方持有的 `ParagraphMatchCache`（键 = 书籍 + 词表版本 + 文本），
 *   未命中的文本再交给批量通道，并写回缓存；
 * - 所有异步回调经 `isCurrent()`（调用方 `seq` 守卫）确认仍为最新一轮，
 *   乱序 / 过期响应一律丢弃；IPC 失败交回 `onError`。
 *
 * 缓存实例由调用方各自持有（互不共享），本模块只负责调度。
 */
import type { EntityMatch } from '../../../../../preload/types/entities'

/** 管线所需的最小缓存接口；`ParagraphMatchCache<EntityMatch[]>` 与 `ParagraphMatchCache<PlotBodyEntity[]>` 均满足。 */
export interface EntityMatchCache<TMatch> {
  get(bookId: string, revision: string, text: string): TMatch[] | undefined
  set(bookId: string, revision: string, text: string, value: TMatch[]): void
}

export interface EntityMatchPipelineOptions<TMatch> {
  bookId: string
  uniqueTexts: readonly string[]
  cache: EntityMatchCache<TMatch>
  /** 将 `matchMany` 返回的 `EntityMatch[]` 规整为调用方缓存元素类型（结构兼容时可直接原样返回）。 */
  adaptMatches: (matches: EntityMatch[]) => TMatch[]
  /** 本轮请求是否仍为最新（调用方 seq 守卫）。 */
  isCurrent: () => boolean
  /** 全部文本匹配完成（缓存命中或批量补全）后回调；调用时已确认仍为最新。 */
  onResults: (results: ReadonlyMap<string, TMatch[]>) => void
  /** revision / matchMany 失败时回调；调用时已确认仍为最新。 */
  onError: () => void
}

/** 查词表版本 → 缓存命中 / 批量补全 → 回调结果；全链路带调用方 seq 守卫。 */
export function runEntityMatchPipeline<TMatch>({
  bookId,
  uniqueTexts,
  cache,
  adaptMatches,
  isCurrent,
  onResults,
  onError
}: EntityMatchPipelineOptions<TMatch>): void {
  void window.api.entities
    .revision(bookId)
    .then((revision) => {
      if (!isCurrent()) return
      const results = new Map<string, TMatch[]>()
      const missing: string[] = []
      for (const text of uniqueTexts) {
        const cached = cache.get(bookId, revision, text)
        if (cached !== undefined) results.set(text, cached)
        else missing.push(text)
      }
      if (missing.length === 0) {
        onResults(results)
        return
      }
      void window.api.entities
        .matchMany(bookId, missing)
        .then((batches) => {
          if (!isCurrent()) return
          batches.forEach((matches, index) => {
            const text = missing[index]
            if (text === undefined) return
            const adapted = adaptMatches(matches)
            cache.set(bookId, revision, text, adapted)
            results.set(text, adapted)
          })
          onResults(results)
        })
        .catch(() => {
          if (isCurrent()) onError()
        })
    })
    .catch(() => {
      if (isCurrent()) onError()
    })
}
