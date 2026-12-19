import { countOccurrences, defaultCheckedIds } from './parse'
import type { ParagraphSnapshot } from './segment'
import {
  DEFAULT_CHECKED_TYPES,
  LONG_CHAPTER_CHARS,
  LONG_CHAPTER_REQUESTS,
  type ProofreadIssue,
  type ProofreadSeverity,
  type SegmentPlan
} from './types'

/**
 * 校对的跨层纯逻辑：重试码集合、长章判定、结果合并 / 勾选收敛、基于纯文本段落快照的
 * 状态刷新（含 overlap 标定）与排序。不依赖 React / ProseMirror / Electron。
 *
 * 渲染层 `rules.ts` 重导出本文件的纯工具；`locate.ts` 的编辑器定位仍保留自己的区间计算，
 * 但 overlap 标定复用本文件 `applyOverlapStatuses`，保证两处规则一致。
 */

/** 可自动重试的错误码：网络 / 超时 / 上游 / 输出不可解析（其余不重试）。 */
export const RETRYABLE_PROOFREAD_CODES: ReadonlySet<string> = new Set([
  'network',
  'timeout',
  'upstream',
  'invalid_response'
])

const SEVERITY_RANK: Record<ProofreadSeverity, number> = { high: 3, medium: 2, low: 1 }

/** 长章确认 / 拒绝阈值：>5 万字或 >10 次请求任一成立。 */
export function isLongPlan(plan: SegmentPlan): boolean {
  return plan.totalChars > LONG_CHAPTER_CHARS || plan.segments.length > LONG_CHAPTER_REQUESTS
}

/** 合并同 id 条目（重试可能返回同一段的新结果）；后到者覆盖。 */
export function mergeIssues(
  base: readonly ProofreadIssue[],
  incoming: readonly ProofreadIssue[]
): ProofreadIssue[] {
  if (incoming.length === 0) return [...base]
  const byId = new Map(base.map((issue) => [issue.id, issue]))
  for (const issue of incoming) byId.set(issue.id, issue)
  return [...byId.values()]
}

/** 收敛勾选集合：只保留仍可应用（ok）的条目。 */
export function pruneSelection(
  previous: ReadonlySet<string>,
  issues: readonly ProofreadIssue[]
): Set<string> {
  const valid = new Set(issues.filter((issue) => issue.status === 'ok').map((issue) => issue.id))
  return new Set([...previous].filter((id) => valid.has(id)))
}

/**
 * 一轮结束后的默认勾选：
 * - 全量重跑：所有 ok + 硬错误类型；
 * - 失败段重试：保留用户原勾选，只为新增条目补默认勾选（不重新勾上用户取消的）。
 */
export function selectionAfterRun(
  previous: ReadonlySet<string>,
  issues: readonly ProofreadIssue[],
  addedIds: ReadonlySet<string>,
  mode: 'full' | 'retry'
): Set<string> {
  const next = pruneSelection(previous, issues)
  const candidates = mode === 'full' ? issues : issues.filter((issue) => addedIds.has(issue.id))
  for (const id of defaultCheckedIds(candidates, DEFAULT_CHECKED_TYPES)) next.add(id)
  return next
}

/** 同段区间（相对段首，半开区间）。 */
export interface ProofreadIssueRange {
  from: number
  to: number
}

/**
 * 用当前区间重新计算同段重叠（规则与渲染层 `locate.refreshIssueStatuses` 一致）。
 *
 * 重叠规则：同段按 from 升序，保留第一条；与已保留区间相交（from < 上一条 to）的
 * 后续条目标 `overlap`（不更新 lastTo）。不同段落天然不相交，无需跨段比较。
 */
export function applyOverlapStatuses(
  issues: readonly ProofreadIssue[],
  rangeOf: (issue: ProofreadIssue) => ProofreadIssueRange | null
): ProofreadIssue[] {
  const next = issues.map((issue) => ({ ...issue }))
  const byParagraph = new Map<number, ProofreadIssue[]>()

  for (const issue of next) {
    if (issue.status !== 'ok') continue
    const list = byParagraph.get(issue.paragraphIndex)
    if (list === undefined) byParagraph.set(issue.paragraphIndex, [issue])
    else list.push(issue)
  }

  for (const list of byParagraph.values()) {
    list.sort((a, b) => (rangeOf(a)?.from ?? 0) - (rangeOf(b)?.from ?? 0))
    let lastTo = -1
    for (const issue of list) {
      const range = rangeOf(issue)
      if (range === null) continue
      if (range.from < lastTo) issue.status = 'overlap'
      else lastTo = range.to
    }
  }

  return next
}

/**
 * 基于纯文本段落快照重新判定全部条目状态并标定 overlap。
 *
 * 规则与渲染层 `locate.ts` 一致：原文为空 / 含换行 / 找不到对应段落 → `invalid`；
 * 出现 0 次 → `invalid`；出现 2 次及以上 → `ambiguous`；唯一出现 → `ok` 后参与同段 overlap。
 */
export function refreshIssueStatusesForParagraphs(
  paragraphs: readonly ParagraphSnapshot[],
  issues: readonly ProofreadIssue[]
): ProofreadIssue[] {
  const textByIndex = new Map(paragraphs.map((paragraph) => [paragraph.index, paragraph.text]))
  const ranges = new Map<string, ProofreadIssueRange>()

  const mapped = issues.map((issue) => {
    const text = textByIndex.get(issue.paragraphIndex)
    if (text === undefined || issue.original === '' || /[\r\n]/.test(issue.original)) {
      return { ...issue, status: 'invalid' as const }
    }
    const occurrences = countOccurrences(text, issue.original)
    if (occurrences === 0) return { ...issue, status: 'invalid' as const }
    if (occurrences > 1) return { ...issue, status: 'ambiguous' as const }
    const at = text.indexOf(issue.original)
    ranges.set(issue.id, { from: at, to: at + issue.original.length })
    return { ...issue, status: 'ok' as const }
  })

  return applyOverlapStatuses(mapped, (issue) => ranges.get(issue.id) ?? null)
}

/** 按段落 → 段内原文首次出现位置 → severity 降序排序（纯文本段落快照版）。 */
export function sortIssuesByParagraphs(
  paragraphs: readonly ParagraphSnapshot[],
  issues: readonly ProofreadIssue[]
): ProofreadIssue[] {
  const textByIndex = new Map(paragraphs.map((paragraph) => [paragraph.index, paragraph.text]))
  const positionOf = (issue: ProofreadIssue): number => {
    const text = textByIndex.get(issue.paragraphIndex)
    if (text === undefined) return Number.MAX_SAFE_INTEGER
    const at = text.indexOf(issue.original)
    return at < 0 ? Number.MAX_SAFE_INTEGER : at
  }
  return [...issues].sort((a, b) => {
    if (a.paragraphIndex !== b.paragraphIndex) return a.paragraphIndex - b.paragraphIndex
    const diff = positionOf(a) - positionOf(b)
    if (diff !== 0) return diff
    return SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]
  })
}

/** 主进程校对服务收尾：重算状态（含 overlap）并排序。 */
export function finalizeProofreadIssues(
  paragraphs: readonly ParagraphSnapshot[],
  issues: readonly ProofreadIssue[]
): ProofreadIssue[] {
  return sortIssuesByParagraphs(paragraphs, refreshIssueStatusesForParagraphs(paragraphs, issues))
}
