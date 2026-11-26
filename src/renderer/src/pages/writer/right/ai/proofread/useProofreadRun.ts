import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Editor } from '@tiptap/core'
import type { ChapterStatus } from '../../../chapters/chapterTree'
import { applyIssues, refreshIssueStatuses } from './locate'
import type { ApplyGuard, ApplyOutcome } from './locate'
import { createBatchId, runProofreadBatch } from './runner'
import type { SegmentFailure } from './runner'
import { checkAiConfig, isLongPlan, mergeIssues, sortIssues } from './rules'
import { buildPlanFromDoc } from './segment'
import type {
  ProofreadBlockReason,
  ProofreadIssue,
  ProofreadProgress,
  ProofreadStatus,
  ProofreadStrength,
  SegmentPlan
} from './types'

/**
 * 校对运行状态机（前置检查 / 分段请求 / 进度 / 停止 / 重试 / 重跑）。
 * 只管「结果怎么来」；勾选 / 应用在 `useProofread`，状态放在 `AiPanel` 层跨视图保留。
 */

export interface ProofreadRunInput {
  editor: Editor | null
  bookId: string
  chapterId: number | null
  chapterStatus: ChapterStatus | null
  /** 仅校对视图可见时为 true：不可见时只中止在途请求，不清结果。 */
  active: boolean
  /** 聊天生成中：不允许发起校对。 */
  chatBusy: boolean
  /** 全量重跑开始时清空上一轮勾选。 */
  onRunStarted?: (mode: 'full' | 'retry') => void
  /** 一轮结束（含停止）后回传刷新后的结果，供上一层补默认勾选。 */
  onCompleted?: (result: {
    mode: 'full' | 'retry'
    issues: ProofreadIssue[]
    addedIds: Set<string>
  }) => void
}

export interface ProofreadRunController {
  status: ProofreadStatus
  blockReason: ProofreadBlockReason | null
  plan: SegmentPlan | null
  strength: ProofreadStrength
  setStrength: (value: ProofreadStrength) => void
  issues: ProofreadIssue[]
  progress: ProofreadProgress | null
  failures: SegmentFailure[]
  stopped: boolean
  confirmOpen: boolean
  start: () => void
  stop: () => void
  retryFailed: () => void
  rerun: () => void
  /** 前置检查失败后重跑检查（不自动开始校对）。 */
  recheck: () => void
  confirmStart: () => void
  cancelConfirm: () => void
  /** 应用勾选条目（内部完成一次事务 + 刷新剩余状态）。 */
  applySelectedIssues: (targets: readonly ProofreadIssue[]) => {
    outcome: ApplyOutcome
    next: ProofreadIssue[]
  }
  /** 正文改动后重新定位全部条目（定位失败时调用）。 */
  refreshIssues: () => ProofreadIssue[]
}

export function useProofreadRun(input: ProofreadRunInput): ProofreadRunController {
  const { editor, bookId, chapterId, chapterStatus, active, chatBusy, onRunStarted, onCompleted } =
    input

  const [status, setStatus] = useState<ProofreadStatus>('idle')
  const [blockReason, setBlockReason] = useState<ProofreadBlockReason | null>(null)
  const [plan, setPlan] = useState<SegmentPlan | null>(null)
  const [strength, setStrength] = useState<ProofreadStrength>('conservative')
  const [issues, setIssues] = useState<ProofreadIssue[]>([])
  const [progress, setProgress] = useState<ProofreadProgress | null>(null)
  const [failures, setFailures] = useState<SegmentFailure[]>([])
  const [stopped, setStopped] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const issuesRef = useRef<ProofreadIssue[]>([])
  const prepareTokenRef = useRef(0)
  const runTokenRef = useRef(0)
  const runRef = useRef<{ controller: AbortController; token: number } | null>(null)
  const guardRef = useRef<ApplyGuard | null>(null)
  const preparedRef = useRef<{ editor: Editor; key: string } | null>(null)
  const statusRef = useRef<ProofreadStatus>('idle')
  const chatBusyRef = useRef(chatBusy)

  useEffect(() => {
    statusRef.current = status
  }, [status])
  useEffect(() => {
    chatBusyRef.current = chatBusy
  }, [chatBusy])

  const subscribeEditor = useCallback(
    (onChange: () => void): (() => void) => {
      if (editor === null) return () => undefined
      editor.on('create', onChange)
      editor.on('update', onChange)
      return () => {
        editor.off('create', onChange)
        editor.off('update', onChange)
      }
    },
    [editor]
  )
  const getEditorEditable = useCallback((): boolean => editor?.isEditable ?? false, [editor])
  const editorEditable = useSyncExternalStore(subscribeEditor, getEditorEditable, () => false)

  const commitIssues = useCallback((next: ProofreadIssue[]): void => {
    issuesRef.current = next
    setIssues(next)
  }, [])

  const resetState = useCallback((): void => {
    issuesRef.current = []
    setIssues([])
    setPlan(null)
    setProgress(null)
    setFailures([])
    setStopped(false)
    setConfirmOpen(false)
    setBlockReason(null)
    setStatus('idle')
    guardRef.current = null
    preparedRef.current = null
  }, [])

  /** 中止在途批次；`discard=true` 时同时作废其回调（切章 / 重新准备）。 */
  const cancelRun = useCallback((discard: boolean): void => {
    const run = runRef.current
    if (run !== null) run.controller.abort()
    if (discard) {
      runTokenRef.current += 1
      runRef.current = null
    }
    if (statusRef.current === 'running') {
      setStatus('review')
      setStopped(true)
    }
  }, [])

  /* ---------- 切章 / 切书：中止 + 清空（即使当前在对话视图） ---------- */
  const identityRef = useRef<string | null>(null)
  useEffect(() => {
    const key = `${bookId}|${chapterId}`
    const previous = identityRef.current
    identityRef.current = key
    if (previous === null || previous === key || active) return
    prepareTokenRef.current += 1
    cancelRun(true)
    // 清空放到微任务：effect 内同步 setState 会触发级联渲染（react-hooks/set-state-in-effect）。
    void Promise.resolve().then(() => {
      resetState()
    })
  }, [active, bookId, chapterId, cancelRun, resetState])

  const prepare = useCallback(async (): Promise<void> => {
    const token = ++prepareTokenRef.current
    cancelRun(true)
    resetState()
    setStatus('preparing')

    const block = (reason: ProofreadBlockReason): void => {
      setBlockReason(reason)
      setStatus('blocked')
      preparedRef.current = null
    }

    if (chapterId === null) return block('noChapter')
    if (chapterStatus === 'done') return block('done')
    if (chatBusyRef.current) return block('chatBusy')
    if (editor === null || editor.isDestroyed || !editor.isInitialized) return block('loading')
    if (!editor.isEditable) {
      return block(chapterStatus == null ? 'readonly' : 'loading')
    }

    const nextPlan = buildPlanFromDoc(editor.state.doc)
    if (nextPlan.segments.length === 0) return block('emptyChapter')

    const config = await checkAiConfig()
    if (token !== prepareTokenRef.current) return
    if (config !== 'ok') return block(config)

    setPlan(nextPlan)
    setBlockReason(null)
    setStatus('ready')
    preparedRef.current = {
      editor,
      key: `${bookId}|${chapterId}|${chapterStatus ?? ''}`
    }
  }, [bookId, chapterId, chapterStatus, editor, cancelRun, resetState])

  useEffect(() => {
    if (!active) return
    const prepared = preparedRef.current
    const sameContext =
      prepared !== null &&
      prepared.editor === editor &&
      prepared.key === `${bookId}|${chapterId}|${chapterStatus ?? ''}`
    const keep =
      sameContext &&
      (statusRef.current === 'review' ||
        statusRef.current === 'running' ||
        statusRef.current === 'applying')
    if (!keep) void prepare()
  }, [active, bookId, chapterId, chapterStatus, editor, editorEditable, prepare])

  // 聊天生成结束后，若上一次因 chatBusy 被挡，自动重新检查。
  useEffect(() => {
    if (!active || chatBusy || statusRef.current !== 'blocked' || blockReason !== 'chatBusy') return
    void prepare()
  }, [active, chatBusy, blockReason, prepare])

  // 视图切换 / 切页签：中止在途，保留已完成结果。
  useEffect(() => {
    if (!active) cancelRun(false)
  }, [active, cancelRun])

  // 面板卸载：中止 + 作废回调（结果不落库）。
  useEffect(
    () => () => {
      prepareTokenRef.current += 1
      runTokenRef.current += 1
      runRef.current?.controller.abort()
      runRef.current = null
    },
    []
  )

  const beginRun = useCallback(
    (mode: 'full' | 'retry', planArg?: SegmentPlan): void => {
      const target = planArg ?? plan
      if (target === null || target.segments.length === 0) return
      if (chapterId === null || editor === null || editor.isDestroyed || !editor.isInitialized)
        return
      if (!editor.isEditable) {
        setBlockReason(chapterStatus == null ? 'readonly' : 'loading')
        setStatus('blocked')
        return
      }
      if (chatBusyRef.current) {
        setBlockReason('chatBusy')
        setStatus('blocked')
        return
      }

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
            ? [
                ...previous.filter((failure) => !settled.has(failure.segmentIndex)),
                ...result.failures
              ]
            : result.failures
        )
        setStatus('review')
        onCompleted?.({
          mode,
          issues: refreshed,
          addedIds: new Set(result.issues.map((issue) => issue.id))
        })
      })
    },
    [
      chapterId,
      chapterStatus,
      commitIssues,
      editor,
      failures,
      plan,
      strength,
      cancelRun,
      onCompleted,
      onRunStarted
    ]
  )

  const start = useCallback((): void => {
    if (status !== 'ready' || plan === null) return
    if (chatBusyRef.current) {
      setBlockReason('chatBusy')
      setStatus('blocked')
      return
    }
    // 发送前重读编辑器最新正文：准备后用户可能改过字 / 加过段，不能沿用旧快照。
    if (editor === null || editor.isDestroyed || !editor.isInitialized) return
    const nextPlan = buildPlanFromDoc(editor.state.doc)
    if (nextPlan.segments.length === 0) {
      setBlockReason('emptyChapter')
      setStatus('blocked')
      return
    }
    setPlan(nextPlan)
    if (isLongPlan(nextPlan)) {
      setConfirmOpen(true)
      return
    }
    beginRun('full', nextPlan)
  }, [beginRun, editor, plan, status])

  const stop = useCallback((): void => {
    const run = runRef.current
    if (run === null) return
    run.controller.abort()
    setStatus('review')
    setStopped(true)
  }, [])

  const retryFailed = useCallback((): void => {
    if (status !== 'review' || failures.length === 0) return
    beginRun('retry')
  }, [beginRun, failures.length, status])

  const rerun = useCallback(async (): Promise<void> => {
    if (editor === null || editor.isDestroyed || chapterId === null) return
    const token = ++prepareTokenRef.current
    cancelRun(true)
    resetState()
    setStatus('preparing')

    const block = (reason: ProofreadBlockReason): void => {
      setBlockReason(reason)
      setStatus('blocked')
    }
    if (chapterStatus === 'done') return block('done')
    if (chatBusyRef.current) return block('chatBusy')
    if (!editor.isInitialized || !editor.isEditable) {
      return block(chapterStatus == null ? 'readonly' : 'loading')
    }

    const config = await checkAiConfig()
    if (token !== prepareTokenRef.current) return
    if (config !== 'ok') return block(config)

    const nextPlan = buildPlanFromDoc(editor.state.doc)
    if (nextPlan.segments.length === 0) return block('emptyChapter')

    setPlan(nextPlan)
    setBlockReason(null)
    setStatus('ready')
    preparedRef.current = {
      editor,
      key: `${bookId}|${chapterId}|${chapterStatus ?? ''}`
    }
    if (isLongPlan(nextPlan)) {
      setConfirmOpen(true)
      return
    }
    beginRun('full', nextPlan)
  }, [beginRun, bookId, chapterId, chapterStatus, editor, cancelRun, resetState])

  const confirmStart = useCallback((): void => {
    setConfirmOpen(false)
    beginRun('full')
  }, [beginRun])

  const recheck = useCallback((): void => {
    void prepare()
  }, [prepare])

  const cancelConfirm = useCallback((): void => {
    setConfirmOpen(false)
  }, [])

  const refreshIssues = useCallback((): ProofreadIssue[] => {
    if (editor === null || editor.isDestroyed) return issuesRef.current
    const next = sortIssues(
      editor.state.doc,
      refreshIssueStatuses(editor.state.doc, issuesRef.current)
    )
    commitIssues(next)
    return next
  }, [commitIssues, editor])

  const applySelectedIssues = useCallback(
    (targets: readonly ProofreadIssue[]): { outcome: ApplyOutcome; next: ProofreadIssue[] } => {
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
    },
    [chapterId, commitIssues, editor, refreshIssues]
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
    stopped,
    confirmOpen,
    start,
    stop,
    retryFailed,
    rerun,
    recheck,
    confirmStart,
    cancelConfirm,
    applySelectedIssues,
    refreshIssues
  }
}
