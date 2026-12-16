import { findNonOverlappingMatches } from './richTextReplace'
import {
  DEFAULT_LIMIT,
  MAX_LIMIT,
  MAX_RESULTS,
  type ChapterSearchHit,
  type ChapterSearchInput,
  type ChapterSearchPage,
  type ScanResult,
  type ScanRow
} from './chapterSearchTypes'

/**
 * 章节「搜索 / 替换」数据层 · 纯扫描与命中计算函数（无数据库 / 缓存状态）。
 *
 * 命中与替换均按 `query.length` 步进（不重叠）：如 "aa" 在 "aaa" 中只算 1 处，
 * 保证「搜索计数」与「替换全部计数」一致。
 */

/** 归一化整数入参到 [min, max]，非法回退 fallback。 */
export function normalizeInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) return fallback
  return Math.min(Math.max(value, min), max)
}

/** 扫描累计器：分批读取与一次性扫描共用同一命中口径。 */
export interface ScanAccumulator {
  hits: ChapterSearchHit[]
  total: number
  truncated: boolean
}

/** 创建空累计器。 */
export function createScanAccumulator(): ScanAccumulator {
  return { hits: [], total: 0, truncated: false }
}

/**
 * 将一批行累计进扫描器：非重叠（`query.length` 步进）累计命中；
 * 超出 `MAX_RESULTS` 后**继续计数**（只累加 `total`、不再构建明细对象，控制内存）。
 */
export function accumulateHits(acc: ScanAccumulator, rows: ScanRow[], query: string): void {
  for (const row of rows) {
    const text = row.text
    if (text === '') continue
    let from = 0
    while (true) {
      const at = text.indexOf(query, from)
      if (at === -1) break
      acc.total += 1
      if (acc.hits.length < MAX_RESULTS) {
        acc.hits.push({
          chapterId: row.chapterId,
          chapterTitle: row.chapterTitle,
          paragraphIdx: row.paragraphIdx,
          start: at,
          end: at + query.length,
          context: text
        })
      } else {
        acc.truncated = true
      }
      from = at + query.length
    }
  }
}

/**
 * 扫描目标范围：非重叠（`query.length` 步进）累计命中。
 * 超出 `MAX_RESULTS` 后**继续计数**，从而一次遍历即得真实总数；
 * `truncated` 表示明细被截断。
 */
export function collectHits(rows: ScanRow[], query: string): ScanResult {
  const acc = createScanAccumulator()
  accumulateHits(acc, rows, query)
  return { hits: acc.hits, total: acc.total, truncated: acc.truncated }
}

/** 分页入参归一化（非法回退默认，与门面既有口径一致）。 */
export function normalizeSearchOffsetLimit(input: Pick<ChapterSearchInput, 'offset' | 'limit'>): {
  offset: number
  limit: number
} {
  return {
    offset: normalizeInt(input.offset, 0, 0, Number.MAX_SAFE_INTEGER),
    limit: normalizeInt(input.limit, DEFAULT_LIMIT, 1, MAX_LIMIT)
  }
}

/** 空搜索页（可选 `cancelled` 标记，不改变既有结果字段）。 */
export function createEmptySearchPage(
  offset: number,
  limit: number,
  cancelled = false
): ChapterSearchPage {
  return {
    items: [],
    total: 0,
    offset,
    limit,
    hasMore: false,
    truncated: false,
    ...(cancelled ? { cancelled: true } : {})
  }
}

/** 从扫描结果切页（与门面既有分页口径一致）。 */
export function buildSearchPage(
  result: ScanResult,
  offset: number,
  limit: number,
  cancelled = false
): ChapterSearchPage {
  const items = result.hits.slice(offset, offset + limit)
  return {
    items,
    total: result.total,
    offset,
    limit,
    hasMore: offset + items.length < result.hits.length,
    truncated: result.truncated,
    ...(cancelled ? { cancelled: true } : {})
  }
}

/** 非重叠统计 query 在 text 中的出现次数。 */
export function countOccurrences(text: string, query: string): number {
  let count = 0
  let from = 0
  while (true) {
    const at = text.indexOf(query, from)
    if (at === -1) break
    count += 1
    from = at + query.length
  }
  return count
}

/** 非重叠替换 query → replacement（与搜索 / JSON 替换同口径：按 query.length 步进）。 */
export function replaceOccurrences(text: string, query: string, replacement: string): string {
  let result = ''
  let from = 0
  for (const at of findNonOverlappingMatches(text, query)) {
    result += text.slice(from, at) + replacement
    from = at + query.length
  }
  result += text.slice(from)
  return result
}
