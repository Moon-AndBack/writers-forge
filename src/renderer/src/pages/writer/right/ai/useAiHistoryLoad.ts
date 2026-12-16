import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { chatLog, loadSessionMessages } from './chatRuntime'
import type { ActiveRequest, AiConversationMessage } from './chatRuntime'
import type { SavedSummary } from './contextSummary'

export interface AiHistoryLoadInput {
  bookId: string
  /** 面板当前可见（页签 / 模块）。false 只中止在途请求，**不清空消息**。 */
  active: boolean
  /** 当前选中的会话；null = 新对话草稿（首次发送时创建）。 */
  sessionId: number | null
  /** 上一轮渲染的书 id（与 props 比对判断切书）。 */
  bookIdRef: RefObject<string>
  /** 当前指向的会话 id（发送路径会先行写入）。 */
  sessionIdRef: RefObject<number | null>
  /** `sessionIdRef` 所指会话归属的书。 */
  sessionBookRef: RefObject<string | null>
  /** 在途请求（载入期间已发起请求时不得用历史覆盖乐观消息）。 */
  activeRequestRef: RefObject<ActiveRequest | null>
  /** 消息当前所属的会话（null = 消息已清空 / 不属于任何会话）。 */
  loadedSessionRef: RefObject<number | null>
  applyMessages: (next: AiConversationMessage[]) => void
  applySummary: (next: SavedSummary | null) => void
  setNotice: (next: null) => void
  stopActive: (finalize: boolean) => void
}

/**
 * 会话 / 书籍 / 面板作用域切换时的历史载入（从 `useAiConversation` 拆出，见 AGENTS §3）。
 *
 * 作用域规则：
 * - 切书 / 切会话：中止在途请求（半截回复落库）→ 指向目标会话 → 清空旧消息 → 载入历史；
 * - **面板切走（`active=false`）只中止在途请求、保留消息**：页签 / 模块只是隐藏，
 *   回来时消息还在便直接复用；早退条件同时比对 `loadedSessionRef`，消息若已被清空
 *   （不再属于该会话）即便 `sessionId` 未变也会真正重载，不会出现「会话在而消息空」。
 * - 发送路径新建会话时已由 `ensureSession` 写入 `loadedSessionRef`，该次 prop 变化
 *   不会被误判成切换会话（避免中止刚启动的请求）。
 *
 * 返回值：历史加载中 / 历史读取失败 / 重试入口（均按面板可见性与会话有效性收口）。
 */
export interface AiHistoryLoadState {
  /** 是否正在读取会话历史。 */
  hydrating: boolean
  /** 当前会话历史读取是否失败（失败状态，不伪装为空对话）。 */
  historyError: boolean
  /** 重试读取当前会话历史（不清空已有消息 / 摘要）。 */
  retryHistoryLoad: () => void
}

export function useAiHistoryLoad(input: AiHistoryLoadInput): AiHistoryLoadState {
  const {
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
  } = input
  const [loading, setLoading] = useState(false)
  const [historyError, setHistoryError] = useState(false)
  /** 历史读取请求序号：新请求 / 作用域切换 / 卸载都会作废在途读取。 */
  const requestSeqRef = useRef(0)

  const fetchHistory = useCallback(
    async (targetSessionId: number): Promise<void> => {
      const seq = requestSeqRef.current + 1
      requestSeqRef.current = seq
      const isCancelled = (): boolean => requestSeqRef.current !== seq
      setLoading(true)
      setHistoryError(false)
      const api = window.api?.ai
      if (!api) {
        if (!isCancelled()) setLoading(false)
        return
      }

      try {
        const loaded = await loadSessionMessages({
          api,
          sessionId: targetSessionId,
          isCancelled
        })
        if (isCancelled() || loaded === null) return
        // 载入期间用户已发起新请求（乐观消息已在界面上）：不用历史覆盖，避免丢失流式占位。
        if (activeRequestRef.current !== null) return
        loadedSessionRef.current = targetSessionId
        applySummary(loaded.summary)
        applyMessages(loaded.messages)
      } catch (error) {
        if (!isCancelled()) {
          chatLog.warn('AI 会话载入失败', error)
          setHistoryError(true)
        }
      } finally {
        if (!isCancelled()) setLoading(false)
      }
    },
    [activeRequestRef, loadedSessionRef, applyMessages, applySummary]
  )

  const retryHistoryLoad = useCallback((): void => {
    if (!active || sessionId === null) return
    void fetchHistory(sessionId)
  }, [active, fetchHistory, sessionId])

  useEffect(() => {
    // 只按「书」判断作用域：切章不重置（消息保留、在途请求不中止、会话不变）。
    const bookChanged = bookIdRef.current !== bookId

    // 面板切走：只中止在途请求，不清空消息（回来直接复用，不额外打历史 IPC）。
    if (!active && !bookChanged && sessionId === sessionIdRef.current) {
      stopActive(false)
      return undefined
    }

    // 会话由发送路径新建（ref 已先行指向该 id）：忽略这次 prop 变化，否则会中止刚启动的请求。
    // `loadedSessionRef` 兜底：消息已不属于该会话（被清空）时，即便 sessionId 未变也重载。
    if (
      !bookChanged &&
      active &&
      sessionId !== null &&
      sessionIdRef.current === sessionId &&
      loadedSessionRef.current === sessionId
    ) {
      return undefined
    }

    // 切书 / 切会话 / 返回面板且历史缺失：中止在途（半截回复落库）→ 指向目标 → 清空旧消息。
    stopActive(false)
    sessionIdRef.current = sessionId
    sessionBookRef.current = bookId
    loadedSessionRef.current = null
    applyMessages([])
    applySummary(null)
    setNotice(null)
    setHistoryError(false)

    // 会话与章解耦：无选中章节时仍可载入当前会话历史。
    if (!active || sessionId === null) return undefined

    // 异步 IIFE 包裹：加载态 setState 不放在 effect 同步段（避免级联渲染告警）。
    void (async () => {
      await fetchHistory(sessionId)
    })()

    return () => {
      // 作用域切换 / 卸载：作废在途读取（迟到结果不写回）。
      requestSeqRef.current += 1
    }
  }, [
    active,
    bookId,
    sessionId,
    bookIdRef,
    sessionIdRef,
    sessionBookRef,
    activeRequestRef,
    loadedSessionRef,
    applyMessages,
    applySummary,
    setNotice,
    stopActive,
    fetchHistory
  ])

  return {
    hydrating: active && sessionId !== null && loading,
    historyError: active && sessionId !== null && historyError,
    retryHistoryLoad
  }
}
