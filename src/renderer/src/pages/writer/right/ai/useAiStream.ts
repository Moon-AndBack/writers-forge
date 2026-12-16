import { useCallback, useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import type { AiError, AiUsage } from '../../../../../../preload/types/ai'
import { persistAssistantPartial } from './chatRuntime'
import type { ActiveRequest, AiConversationMessage } from './chatRuntime'
import { autoTitleSession } from './aiSessionTitle'
import type { AiSessionCallbacks } from './aiConversationUtils'
import { recordCalibration } from './contextBudget'

/**
 * 章节右栏 AI · 流式订阅、增量批处理与中止管理（从 `useAiConversation` 拆出，见 AGENTS §3）。
 *
 * 订阅在挂载时挂一次；回调内按 requestId 过滤（onStream 是全局广播，别的面板 / 已中止
 * 请求的事件都会进来）。清理时一并中止在途请求（卸载 / 重挂不留悬挂请求）。
 */

/** 流式增量批处理间隔（ms）：把连续 chunk 合并成一次 setMessages，避免逐 chunk 重建消息树。 */
const DELTA_FLUSH_MS = 80

export function useAiStream(input: {
  activeRequestRef: RefObject<ActiveRequest | null>
  patchMessage: (id: string, patch: Partial<AiConversationMessage>) => void
  setGenerating: (next: boolean) => void
  setCompressing: (next: boolean) => void
  sessionCallbacksRef: RefObject<AiSessionCallbacks>
}): {
  stopActive: (finalize: boolean) => void
  handleError: (request: ActiveRequest, error: AiError) => void
} {
  const { activeRequestRef, patchMessage, setGenerating, setCompressing, sessionCallbacksRef } =
    input

  /* ---------- 流式增量批处理 ---------- */

  /** 待提交增量的消息 id（正文真源是 `ActiveRequest.content`）+ 批处理定时器。 */
  const pendingDeltaRef = useRef<string | null>(null)
  const deltaTimerRef = useRef<number | null>(null)

  /** 立即提交缓冲的增量（完成 / 停止 / 出错前必调，否则尾段只留在 request 上）。 */
  const flushDelta = useCallback((): void => {
    if (deltaTimerRef.current !== null) {
      window.clearTimeout(deltaTimerRef.current)
      deltaTimerRef.current = null
    }
    const id = pendingDeltaRef.current
    const request = activeRequestRef.current
    pendingDeltaRef.current = null
    if (id !== null && request !== null && request.assistantId === id) {
      patchMessage(id, { content: request.content })
    }
  }, [activeRequestRef, patchMessage])

  /* ---------- 中止 ---------- */

  /**
   * 中止在途请求并摘下它（迟到事件随之被过滤）；`finalize` 为 true 时把流式产物定稿。
   *
   * 无论中止原因（用户点停止 / 切会话 / 切书 / 卸载），已生成的半截回复都落库，
   * 不再静默丢弃（`persistAssistantPartial`）。
   *
   * 状态语义：这里是**本地主动停止**，不是上游异常，落库状态保持 `done`——内容就是模型
   * 已完整产出到此为止的部分，可以正常回插/续用；需要提示「未走完」的只有上游报错中断。
   */
  const stopActive = useCallback(
    (finalize: boolean): void => {
      // 先把缓冲的增量落到气泡：此请求仍在 `activeRequestRef` 上，flush 才读得到完整正文。
      flushDelta()
      const request = activeRequestRef.current
      if (request === null) return

      // 先摘掉在途请求：之后的迟到事件（含 aborted 错误）一律被 requestId 过滤丢弃。
      activeRequestRef.current = null
      setGenerating(false)
      setCompressing(false)
      persistAssistantPartial(request)

      const api = window.api?.ai
      if (api) void api.chat.abort(request.requestId).catch(() => undefined)

      if (finalize) patchMessage(request.assistantId, { streaming: false })
    },
    [activeRequestRef, flushDelta, patchMessage, setCompressing, setGenerating]
  )

  /* ---------- 流式事件 ---------- */

  const handleDelta = useCallback(
    (request: ActiveRequest, delta: string): void => {
      // 先累计到请求上（落库 / 定稿的唯一真源），界面正文按批从它整体同步。
      request.content += delta
      pendingDeltaRef.current = request.assistantId
      // 已有在途批次就继续攒：任意多个 chunk 合并成一次 setMessages。
      deltaTimerRef.current ??= window.setTimeout(() => flushDelta(), DELTA_FLUSH_MS)
    },
    [flushDelta]
  )

  const handleDone = useCallback(
    (request: ActiveRequest, usage?: AiUsage): void => {
      // 先提交缓冲的尾段（随后定稿写入同一份 `request.content`，同批渲染只生效一次）。
      flushDelta()
      activeRequestRef.current = null
      setGenerating(false)
      setCompressing(false)

      // 估算校准：真实 prompt_tokens / 本次估算 → 按 provider/model 记 EMA（仅内存）。
      const actualPromptTokens = usage?.promptTokens
      if (
        request.calibrationKey !== '' &&
        request.estimatedPromptTokens > 0 &&
        actualPromptTokens !== undefined
      ) {
        recordCalibration(request.calibrationKey, request.estimatedPromptTokens, actualPromptTokens)
      }

      patchMessage(request.assistantId, { streaming: false, content: request.content })
      // 所有功能的完整回复都落库（用户消息已在发送时写入）；正常完成即默认状态 `done`。
      persistAssistantPartial(request, { usage })
      autoTitleSession(request, sessionCallbacksRef.current.onSessionTitled)
    },
    [activeRequestRef, flushDelta, patchMessage, sessionCallbacksRef, setCompressing, setGenerating]
  )

  const handleError = useCallback(
    (request: ActiveRequest, error: AiError): void => {
      // 先提交缓冲的尾段：报错只改状态，不覆盖正文，不 flush 会丢最后一段显示。
      flushDelta()
      activeRequestRef.current = null
      setGenerating(false)
      setCompressing(false)
      patchMessage(request.assistantId, { streaming: false, error, interrupted: true })
      // 报错同样算「没走完」：已生成的半截回复仍落库，状态记为 `interrupted`，
      // 由气泡按状态渲染结构化标记（不进正文，避免污染回插与后续上下文）。
      persistAssistantPartial(request, { status: 'interrupted' })
    },
    [activeRequestRef, flushDelta, patchMessage, setCompressing, setGenerating]
  )

  // 订阅在挂载时挂一次；回调内按 requestId 过滤（onStream 是全局广播，别的面板 / 已中止
  // 请求的事件都会进来）。清理时一并中止在途请求（卸载 / 重挂不留悬挂请求）。
  useEffect(() => {
    const api = window.api?.ai
    if (!api) return undefined

    const unsubscribe = api.chat.onStream((event) => {
      const request = activeRequestRef.current
      if (request === null || event.requestId !== request.requestId) return

      if (event.type === 'delta') {
        handleDelta(request, event.delta)
        return
      }
      if (event.type === 'done') {
        handleDone(request, event.usage)
        return
      }
      handleError(request, event.error)
    })

    return () => {
      unsubscribe()
      // 丢弃未提交的增量（正文已累计在 `request.content` 上，随下方落库一起保存）。
      if (deltaTimerRef.current !== null) window.clearTimeout(deltaTimerRef.current)
      deltaTimerRef.current = null
      pendingDeltaRef.current = null
      const request = activeRequestRef.current
      activeRequestRef.current = null
      setCompressing(false)
      if (request !== null) {
        persistAssistantPartial(request)
        void api.chat.abort(request.requestId).catch(() => undefined)
      }
    }
  }, [activeRequestRef, handleDelta, handleDone, handleError, setCompressing, sessionCallbacksRef])

  return { stopActive, handleError }
}
