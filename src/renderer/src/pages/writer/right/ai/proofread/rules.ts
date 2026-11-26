import type { Editor } from '@tiptap/core'
import { defaultCheckedIds } from './parse'
import {
  DEFAULT_CHECKED_TYPES,
  LONG_CHAPTER_CHARS,
  LONG_CHAPTER_REQUESTS,
  type ProofreadIssue,
  type ProofreadSeverity,
  type SegmentPlan
} from './types'

/**
 * 校对状态机的纯工具：配置检查 / 长章判定 / 结果合并排序 / 勾选集合收敛。
 * 不依赖 React，便于 `useProofreadRun` 与 `useProofread` 共用。
 */

const SEVERITY_RANK: Record<ProofreadSeverity, number> = { high: 3, medium: 2, low: 1 }

export type ConfigCheck = 'ok' | 'noKey' | 'configError'

/** 读 AI 配置，判断密钥是否可用（不读明文）。 */
export async function checkAiConfig(): Promise<ConfigCheck> {
  const api = window.api?.ai
  if (!api) return 'configError'
  try {
    const config = await api.config.get()
    if (!config.hasKey) return 'noKey'
    // 安全存储不可用 / 已存密文无法解密 / 尚未选择模型：都视为配置不可用。
    if (!config.encryptionAvailable || config.keyMasked === '') return 'configError'
    if (config.model.trim() === '') return 'configError'
    return 'ok'
  } catch {
    return 'configError'
  }
}

/** 长章确认：>5 万字或 >10 次请求任一成立。 */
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

/** 按段落 → 段内原文出现位置 → severity 排序（当前 doc 为位置真源）。 */
export function sortIssues(
  doc: Editor['state']['doc'],
  issues: readonly ProofreadIssue[]
): ProofreadIssue[] {
  const positionOf = (issue: ProofreadIssue): number => {
    if (issue.paragraphIndex >= doc.childCount) return Number.MAX_SAFE_INTEGER
    const text = doc.child(issue.paragraphIndex).textContent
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
