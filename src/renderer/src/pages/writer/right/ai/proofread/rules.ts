import type { Editor } from '@tiptap/core'
import {
  isLongPlan,
  mergeIssues,
  pruneSelection,
  selectionAfterRun
} from '../../../../../../../shared/ai/proofread/rules'
import type { ProofreadIssue, ProofreadSeverity } from './types'

/**
 * 校对状态机的工具：
 * - 纯逻辑（长章判定 / 合并 / 勾选收敛）复用共享模块 `shared/ai/proofread/rules.ts` 并重导出；
 * - 本文件保留依赖编辑器 / `window.api` 的部分（配置检查与按 doc 位置排序）。
 */

export { isLongPlan, mergeIssues, pruneSelection, selectionAfterRun }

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
