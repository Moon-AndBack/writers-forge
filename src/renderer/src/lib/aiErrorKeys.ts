/**
 * AI 错误码 → 文案 key 的单一真源（`ai` ns）。
 *
 * 设置页 `aiSectionSupport.ts`（`ERROR_KEYS`）与 AI 面板 `aiErrorText.ts`
 * （`AI_ERROR_TEXT_KEYS`）共同引用此表，保证同一错误在两处措辞一致。
 * `satisfies` 强制覆盖 `AiErrorCode` 全部 15 个值，主进程新增错误码时
 * 类型检查会失败，避免漏译。
 */
import type { AiError } from '../../../preload/types/ai'

export const AI_ERROR_KEYS = {
  network: 'error.network',
  timeout: 'error.timeout',
  auth: 'error.auth',
  rate_limit: 'error.rate_limit',
  invalid_request: 'error.invalid_request',
  upstream: 'error.upstream',
  invalid_response: 'error.invalid_response',
  aborted: 'error.aborted',
  unknown: 'error.unknown',
  plan_restricted: 'error.plan_restricted',
  session_missing: 'error.session_missing',
  auth_missing: 'error.auth_missing',
  auth_invalid: 'error.auth_invalid',
  forbidden: 'error.forbidden',
  insufficient_quota: 'error.insufficient_quota'
} as const satisfies Record<AiError['code'], string>
