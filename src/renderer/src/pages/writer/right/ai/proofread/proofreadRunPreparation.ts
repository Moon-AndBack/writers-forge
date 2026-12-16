import type { Dispatch, SetStateAction } from 'react'
import type { Editor } from '@tiptap/core'
import type { ChapterStatus } from '../../../chapters/chapterTree'
import { checkAiConfig, isLongPlan } from './rules'
import { buildPlanFromDoc } from './segment'
import type { ProofreadBlockReason, ProofreadStatus, SegmentPlan } from './types'

export interface PrepareProofreadRunParams {
  bookId: string
  chapterId: number | null
  chapterStatus: ChapterStatus | null
  editor: Editor | null
  chatBusyRef: { current: boolean }
  prepareTokenRef: { current: number }
  preparedRef: { current: { editor: Editor; key: string } | null }
  cancelRun: (discard: boolean) => void
  resetState: () => void
  setBlockReason: Dispatch<SetStateAction<ProofreadBlockReason | null>>
  setPlan: Dispatch<SetStateAction<SegmentPlan | null>>
  setStatus: Dispatch<SetStateAction<ProofreadStatus>>
}

export async function prepareProofreadRun(params: PrepareProofreadRunParams): Promise<void> {
  const {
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
  } = params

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
}

export interface RerunProofreadRunParams {
  bookId: string
  chapterId: number | null
  chapterStatus: ChapterStatus | null
  editor: Editor | null
  chatBusyRef: { current: boolean }
  prepareTokenRef: { current: number }
  preparedRef: { current: { editor: Editor; key: string } | null }
  cancelRun: (discard: boolean) => void
  resetState: () => void
  setBlockReason: Dispatch<SetStateAction<ProofreadBlockReason | null>>
  setConfirmOpen: Dispatch<SetStateAction<boolean>>
  setPlan: Dispatch<SetStateAction<SegmentPlan | null>>
  setStatus: Dispatch<SetStateAction<ProofreadStatus>>
  beginRun: (mode: 'full' | 'retry', planArg?: SegmentPlan) => void
}

export async function rerunProofreadRun(params: RerunProofreadRunParams): Promise<void> {
  const {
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
  } = params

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
}
