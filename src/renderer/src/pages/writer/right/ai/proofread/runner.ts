import { createLogger } from '@renderer/lib/log'
import type { AiError } from '../../../../../../../preload/types/ai'
import { parseSegmentIssues } from './parse'
import { buildProofreadMessages } from './prompt'
import type { ProofreadIssue, ProofreadProgress, ProofreadStrength, Segment } from './types'

/**
 * 校对请求运行器：并发 2、单段自动重试 1 次、失败段不阻断其余段。
 *
 * 重试口径：
 * - 自动重试：network / timeout / upstream / invalid_response（含空文本、JSON 不合格）；
 * - 不重试：rate_limit / auth 系 / insufficient_quota / invalid_request / aborted；
 * - requestId = `${batchId}:${segmentIndex}[:r1]`，停止时按在途 id 逐个 abort。
 */

const CONCURRENCY = 2
const log = createLogger('aiProofreadRunner')

const UNKNOWN_ERROR: AiError = { code: 'unknown', message: '' }
const INVALID_RESPONSE: AiError = { code: 'invalid_response', message: '' }
const RETRYABLE_CODES: ReadonlySet<AiError['code']> = new Set([
  'network',
  'timeout',
  'upstream',
  'invalid_response'
])

export interface SegmentFailure {
  segmentIndex: number
  error: AiError
}

export interface SegmentRunResult {
  segmentIndex: number
  issues: ProofreadIssue[]
  error?: AiError
  aborted?: boolean
}

export interface ProofreadBatchInput {
  batchId: string
  segments: readonly Segment[]
  strength: ProofreadStrength
  signal: AbortSignal
  onProgress?: (progress: ProofreadProgress) => void
  /** 每段结算即回调（成功 / 失败），供 UI 在停止后仍保留已完成结果。 */
  onSegmentResult?: (result: SegmentRunResult) => void
}

export interface ProofreadBatchResult {
  issues: ProofreadIssue[]
  failures: SegmentFailure[]
  progress: ProofreadProgress
  /** 已结算（成功或失败）的段号；重试被停止时用于保留未结算段的旧失败记录。 */
  settled: number[]
  aborted: boolean
}

let batchSeq = 0

/** 生成批次 id（requestId 前缀）。 */
export function createBatchId(): string {
  batchSeq += 1
  return `proof-${Date.now().toString(36)}-${batchSeq}`
}

/** 单次请求；返回结构化的成功 / 失败 / 取消。 */
async function runSegmentOnce(
  batchId: string,
  segment: Segment,
  strength: ProofreadStrength,
  attempt: 0 | 1,
  active: Set<string>,
  isCancelled: () => boolean
): Promise<SegmentRunResult> {
  if (isCancelled()) return { segmentIndex: segment.index, issues: [], aborted: true }

  const requestId = `${batchId}:${segment.index}${attempt === 0 ? '' : ':r1'}`
  const api = window.api?.ai
  if (!api) return { segmentIndex: segment.index, issues: [], error: UNKNOWN_ERROR }

  active.add(requestId)
  try {
    const result = await api.proofread.run({
      requestId,
      messages: buildProofreadMessages(strength, segment)
    })
    if (result.ok) {
      const text = result.text ?? ''
      if (text.trim() === '') {
        return { segmentIndex: segment.index, issues: [], error: INVALID_RESPONSE }
      }
      try {
        return { segmentIndex: segment.index, issues: parseSegmentIssues(text, segment) }
      } catch {
        return { segmentIndex: segment.index, issues: [], error: INVALID_RESPONSE }
      }
    }
    if (result.error?.code === 'aborted') {
      return { segmentIndex: segment.index, issues: [], aborted: true }
    }
    return {
      segmentIndex: segment.index,
      issues: [],
      error: result.error ?? UNKNOWN_ERROR
    }
  } catch (error) {
    log.warn('校对请求异常', { batchId, segmentIndex: segment.index, error })
    return { segmentIndex: segment.index, issues: [], error: UNKNOWN_ERROR }
  } finally {
    active.delete(requestId)
  }
}

/** 单段执行（含至多一次自动重试）。 */
async function runSegment(
  batchId: string,
  segment: Segment,
  strength: ProofreadStrength,
  active: Set<string>,
  isCancelled: () => boolean
): Promise<SegmentRunResult> {
  let result = await runSegmentOnce(batchId, segment, strength, 0, active, isCancelled)
  if (isCancelled() || result.aborted) return result
  if (result.error === undefined || !RETRYABLE_CODES.has(result.error.code)) return result

  result = await runSegmentOnce(batchId, segment, strength, 1, active, isCancelled)
  return result
}

/** 运行一次校对批次。停止由 `signal` 触发；已完成的段不会丢失。 */
export async function runProofreadBatch(input: ProofreadBatchInput): Promise<ProofreadBatchResult> {
  const { batchId, segments, strength, signal, onProgress, onSegmentResult } = input
  const active = new Set<string>()
  let cancelled = signal.aborted
  let aborted = signal.aborted
  let cursor = 0
  let completed = 0
  const issues: ProofreadIssue[] = []
  const failures: SegmentFailure[] = []
  const settled: number[] = []
  const total = segments.length

  const abortActive = (): void => {
    for (const requestId of active) {
      void window.api?.ai?.proofread.abort({ requestId }).catch(() => undefined)
    }
  }
  const handleAbort = (): void => {
    cancelled = true
    aborted = true
    abortActive()
  }
  signal.addEventListener('abort', handleAbort)

  const emitProgress = (): void => {
    onProgress?.({ completed, total, failed: failures.length })
  }

  const worker = async (): Promise<void> => {
    while (!cancelled) {
      const index = cursor
      cursor += 1
      const segment = segments[index]
      if (segment === undefined) return

      const result = await runSegment(batchId, segment, strength, active, () => cancelled)
      if (result.aborted) {
        aborted = true
        return
      }

      // 停止时已完成的成功段仍要收下（onSegmentResult 让 UI 立即保留）。
      if (result.error === undefined) {
        completed += 1
        settled.push(segment.index)
        issues.push(...result.issues)
        onSegmentResult?.(result)
        emitProgress()
      }
      if (cancelled) {
        aborted = true
        return
      }
      if (result.error !== undefined) {
        completed += 1
        settled.push(segment.index)
        failures.push({ segmentIndex: segment.index, error: result.error })
        onSegmentResult?.(result)
        emitProgress()
      }
    }
  }

  emitProgress()
  try {
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, total) }, () => worker()))
  } finally {
    signal.removeEventListener('abort', handleAbort)
  }

  return {
    issues,
    failures,
    progress: { completed, total, failed: failures.length },
    settled,
    aborted
  }
}
