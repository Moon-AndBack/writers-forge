import type { Editor } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import { AI_APPLY_META } from '@renderer/shell/writingSession'
import { countOccurrences } from './parse'
import type { ProofreadIssue, ProofreadIssueStatus } from './types'

/**
 * 校对条目 → 编辑器位置 / 批量应用（纯函数 + 一次事务）。
 *
 * 位置口径与 `useChapterLocate` 一致：顶层段落绝对起点 = 1 + 前置段落 nodeSize 之和，
 * 段内文本起点再 +1。定位以 `original` 在段落内唯一出现为前提；正文改动后
 * `refreshIssueStatuses` 会把失效条目降级为 invalid / ambiguous / overlap。
 */

/** 应用前的上下文校验快照（chapterId 与生成结果时一致，段落数未变）。 */
export interface ApplyGuard {
  chapterId: number
  expectedChapterId: number
  docChildCount: number
}

export type ApplyError = 'readonly' | 'chapterChanged' | 'docChanged' | 'failed'

export interface ApplyOutcome {
  appliedIds: string[]
  /** 未应用（失效 / 歧义 / 重叠）的条目 id。 */
  staleIds: string[]
  error: ApplyError | null
}

export interface IssueRange {
  from: number
  to: number
}

/** 顶层段落绝对起点（越界返回 null）。 */
export function paragraphStart(doc: ProseMirrorNode, index: number): number | null {
  if (!Number.isInteger(index) || index < 0 || index >= doc.childCount) return null
  let start = 1
  for (let i = 0; i < index; i += 1) start += doc.child(i).nodeSize
  return start
}

function locateWithStatus(
  doc: ProseMirrorNode,
  issue: ProofreadIssue
): { status: ProofreadIssueStatus; range: IssueRange | null } {
  if (issue.original === '' || /[\r\n]/.test(issue.original)) {
    return { status: 'invalid', range: null }
  }
  const start = paragraphStart(doc, issue.paragraphIndex)
  if (start === null) return { status: 'invalid', range: null }
  const node = doc.child(issue.paragraphIndex)
  if (!node.isTextblock) return { status: 'invalid', range: null }

  const text = node.textContent
  const occurrences = countOccurrences(text, issue.original)
  if (occurrences === 0) return { status: 'invalid', range: null }
  if (occurrences > 1) return { status: 'ambiguous', range: null }

  const at = text.indexOf(issue.original)
  const from = start + 1 + at
  return { status: 'ok', range: { from, to: from + issue.original.length } }
}

/** 只取唯一匹配的文档区间（歧义 / 失效返回 null）。 */
export function locateIssueRange(doc: ProseMirrorNode, issue: ProofreadIssue): IssueRange | null {
  return locateWithStatus(doc, issue).range
}

/**
 * 用当前 doc 重新判定全部条目状态，并计算同段重叠。
 *
 * 重叠规则：同段按 from 升序，保留第一条；与已保留区间相交（from < 上一条 to）的
 * 后续条目标 `overlap`。不同段落天然不相交，无需跨段比较。
 */
export function refreshIssueStatuses(
  doc: ProseMirrorNode,
  issues: readonly ProofreadIssue[]
): ProofreadIssue[] {
  const ranges = new Map<string, IssueRange>()
  const next = issues.map((issue) => {
    const located = locateWithStatus(doc, issue)
    if (located.range !== null) ranges.set(issue.id, located.range)
    return { ...issue, status: located.status }
  })

  const byParagraph = new Map<number, ProofreadIssue[]>()
  for (const issue of next) {
    if (issue.status !== 'ok') continue
    const list = byParagraph.get(issue.paragraphIndex)
    if (list === undefined) byParagraph.set(issue.paragraphIndex, [issue])
    else list.push(issue)
  }

  for (const list of byParagraph.values()) {
    list.sort((a, b) => (ranges.get(a.id)?.from ?? 0) - (ranges.get(b.id)?.from ?? 0))
    let lastTo = -1
    for (const issue of list) {
      const range = ranges.get(issue.id)
      if (range === undefined) continue
      if (range.from < lastTo) issue.status = 'overlap'
      else lastTo = range.to
    }
  }

  return next
}

/**
 * 将单条建议定位到正文（不抢焦点）。
 *
 * 只改 PM 选区并滚动；`view.focus()` 留给用户自己点正文，避免面板输入框失焦。
 */
export function selectIssueInEditor(editor: Editor | null, issue: ProofreadIssue): boolean {
  if (editor === null || editor.isDestroyed || !editor.isInitialized) return false
  const range = locateIssueRange(editor.state.doc, issue)
  if (range === null) return false

  const { state, view } = editor
  const tr = state.tr.setSelection(TextSelection.create(state.doc, range.from, range.to))
  tr.scrollIntoView()
  view.dispatch(tr)
  return true
}

/**
 * 应用勾选条目：一次事务、按 from 降序写入，天然只占一步撤销。
 *
 * 校验顺序：编辑器可编辑 → 章节未变 → 段落数未变 → 逐条重新定位。
 * 返回实际应用 / 失效的 id；`error` 非空表示整批未写入。
 */
export function applyIssues(
  editor: Editor | null,
  issues: readonly ProofreadIssue[],
  guard: ApplyGuard
): ApplyOutcome {
  if (editor === null || editor.isDestroyed || !editor.isInitialized || !editor.isEditable) {
    return { appliedIds: [], staleIds: issues.map((issue) => issue.id), error: 'readonly' }
  }
  if (guard.chapterId !== guard.expectedChapterId) {
    return { appliedIds: [], staleIds: issues.map((issue) => issue.id), error: 'chapterChanged' }
  }

  const doc = editor.state.doc
  if (doc.childCount !== guard.docChildCount) {
    return { appliedIds: [], staleIds: issues.map((issue) => issue.id), error: 'docChanged' }
  }

  const refreshed = refreshIssueStatuses(doc, issues)
  const staleIds = refreshed.filter((issue) => issue.status !== 'ok').map((issue) => issue.id)
  const applicable = refreshed
    .filter((issue) => issue.status === 'ok')
    .map((issue) => ({ issue, range: locateIssueRange(doc, issue) }))
    .filter((item): item is { issue: ProofreadIssue; range: IssueRange } => item.range !== null)
    .sort((a, b) => b.range.from - a.range.from)

  if (applicable.length === 0) return { appliedIds: [], staleIds, error: null }

  try {
    const tr = editor.state.tr
    for (const { issue, range } of applicable) {
      if (issue.replacement === '') tr.delete(range.from, range.to)
      else tr.insertText(issue.replacement, range.from, range.to)
    }
    tr.setMeta(AI_APPLY_META, true)
    editor.view.dispatch(tr)
    return { appliedIds: applicable.map((item) => item.issue.id), staleIds, error: null }
  } catch {
    return {
      appliedIds: [],
      staleIds: [...staleIds, ...applicable.map((item) => item.issue.id)],
      error: 'failed'
    }
  }
}
