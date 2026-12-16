import { useCallback, useEffect, useRef, useState } from 'react'
import type { AiProviderId } from '../../../../../../preload/types/ai'
import {
  appendMessage,
  buildContextSnapshot,
  chatLog,
  createActiveRequest,
  createOptimisticMessages,
  insertCompactionDivider,
  readCompressionEnabled,
  UNKNOWN_ERROR
} from './chatRuntime'
import type {
  ActiveRequest,
  AiContextNotice,
  AiConversationMessage,
  AiConversationState
} from './chatRuntime'
import { useAiHistoryLoad } from './useAiHistoryLoad'
import { composeMessages, type AiComposeInput } from './functions'
import { encodeSummaryRow, prepareOutgoingMessages } from './contextSummary'
import type { SavedSummary } from './contextSummary'
import { estimateMessages } from './contextBudget'
import { resolveContextLimit } from './useContextUsage'
import { useAiStream } from './useAiStream'
import { useAiSession } from './useAiSession'
import { resolveUserText, selectChatHistory, type AiSessionCallbacks } from './aiConversationUtils'

export type { AiConversationMessage, AiConversationState }

/**
 * 章节右栏 AI · 会话 + 消息 + 流式状态机（统一输入区口径）。
 *
 * 会话由 `useAiSessions` 选中后经 `sessionId` 传入（默认仍是该书最近一条）；
 * `sessionId` / 书籍变化时中止在途请求（半截回复落库）→ 清空消息 → 重载历史。
 * 面板切走（`active=false`）只中止在途请求、**保留消息**，回来直接复用（历史缺失才重载）。
 * 会话按书归属、与章解耦：**切章既不清空消息也不中止在途请求**，会话保持不变；
 * 消息落库时记录**发起时**所在的章，供回插校验（无章聊天为 null）。
 * **所有请求（润色 / 续写 / 改写 / 翻译 / 自由对话）**
 * 走同一条 `send`：消息进对话列表并落库，流式事件按 `requestId` 过滤。
 *
 * 请求组装交给 `composeMessages`（system + user）；自由对话额外带历史消息，
 * 快捷功能只发「system + 本次 user」（避免历史回复干扰一次性改写口径）。
 */
export function useAiConversation(input: {
  bookId: string
  chapterId: number | null
  active: boolean
  model: string
  /** 当前选中的会话；null = 新对话草稿（首次发送时创建）。 */
  sessionId: number | null
  /** 新会话创建成功后回传（用于刷新会话列表并切到该条）。 */
  onSessionCreated?: (id: number) => void
  /** 新建会话被自动命名后回传（仅刷新列表，不改变当前选中）。 */
  onSessionTitled?: () => void
}): AiConversationState {
  const { bookId, chapterId, active, model, sessionId, onSessionCreated, onSessionTitled } = input

  const [messages, setMessages] = useState<AiConversationMessage[]>([])
  const [generating, setGenerating] = useState(false)
  const [compressing, setCompressing] = useState(false)
  const [summary, setSummary] = useState<SavedSummary | null>(null)
  const [notice, setNotice] = useState<AiContextNotice | null>(null)

  /** 消息的同步副本：流式回调 / 发送路径都读它，避免闭包拿到过期的 state。 */
  const messagesRef = useRef<AiConversationMessage[]>([])
  const sessionIdRef = useRef<number | null>(null)
  /** `sessionIdRef` 里那条会话归属的书（切书后据此丢弃旧书会话，见 `ensureSession`）。 */
  const sessionBookRef = useRef<string | null>(null)
  /** 当前消息所属的会话：作用域切换时据此判断历史是否已载入（见 `useAiHistoryLoad`）。 */
  const loadedSessionRef = useRef<number | null>(null)
  /** 当前会话摘要的同步副本（发送路径在异步分支里读）。 */
  const summaryRef = useRef<SavedSummary | null>(null)
  const providerRef = useRef<AiProviderId>('deepseek')
  const modelRef = useRef(model)
  const bookIdRef = useRef(bookId)
  const chapterIdRef = useRef<number | null>(chapterId)
  const activeRequestRef = useRef<ActiveRequest | null>(null)
  /** 会话回调走 ref：异步路径 / 流式回调里读最新值，且不拖累 effect 依赖。 */
  const sessionCallbacksRef = useRef<AiSessionCallbacks>({ onSessionCreated, onSessionTitled })

  // 模型快照：发送 / 建会话都在异步路径里读，用 ref 取最新值。
  useEffect(() => {
    modelRef.current = model
  }, [model])

  useEffect(() => {
    sessionCallbacksRef.current = { onSessionCreated, onSessionTitled }
  }, [onSessionCreated, onSessionTitled])

  /* ---------- 消息写入（同步副本 + state 双写） ---------- */

  const applyMessages = useCallback((next: AiConversationMessage[]): void => {
    messagesRef.current = next
    setMessages(next)
  }, [])

  const applySummary = useCallback((next: SavedSummary | null): void => {
    summaryRef.current = next
    setSummary(next)
  }, [])

  const patchMessage = useCallback(
    (id: string, patch: Partial<AiConversationMessage>): void => {
      applyMessages(messagesRef.current.map((m) => (m.id === id ? { ...m, ...patch } : m)))
    },
    [applyMessages]
  )

  /* ---------- 配置 / 会话 ---------- */

  const { resolveProvider, ensureSession } = useAiSession({
    bookIdRef,
    sessionIdRef,
    sessionBookRef,
    loadedSessionRef,
    providerRef,
    modelRef,
    sessionCallbacksRef
  })

  const { stopActive, handleError } = useAiStream({
    activeRequestRef,
    patchMessage,
    setGenerating,
    setCompressing,
    sessionCallbacksRef
  })

  /* ---------- 发送 ---------- */

  const send = useCallback(
    (compose: AiComposeInput): Promise<boolean> => {
      // 同一时刻只允许一个请求（UI 也会按 generating / compressing 禁用）。
      if (activeRequestRef.current !== null) return Promise.resolve(false)
      const api = window.api?.ai
      if (!api) return Promise.resolve(false)

      // system + user 两条（输入与上下文都为空时为空数组 → 直接忽略）。
      const composed = composeMessages(compose)
      if (composed.length === 0) return Promise.resolve(false)
      // 本轮上下文快照（类型 / 字数 / 前段片段）：user / assistant 各落一份，重开后仍可显示。
      const contextSnapshot = buildContextSnapshot(compose)

      // 自由对话带历史（不含空内容消息；报错中断的半截回复仍带上，system 不落库）。
      const history: AiConversationMessage[] =
        compose.action === 'chat' ? selectChatHistory(messagesRef.current) : []

      const request = createActiveRequest({
        sessionId: sessionIdRef.current,
        chapterId: chapterIdRef.current,
        action: compose.action,
        ...(compose.selection !== undefined ? { selection: compose.selection } : {}),
        contextSnapshot
      })
      activeRequestRef.current = request
      setNotice(null)
      setGenerating(true)
      setCompressing(false)
      const baseMessages = messagesRef.current
      // user 气泡只在有展示文本时出现：输入为空时退回面板给的 `display`
      // （完整选中文本 / 「卷名 · 章名」），让「只勾上下文」的轮次在历史里也看得出做了什么；
      // `display` 不进模型消息。输入与上下文同时存在时，`attach` 另挂预览（不落库）。
      const userText = resolveUserText(compose)
      applyMessages(
        createOptimisticMessages({
          base: baseMessages,
          userText,
          assistantId: request.assistantId,
          chapterId: request.chapterId,
          action: compose.action,
          ...(compose.attach !== undefined ? { attach: compose.attach } : {}),
          ...(compose.selection !== undefined ? { selection: compose.selection } : {}),
          contextSnapshot
        })
      )
      /** 超预算拒绝：撤掉本轮乐观消息、恢复输入（由调用方按 false 处理）。 */
      const reject = (usedTokens: number, limitTokens: number): false => {
        if (activeRequestRef.current === request) {
          activeRequestRef.current = null
          setGenerating(false)
          setCompressing(false)
          setNotice({ usedTokens, limitTokens })
          applyMessages(baseMessages)
        }
        return false
      }

      return (async (): Promise<boolean> => {
        // 所有请求都要落库，故先确保会话（同时供 opencode 的 x-opencode-session 头）。
        const ensured = await ensureSession()
        // 等待期间被中止 / 切书 / 卸载：放弃本次启动（调用方恢复输入）。
        if (activeRequestRef.current !== request) return false
        const sessionId = ensured.id
        request.sessionId = sessionId

        try {
          const provider = await resolveProvider()
          if (activeRequestRef.current !== request) return false
          const modelId = modelRef.current.trim()

          if (ensured.created && sessionId !== null) {
            request.autoTitle = { provider, model: modelId, firstUserText: userText }
          }

          // 发送前判定：固定部分超窗口 → 拒绝；达 80% → 摘要 / 截断。
          // 带 provider：优先采用服务商自报窗口，且与占用条共用同一缓存键。
          const limitTokens = (await resolveContextLimit(modelId, provider)).tokens
          if (activeRequestRef.current !== request) return false

          // 设置页「启用自动压缩」：关闭时仍截断 / 拒绝，但不额外发摘要请求。
          const compress = await readCompressionEnabled()
          if (activeRequestRef.current !== request) return false

          if (compose.action === 'chat') setCompressing(true)
          const prepared = await prepareOutgoingMessages({
            composed,
            history,
            summary: compose.action === 'chat' ? summaryRef.current : null,
            limitTokens,
            provider,
            model: modelId,
            compress,
            persistSummary: async (covered, text) => {
              if (sessionId === null) return null
              await appendMessage(sessionId, 'system', encodeSummaryRow(covered, text), {
                chapterId: request.chapterId
              })
              return { id: 0, content: text, covered }
            }
          })
          if (activeRequestRef.current !== request) return false
          setCompressing(false)

          if (!prepared.ok) {
            return reject(prepared.usedTokens, prepared.limitTokens)
          }

          // 校准分母：本次实际发出的消息估算值随请求保存，done 时与真实 prompt_tokens 比对。
          request.estimatedPromptTokens = estimateMessages(prepared.messages)
          if (modelId !== '') request.calibrationKey = `${provider}/${modelId}`

          if (compose.action === 'chat' && prepared.summary) {
            applySummary(prepared.summary)
          }
          if (prepared.divider?.kind === 'compacted') {
            const covered = prepared.summary?.covered ?? summaryRef.current?.covered ?? 0
            applyMessages(insertCompactionDivider(messagesRef.current, covered, prepared.divider))
          }

          if (sessionId !== null && userText !== '') {
            void appendMessage(sessionId, 'user', userText, {
              chapterId: request.chapterId,
              action: compose.action,
              contextSnapshot
            })
          }

          await api.chat.start({
            requestId: request.requestId,
            messages: prepared.messages,
            ...(sessionId !== null ? { sessionId: String(sessionId) } : {}),
            provider,
            ...(modelId !== '' ? { model: modelId } : {})
          })
          return true
        } catch (error) {
          if (activeRequestRef.current !== request) return true
          chatLog.warn('AI 请求启动失败', error)
          handleError(request, UNKNOWN_ERROR)
          return true
        } finally {
          // 压缩 / 启动阶段任何退出（抛错、提前 return、拒绝、正常）都复位，避免 UI 卡在「整理中」。
          setCompressing(false)
        }
      })()
    },
    [applyMessages, applySummary, ensureSession, handleError, resolveProvider]
  )

  const abort = useCallback((): void => {
    stopActive(true)
  }, [stopActive])

  /* ---------- 章节 / 会话 / 面板切换：清空 + 载入历史 ---------- */

  // 历史载入集中在 `useAiHistoryLoad`；须在下方 ref 同步 effect 之前调用（先读旧 bookId 判定作用域）。
  const { hydrating, historyError, retryHistoryLoad } = useAiHistoryLoad({
    bookId,
    active,
    sessionId,
    bookIdRef,
    sessionIdRef,
    sessionBookRef,
    activeRequestRef,
    loadedSessionRef,
    applyMessages,
    applySummary,
    setNotice,
    stopActive
  })

  // ref 同步（无副作用）。必须在历史载入 effect 之后：否则切书时 ref 已被写成新值，
  // 该 effect 会把 `bookChanged` 误判为 false。切章只更新章快照，不影响消息与请求。
  useEffect(() => {
    bookIdRef.current = bookId
    chapterIdRef.current = chapterId
  }, [bookId, chapterId])

  return {
    messages,
    generating,
    compressing,
    hydrating,
    historyError,
    retryHistoryLoad,
    summary,
    notice,
    send,
    abort
  }
}
