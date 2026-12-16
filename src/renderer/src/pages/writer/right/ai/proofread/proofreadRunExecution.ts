import type { Dispatch, SetStateAction } from 'react'
import type { Editor } from '@tiptap/core'
import { applyIssues, refreshIssueStatuses } from './locate'
import type { ApplyGuard, ApplyOutcome } from './locate'
import type { ProofreadRunInput } from './proofreadRunTypes'
import { createBatchId, runProofreadBatch } from './runner'
import type { SegmentFailure } from './runner'
import { mergeIssues, sortIssues } from './rules'
import type {
  ProofreadIssue,
  ProofreadProgress,
  ProofreadStatus,
  ProofreadStrength,
  SegmentPlan
} from './types'

export interface LaunchProofreadRunParams {
  mode: 'full' | 'retry'
  target: SegmentPlan
  failures: readonly SegmentFailure[]
  editor: Editor
  chapterId: number
  strength: ProofreadStrength
  cancelRun: (discard: boolean) => void
  issuesRef: { current: ProofreadIssue[] }
  runTokenRef: { current: number }
  runRef: { current: { controller: AbortController; token: number } | null }
  guardRef: { current: ApplyGuard | null }
  commitIssues: (next: ProofreadIssue[]) => void
  setIssues: Dispatch<SetStateAction<ProofreadIssue[]>>
  setFailures: Dispatch<SetStateAction<SegmentFailure[]>>
  setProgress: Dispatch<SetStateAction<ProofreadProgress | null>>
  setStopped: Dispatch<SetStateAction<boolean>>
  setConfirmOpen: Dispatch<SetStateAction<boolean>>
  setStatus: Dispatch<SetStateAction<ProofreadStatus>>
  onRunStarted: ProofreadRunInput['onRunStarted']
  onCompleted: ProofreadRunInput['onCompleted']
}

export function launchProofreadRun(params: LaunchProofreadRunParams): void {
  const {
    mode,
    target,
    failures,
    editor,
    chapterId,
    strength,
    cancelRun,
    issuesRef,
    runTokenRef,
    runRef,
    guardRef,
    commitIssues,
    setIssues,
    setFailures,
    setProgress,
    setStopped,
    setConfirmOpen,
    setStatus,
    onRunStarted,
    onCompleted
  } = params

  const source =
    mode === 'retry'
      ? target.segments.filter((segment) =>
          failures.some((failure) => failure.segmentIndex === segment.index)
        )
      : target.segments
  if (source.length === 0) return

  cancelRun(true)
  const controller = new AbortController()
  const token = runTokenRef.current + 1
  runTokenRef.current = token
  runRef.current = { controller, token }
  guardRef.current = {
    chapterId,
    expectedChapterId: chapterId,
    docChildCount: editor.state.doc.childCount
  }

  setStatus('running')
  setStopped(false)
  setConfirmOpen(false)
  setProgress({ completed: 0, total: source.length, failed: 0 })
  if (mode === 'full') {
    issuesRef.current = []
    setIssues([])
    setFailures([])
  }
  onRunStarted?.(mode)

  void runProofreadBatch({
    batchId: createBatchId(),
    segments: source,
    strength,
    signal: controller.signal,
    onProgress: (next) => {
      if (runTokenRef.current === token) setProgress(next)
    },
    onSegmentResult: (result) => {
      if (runTokenRef.current !== token || result.issues.length === 0) return
      const doc = editor.isDestroyed ? null : editor.state.doc
      const merged = mergeIssues(issuesRef.current, result.issues)
      commitIssues(doc === null ? merged : sortIssues(doc, merged))
    }
  }).then((result) => {
    if (runTokenRef.current !== token) return
    runRef.current = null

    const doc = editor.isDestroyed ? null : editor.state.doc
    const refreshed =
      doc === null
        ? issuesRef.current
        : sortIssues(doc, refreshIssueStatuses(doc, issuesRef.current))
    commitIssues(refreshed)
    setProgress(result.progress)
    setStopped(result.aborted)
    const settled = new Set(result.settled)
    setFailures((previous) =>
      mode === 'retry'
        ? [...previous.filter((failure) => !settled.has(failure.segmentIndex)), ...result.failures]
        : result.failures
    )
    setStatus('review')
    onCompleted?.({
      mode,
      issues: refreshed,
      addedIds: new Set(result.issues.map((issue) => issue.id))
    })
  })
}

export interface ApplyProofreadTargetsParams {
  targets: readonly ProofreadIssue[]
  editor: Editor | null
  chapterId: number | null
  guardRef: { current: ApplyGuard | null }
  issuesRef: { current: ProofreadIssue[] }
  commitIssues: (next: ProofreadIssue[]) => void
  refreshIssues: () => ProofreadIssue[]
  setStatus: Dispatch<SetStateAction<ProofreadStatus>>
}

export function applyProofreadTargets(params: ApplyProofreadTargetsParams): {
  outcome: ApplyOutcome
  next: ProofreadIssue[]
} {
  const {
    targets,
    editor,
    chapterId,
    guardRef,
    issuesRef,
    commitIssues,
    refreshIssues,
    setStatus
  } = params
  const guard = guardRef.current
  if (
    guard === null ||
    editor === null ||
    editor.isDestroyed ||
    chapterId === null ||
    targets.length === 0
  ) {
    return {
      outcome: { appliedIds: [], staleIds: [], error: 'chapterChanged' },
      next: issuesRef.current
    }
  }

  setStatus('applying')
  const outcome = applyIssues(editor, targets, { ...guard, chapterId })
  if (outcome.error !== null) {
    // 正文段落数变了：用当前 doc 重新定位，让失效条目标灰。
    if (outcome.error === 'docChanged') refreshIssues()
    setStatus('review')
    return { outcome, next: issuesRef.current }
  }

  const applied = new Set(outcome.appliedIds)
  const remaining = issuesRef.current.filter((issue) => !applied.has(issue.id))
  const next = editor.isDestroyed
    ? remaining
    : sortIssues(editor.state.doc, refreshIssueStatuses(editor.state.doc, remaining))
  commitIssues(next)
  setStatus('review')
  return { outcome, next }
}
