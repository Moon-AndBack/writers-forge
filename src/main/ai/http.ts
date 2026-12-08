import type OpenAI from 'openai'
import { getProviderConnection } from './config'
import type { AiProviderConnection } from './config'
import type { AiError, AiProviderId } from './types'

/**
 * OpenAI SDK 客户端封装与错误归一化。
 *
 * 设计要点：
 * - **惰性加载**：`openai` 只在首次创建客户端时按需 require，主进程启动不再承担
 *   ~69ms 的加载成本；
 * - 不自动重试（`maxRetries: 0`）：避免 2 次默认重试把 60s 超时放大成数分钟；
 * - 统一使用 `AbortController`：外部 signal 与本地超时合并，取消即中断；
 * - 对外只抛 `AiFailure`（携带脱敏后的 `AiError`），绝不外泄上游响应体。
 */

type OpenAiSdk = typeof import('openai')

/** 已加载的 SDK 模块；`null` = 尚未加载。 */
let openAiSdk: OpenAiSdk | null = null

/**
 * 惰性加载 OpenAI SDK（首次创建 AI 客户端时触发）。
 *
 * 主进程产物为 CJS，函数内 `require` 不会进入启动期的模块求值；相比 asynchronous
 * `import()` 也避免 Electron asar 下的 ESM 解析差异。失败不缓存，下次请求可重试。
 */
function loadOpenAiSdk(): OpenAiSdk {
  if (openAiSdk !== null) return openAiSdk
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- 惰性加载：仅在首次创建 AI 客户端时加载
  const sdk = require('openai') as OpenAiSdk
  openAiSdk = sdk
  return sdk
}

/** 默认请求超时（毫秒）。 */
export const AI_DEFAULT_TIMEOUT_MS = 60_000

/** 最短超时下限，避免调用方传入 0 / 负数导致立即中断。 */
const MIN_TIMEOUT_MS = 1_000

/** 携带脱敏结构化错误的异常。 */
export class AiFailure extends Error {
  readonly aiError: AiError

  constructor(aiError: AiError) {
    super(aiError.message)
    this.name = 'AiFailure'
    this.aiError = aiError
  }
}

/**
 * 归一化错误的技术描述（固定文案，不含上游原文）。
 *
 * 仅供日志 / 诊断；渲染层一律按 `code` 取 i18n 文案，不得展示本字段。
 */
const ERROR_MESSAGES: Record<AiError['code'], string> = {
  network: 'Network request failed',
  timeout: 'Request timed out',
  auth: 'Authentication failed',
  rate_limit: 'Rate limit or quota exceeded',
  invalid_request: 'Invalid request parameters',
  upstream: 'Upstream service error',
  invalid_response: 'Model response could not be parsed or has invalid structure',
  aborted: 'Request aborted',
  unknown: 'Unknown AI failure',
  plan_restricted: 'Request rejected by plan / tier restriction',
  session_missing: 'Missing session identifier',
  auth_missing: 'No credential configured',
  auth_invalid: 'Credential invalid or expired',
  forbidden: 'Access forbidden by provider (model / region / account permission)',
  insufficient_quota: 'Provider account has insufficient quota or balance'
}

function createAiError(code: AiError['code'], status?: number): AiError {
  return status === undefined
    ? { code, message: ERROR_MESSAGES[code] }
    : { code, status, message: ERROR_MESSAGES[code] }
}

/** 将 HTTP 状态映射为错误码。 */
function codeFromStatus(status: number): AiError['code'] {
  if (status === 401) return 'auth_invalid'
  if (status === 402) return 'insufficient_quota'
  if (status === 403) return 'forbidden'
  if (status === 429) return 'rate_limit'
  if (status === 408) return 'timeout'
  if (status >= 500) return 'upstream'
  if (status >= 400) return 'invalid_request'
  return 'upstream'
}

/**
 * 按 HTTP 状态构造通用 `AiError`。
 *
 * 供不走 OpenAI SDK 的原生 `fetch` 分支（如 opencode 模型列表）复用，
 * 保证状态码 → 错误码的映射只有一处真源。
 */
export function aiErrorFromStatus(status: number): AiError {
  return createAiError(codeFromStatus(status), status)
}

/**
 * 异常 → `AiError` 归一化。
 *
 * 映射表（从上到下优先）：
 * - 本地超时已触发            → timeout
 * - `AiFailure`               → 原样透传
 * - `APIUserAbortError`       → aborted
 * - `APIConnectionTimeoutError` → timeout
 * - `APIConnectionError`      → network
 * - `APIError` + status       → 见 `codeFromStatus`
 * - `AbortError` / TimeoutError（原生）→ aborted / timeout
 * - `TypeError`（fetch 失败）  → network
 * - 其他                       → unknown
 */
export function toAiError(error: unknown, timedOut = false): AiError {
  if (timedOut) return createAiError('timeout')
  if (error instanceof AiFailure) return error.aiError

  // SDK 错误只会在客户端创建（即 SDK 已加载）之后产生；未加载时跳过类判断。
  const sdk = openAiSdk
  if (sdk !== null) {
    if (error instanceof sdk.APIUserAbortError) return createAiError('aborted')
    if (error instanceof sdk.APIConnectionTimeoutError) return createAiError('timeout')
    if (error instanceof sdk.APIConnectionError) return createAiError('network')

    if (error instanceof sdk.APIError) {
      const status = typeof error.status === 'number' ? error.status : undefined
      return createAiError(codeFromStatus(status ?? 500), status)
    }
  }

  if (error instanceof Error) {
    if (error.name === 'AbortError') return createAiError('aborted')
    if (error.name === 'TimeoutError') return createAiError('timeout')
    if (error instanceof TypeError) return createAiError('network')
  }

  return createAiError('unknown')
}

/** 把超时值规整到合理区间。 */
export function resolveTimeout(timeoutMs?: number): number {
  if (typeof timeoutMs !== 'number' || !Number.isFinite(timeoutMs)) return AI_DEFAULT_TIMEOUT_MS
  return Math.max(MIN_TIMEOUT_MS, Math.floor(timeoutMs))
}

/** Base URL 规整：去空白、去尾部斜杠；空值视为无效。 */
export function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '')
}

/** 单次请求的取消上下文。 */
export interface RequestSignal {
  signal: AbortSignal
  /** 是否由本地超时触发（用于把 abort 归一化为 timeout）。 */
  timedOut: () => boolean
  /** 清理定时器与外部监听。 */
  dispose: () => void
}

/**
 * 合并外部 signal 与本地超时。
 *
 * 任一先触发都会 abort 下游请求；`dispose()` 必须在 `finally` 中调用。
 */
export function createRequestSignal(
  external: AbortSignal | undefined,
  timeoutMs: number
): RequestSignal {
  const controller = new AbortController()
  let timedOut = false

  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  timer.unref()

  const onExternalAbort = (): void => controller.abort()
  if (external) {
    if (external.aborted) controller.abort()
    else external.addEventListener('abort', onExternalAbort, { once: true })
  }

  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    dispose: () => {
      clearTimeout(timer)
      external?.removeEventListener('abort', onExternalAbort)
    }
  }
}

/** 创建客户端的可选覆盖项（主要供服务商适配器自定义端点 / 请求头）。 */
export interface AiClientOptions {
  /** 覆盖 Base URL（必须是**最终** baseURL，例如已含 `/openai/v1`）。 */
  baseUrl?: string
  apiKey?: string | null
  timeoutMs?: number
  /** 附加请求头（如 opencode 的 `x-opencode-session`）。 */
  headers?: Record<string, string>
}

/** 客户端与本次请求的上下文。 */
export interface AiClientContext {
  client: OpenAI
  connection: AiProviderConnection
  timeoutMs: number
}

/**
 * 按服务商创建 OpenAI 兼容客户端。
 *
 * - 服务商差异（鉴权方式、baseURL 拼接、附加请求头）由适配器通过 `baseUrl` /
 *   `headers` 表达，本函数只负责组装 SDK 客户端；
 * - 首次调用才惰性加载 SDK（主进程启动阶段不 require `openai`）；
 * - 密钥缺失时抛 `AiFailure { code: 'auth_missing' }`。
 */
export function createAiClient(
  provider: AiProviderId,
  overrides: AiClientOptions = {}
): AiClientContext {
  const connection = getProviderConnection(provider)
  const apiKey = overrides.apiKey !== undefined ? overrides.apiKey : connection.apiKey
  if (!apiKey) {
    throw new AiFailure({ code: 'auth_missing', message: 'No API key configured' })
  }

  const timeoutMs = resolveTimeout(overrides.timeoutMs)
  const baseURL = normalizeBaseUrl(overrides.baseUrl ?? connection.baseUrl)
  if (!baseURL) {
    throw new AiFailure({ code: 'invalid_request', message: 'Base URL is empty' })
  }

  // 加载失败也收敛为 `AiFailure`，保持「对外只抛 AiFailure」的契约。
  let sdk: OpenAiSdk
  try {
    sdk = loadOpenAiSdk()
  } catch (error) {
    throw new AiFailure(toAiError(error))
  }
  const client = new sdk.default({
    apiKey,
    baseURL,
    timeout: timeoutMs,
    maxRetries: 0,
    ...(overrides.headers ? { defaultHeaders: overrides.headers } : {})
  })

  return { client, connection, timeoutMs }
}
