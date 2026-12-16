import type { Editor } from '@tiptap/core'
import type { ChapterStatus } from '../../../chapters/chapterTree'
import type { ApplyOutcome } from './locate'
import type { SegmentFailure } from './runner'
import type {
  ProofreadBlockReason,
  ProofreadIssue,
  ProofreadProgress,
  ProofreadStatus,
  ProofreadStrength,
  SegmentPlan
} from './types'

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
