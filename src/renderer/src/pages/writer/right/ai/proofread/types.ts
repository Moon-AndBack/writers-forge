/**
 * 章节校对（AI proofread）· 渲染层领域类型。
 *
 * 纯数据类型与常量已迁至 `src/shared/ai/proofread/types.ts`（跨层共享），
 * 本文件重导出以保持渲染层既有导入路径不变，并保留渲染层专有的视图状态类型。
 */

export type {
  ProofreadIssue,
  ProofreadIssueStatus,
  ProofreadIssueType,
  ProofreadSeverity,
  ProofreadStrength,
  Segment,
  SegmentChunk,
  SegmentPlan
} from '../../../../../../../shared/ai/proofread/types'
export {
  DEFAULT_CHECKED_TYPES,
  LONG_CHAPTER_CHARS,
  LONG_CHAPTER_REQUESTS,
  MAX_SEGMENT_CHARS
} from '../../../../../../../shared/ai/proofread/types'

/** 进度快照。 */
export interface ProofreadProgress {
  completed: number
  total: number
  failed: number
}

/** 校对视图状态机。 */
export type ProofreadStatus =
  'idle' | 'blocked' | 'ready' | 'preparing' | 'running' | 'review' | 'applying'

/** 前置检查失败原因（渲染层映射到 `panel.proofread.state.*`）。 */
export type ProofreadBlockReason =
  | 'noChapter'
  | 'loading'
  | 'readonly'
  | 'done'
  | 'emptyChapter'
  | 'noKey'
  | 'configError'
  | 'chatBusy'
