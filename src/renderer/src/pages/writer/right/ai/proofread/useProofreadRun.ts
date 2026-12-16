import { useCallback, useEffect, useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { refreshIssueStatuses } from './locate'
import type { ApplyGuard, ApplyOutcome } from './locate'
import { applyProofreadTargets, launchProofreadRun } from './proofreadRunExecution'
import { prepareProofreadRun, rerunProofreadRun } from './proofreadRunPreparation'
import type { ProofreadRunController, ProofreadRunInput } from './proofreadRunTypes'
import type { SegmentFailure } from './runner'
import { isLongPlan, sortIssues } from './rules'
import { buildPlanFromDoc } from './segment'
import type {
  ProofreadBlockReason,
  ProofreadIssue,
  ProofreadProgress,
  ProofreadStatus,
  ProofreadStrength,
  SegmentPlan
} from './types'
import { useProofreadEditorEditable } from './useProofreadEditorEditable'

export type { ProofreadRunController, ProofreadRunInput } from './proofreadRunTypes'

/**
 * 校对运行状态机（前置检查 / 分段请求 / 进度 / 停止 / 重试 / 重跑）。
 * 只管「结果怎么来」；勾选 / 应用在 `useProofread`，状态放在 `AiPanel` 层跨视图保留。
 */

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

  const editorEditable = useProofreadEditorEditable(editor)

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

  const prepare = useCallback(
    (): Promise<void> =>
      prepareProofreadRun({
        bookId,
        chapterId,
        chapterStatus,
        editor,
        chatBusyRef,
        prepareTokenRef,
        preparedRef,
        cancelRun,
        resetState,
        setBlockReason,
        setPlan,
        setStatus
      }),
    [bookId, chapterId, chapterStatus, editor, cancelRun, resetState]
  )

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

      launchProofreadRun({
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

  const rerun = useCallback(
    (): Promise<void> =>
      rerunProofreadRun({
        bookId,
        chapterId,
        chapterStatus,
        editor,
        chatBusyRef,
        prepareTokenRef,
        preparedRef,
        cancelRun,
        resetState,
        setBlockReason,
        setConfirmOpen,
        setPlan,
        setStatus,
        beginRun
      }),
    [beginRun, bookId, chapterId, chapterStatus, editor, cancelRun, resetState]
  )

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
    (targets: readonly ProofreadIssue[]): { outcome: ApplyOutcome; next: ProofreadIssue[] } =>
      applyProofreadTargets({
        targets,
        editor,
        chapterId,
        guardRef,
        issuesRef,
        commitIssues,
        refreshIssues,
        setStatus
      }),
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
