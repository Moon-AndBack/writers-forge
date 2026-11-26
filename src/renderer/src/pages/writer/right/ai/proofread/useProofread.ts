import { useCallback, useMemo, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { useTranslation } from 'react-i18next'
import type { ChapterStatus } from '../../../chapters/chapterTree'
import { selectIssueInEditor } from './locate'
import { pruneSelection, selectionAfterRun } from './rules'
import type { SegmentFailure } from './runner'
import { useProofreadRun } from './useProofreadRun'
import type {
  ProofreadBlockReason,
  ProofreadIssue,
  ProofreadProgress,
  ProofreadStatus,
  ProofreadStrength,
  SegmentPlan
} from './types'

/**
 * 章节校对总状态机（运行 + 勾选 / 应用 / 定位）。
 *
 * 挂载在 `AiPanel`（而非 `ProofreadView`）：切页签 / 切回对话时视图会卸载，
 * 但已完成结果要保留；切章 / 切书由运行层按上下文 key 清空。
 */

export interface UseProofreadInput {
  editor: Editor | null
  bookId: string
  chapterId: number | null
  chapterStatus: ChapterStatus | null
  /** 仅校对视图可见时为 true：不可见时只中止在途请求，不清结果。 */
  active: boolean
  /** 聊天生成中：不允许发起校对。 */
  chatBusy: boolean
}

export interface ProofreadController {
  status: ProofreadStatus
  blockReason: ProofreadBlockReason | null
  plan: SegmentPlan | null
  strength: ProofreadStrength
  setStrength: (value: ProofreadStrength) => void
  issues: ProofreadIssue[]
  progress: ProofreadProgress | null
  failures: SegmentFailure[]
  selected: ReadonlySet<string>
  selectedCount: number
  notice: string | null
  stopped: boolean
  confirmOpen: boolean
  start: () => void
  stop: () => void
  retryFailed: () => void
  rerun: () => void
  recheck: () => void
  applySelected: () => void
  locate: (issue: ProofreadIssue) => void
  toggleIssue: (id: string) => void
  selectAllApplicable: () => void
  clearSelection: () => void
  confirmStart: () => void
  cancelConfirm: () => void
}

export function useProofread(input: UseProofreadInput): ProofreadController {
  const { editor } = input
  const { t } = useTranslation('ai')
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [notice, setNotice] = useState<string | null>(null)

  const handleRunStarted = useCallback((mode: 'full' | 'retry'): void => {
    setNotice(null)
    if (mode === 'full') setSelected(new Set())
  }, [])

  const handleCompleted = useCallback(
    (result: { mode: 'full' | 'retry'; issues: ProofreadIssue[]; addedIds: Set<string> }): void => {
      setSelected((previous) =>
        selectionAfterRun(previous, result.issues, result.addedIds, result.mode)
      )
    },
    []
  )

  const run = useProofreadRun({
    ...input,
    onRunStarted: handleRunStarted,
    onCompleted: handleCompleted
  })
  const {
    status,
    blockReason,
    plan,
    strength,
    setStrength,
    issues,
    progress,
    failures,
    stopped,
    confirmOpen,
    start: runStart,
    stop,
    retryFailed: runRetryFailed,
    rerun: runRerun,
    recheck,
    confirmStart: runConfirmStart,
    cancelConfirm,
    applySelectedIssues,
    refreshIssues
  } = run

  const start = useCallback((): void => {
    setNotice(null)
    runStart()
  }, [runStart])

  const retryFailed = useCallback((): void => {
    setNotice(null)
    runRetryFailed()
  }, [runRetryFailed])

  const rerun = useCallback((): void => {
    setNotice(null)
    runRerun()
  }, [runRerun])

  const confirmStart = useCallback((): void => {
    setNotice(null)
    runConfirmStart()
  }, [runConfirmStart])

  const toggleIssue = useCallback(
    (id: string): void => {
      if (!issues.some((issue) => issue.id === id && issue.status === 'ok')) return
      setSelected((previous) => {
        const next = new Set(previous)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        return next
      })
    },
    [issues]
  )

  const selectAllApplicable = useCallback((): void => {
    setSelected(new Set(issues.filter((issue) => issue.status === 'ok').map((issue) => issue.id)))
  }, [issues])

  const clearSelection = useCallback((): void => {
    setSelected(new Set())
  }, [])

  const applySelected = useCallback((): void => {
    if (status !== 'review' || selected.size === 0) {
      setNotice(t('panel.proofread.apply.none'))
      return
    }
    const targets = issues.filter((issue) => selected.has(issue.id))
    const { outcome, next } = applySelectedIssues(targets)
    if (outcome.error !== null) {
      setNotice(
        t(
          outcome.error === 'readonly'
            ? 'panel.proofread.apply.readonly'
            : outcome.error === 'failed'
              ? 'panel.proofread.apply.failed'
              : 'panel.proofread.apply.changed'
        )
      )
      return
    }

    setSelected((previous) => pruneSelection(previous, next))
    const stale = next.filter((issue) => issue.status !== 'ok').length
    if (outcome.appliedIds.length === 0) {
      if (stale === 0) setNotice(t('panel.proofread.apply.none'))
      else if (next.every((issue) => issue.status !== 'ok')) {
        setNotice(t('panel.proofread.apply.allStale'))
      } else {
        setNotice(t('panel.proofread.apply.stale', { count: stale }))
      }
    } else if (stale > 0) {
      setNotice(
        t('panel.proofread.apply.partial', {
          count: outcome.appliedIds.length,
          stale
        })
      )
    } else {
      setNotice(t('panel.proofread.apply.applied', { count: outcome.appliedIds.length }))
    }
  }, [applySelectedIssues, issues, selected, status, t])

  const locate = useCallback(
    (issue: ProofreadIssue): void => {
      if (editor === null || editor.isDestroyed) return
      if (selectIssueInEditor(editor, issue)) {
        setNotice(null)
        return
      }
      setNotice(t('panel.proofread.issue.locateFailed'))
      const next = refreshIssues()
      setSelected((previous) => pruneSelection(previous, next))
    },
    [editor, refreshIssues, t]
  )

  const selectedCount = useMemo(
    () => issues.filter((issue) => issue.status === 'ok' && selected.has(issue.id)).length,
    [issues, selected]
  )

  return {
    status,
    blockReason,
    plan,
    strength,
    setStrength,
    issues,
    progress,
    failures,
    selected,
    selectedCount,
    notice,
    stopped,
    confirmOpen,
    start,
    stop,
    retryFailed,
    rerun,
    recheck,
    applySelected,
    locate,
    toggleIssue,
    selectAllApplicable,
    clearSelection,
    confirmStart,
    cancelConfirm
  }
}
