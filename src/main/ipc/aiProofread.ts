import type { WebContents } from 'electron'
import { ipcMain } from 'electron'
import { getAiConfig, streamChat } from '../ai'
import type { AiError, AiUsage } from '../ai/types'
import { logger } from '../logger'
import { isRecord, readOpaqueId, readProofreadRunInput } from './aiValidate'

/**
 * 章节 AI 校对（通道 `ai:proofread:run` / `ai:proofread:abort`）。
 *
 * 非流式：内部复用能力层 `streamChat` 收 delta 拼串，经 invoke 一次性交付，
 * 不推送任何 `ai:chat:*` 事件。是否合格由渲染层解析 JSON 后判定。
 *
 * 与 `aiChat.ts` 的 `activeChats` 隔离：
 * - 本文件持有独立的 `activeProofreads`，键同为 `${senderId}:${requestId}`，
 *   但不与 `activeChats` 共享条目：`ai:chat:abort` 打不到校对，反之亦然；
 * - 不经过 `claimChat` / `abortChat`，不占用面板的 requestId 租约；
 * - `watchedSenders` 也是独立 WeakSet，只清理本域在途请求。
 *
 * 超时 / 取消：本地 90 秒计时与能力层 `timeoutMs` 双保险；外部 abort 命中后
 * 能力层上报 `aborted`，本层原样回传结构化错误。
 */

const log = logger.scope('ai:proofread')

/** 单次校对硬超时（毫秒）：不开放给渲染层。 */
const PROOFREAD_TIMEOUT_MS = 90_000

/** 校对输出要求稳定可解析：低温度 + 固定上限，不开放给渲染层。 */
const PROOFREAD_TEMPERATURE = 0.2
const PROOFREAD_MAX_TOKENS = 4096

/** 校对结果：失败以 `ok=false` + 脱敏错误表达，不抛异常。 */
export interface AiProofreadRunResult {
  ok: boolean
  text?: string
  usage?: AiUsage
  error?: AiError
}

/** 在途校对表：键为 `${senderWebContentsId}:${requestId}`，sender 隔离。 */
const activeProofreads = new Map<string, AbortController>()

/** 已挂过 `destroyed` 清理的 sender（每个 sender 只注册一次）。 */
const watchedSenders = new WeakSet<WebContents>()

function proofreadKey(senderId: number, requestId: string): string {
  return `${senderId}:${requestId}`
}

/** 仅当表内仍是本人（同一 controller）时才删除，防止误删同键的新请求。 */
function releaseProofread(key: string, controller: AbortController): void {
  if (activeProofreads.get(key) === controller) activeProofreads.delete(key)
}

/**
 * 登记在途校对；同 sender 同 requestId 视为「重启」：先中止旧请求再登记新租约。
 */
function claimProofread(
  sender: WebContents,
  requestId: string
): { key: string; controller: AbortController } {
  const key = proofreadKey(sender.id, requestId)

  activeProofreads.get(key)?.abort()
  if (activeProofreads.delete(key)) {
    log.warn('ai:proofread:run 重复的 requestId，已中止旧请求', { requestId })
  }

  const controller = new AbortController()
  activeProofreads.set(key, controller)
  watchSenderLifecycle(sender)

  return { key, controller }
}

/** 中止指定 sender 名下的单个校对请求；表内无此请求返回 false。 */
function abortProofread(senderId: number, requestId: string): boolean {
  const key = proofreadKey(senderId, requestId)
  const controller = activeProofreads.get(key)
  if (!controller) return false

  activeProofreads.delete(key)
  controller.abort()
  log.debug('ai:proofread:abort', { requestId })
  return true
}

/** 中止某 webContents 名下的全部在途校对（窗口关闭 / 页面卸载时调用）。 */
function abortProofreadsOfSender(senderId: number): void {
  const prefix = `${senderId}:`
  let aborted = 0
  for (const [key, controller] of activeProofreads) {
    if (!key.startsWith(prefix)) continue
    activeProofreads.delete(key)
    controller.abort()
    aborted += 1
  }
  if (aborted > 0) log.debug('已中止窗口名下在途校对', { senderId, aborted })
}

/** 为 sender 注册一次性销毁清理（幂等；`senderId` 必须在注册时先取好）。 */
function watchSenderLifecycle(sender: WebContents): void {
  if (watchedSenders.has(sender)) return
  watchedSenders.add(sender)
  const senderId = sender.id
  sender.once('destroyed', () => {
    watchedSenders.delete(sender)
    abortProofreadsOfSender(senderId)
  })
}

/** 注册章节校对 IPC。 */
export function registerAiProofreadIpc(): void {
  ipcMain.handle(
    'ai:proofread:run',
    async (event, input: unknown): Promise<AiProofreadRunResult> => {
      const parsed = readProofreadRunInput(input)
      if (!parsed) {
        log.warn('ai:proofread:run 入参非法')
        return {
          ok: false,
          error: { code: 'invalid_request', message: 'Invalid AI proofread input' }
        }
      }

      const requestId = parsed.requestId
      const provider = parsed.provider ?? getAiConfig().provider
      const model = parsed.model
      const { key, controller } = claimProofread(event.sender, requestId)

      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, PROOFREAD_TIMEOUT_MS)

      let text = ''
      let usage: AiUsage | undefined
      let failure: AiError | null = null

      // 只记请求规模，不落 messages 正文。
      log.debug('ai:proofread:run 开始', {
        provider,
        model,
        requestId,
        messages: parsed.messages.length
      })

      try {
        await streamChat(
          provider,
          parsed.messages,
          {
            requestId,
            timeoutMs: PROOFREAD_TIMEOUT_MS,
            temperature: PROOFREAD_TEMPERATURE,
            maxTokens: PROOFREAD_MAX_TOKENS,
            signal: controller.signal,
            ...(model !== undefined ? { model } : {})
          },
          (streamEvent) => {
            if (streamEvent.type === 'delta') {
              text += streamEvent.delta
              return
            }
            if (streamEvent.type === 'done') {
              usage = streamEvent.usage
              return
            }
            failure = streamEvent.error
          }
        )
      } finally {
        clearTimeout(timer)
        releaseProofread(key, controller)
      }

      // 能力层通常会为取消上报 `aborted`；若因极端竞态没有上报事件，按 signal 兜底，
      // 保证 abort / 超时一定得到结构化结果而不是把半截文本当成功。
      if (failure === null && controller.signal.aborted) {
        failure = timedOut
          ? { code: 'timeout', message: 'AI proofread timed out' }
          : { code: 'aborted', message: 'AI proofread aborted' }
      }

      if (failure !== null) {
        const error: AiError = failure
        const code = timedOut ? 'timeout' : error.code
        const aborted = code === 'aborted'
        log.warn('ai:proofread:run 失败', {
          provider,
          model,
          requestId,
          code,
          status: error.status
        })
        return {
          ok: false,
          error: {
            code,
            ...(error.status !== undefined ? { status: error.status } : {}),
            message: timedOut
              ? 'AI proofread timed out'
              : aborted
                ? 'AI proofread aborted'
                : error.message
          }
        }
      }

      const trimmed = text.trim()
      if (trimmed === '') {
        log.warn('ai:proofread:run 返回空文本', { provider, model, requestId })
        return { ok: false, error: { code: 'upstream', message: 'Empty AI proofread output' } }
      }

      log.debug('ai:proofread:run 完成', {
        provider,
        model,
        requestId,
        chars: trimmed.length
      })
      return usage === undefined ? { ok: true, text: trimmed } : { ok: true, text: trimmed, usage }
    }
  )

  ipcMain.handle('ai:proofread:abort', (event, input: unknown) => {
    if (!isRecord(input)) return false
    const requestId = readOpaqueId(input.requestId)
    if (!requestId) return false

    return abortProofread(event.sender.id, requestId)
  })
}
