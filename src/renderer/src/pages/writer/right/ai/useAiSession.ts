import { useCallback } from 'react'
import type { RefObject } from 'react'
import type { AiProviderId } from '../../../../../../preload/types/ai'
import { chatLog } from './chatRuntime'
import type { EnsuredSession } from './chatRuntime'
import type { AiSessionCallbacks } from './aiConversationUtils'

/**
 * 章节右栏 AI · 配置读取与会话确保（从 `useAiConversation` 拆出，见 AGENTS §3）。
 *
 * 会话按书归属、与章无关；所有状态经调用方的 ref 读写。
 */
export function useAiSession(input: {
  bookIdRef: RefObject<string>
  sessionIdRef: RefObject<number | null>
  sessionBookRef: RefObject<string | null>
  loadedSessionRef: RefObject<number | null>
  providerRef: RefObject<AiProviderId>
  modelRef: RefObject<string>
  sessionCallbacksRef: RefObject<AiSessionCallbacks>
}): {
  resolveProvider: () => Promise<AiProviderId>
  ensureSession: () => Promise<EnsuredSession>
} {
  const {
    bookIdRef,
    sessionIdRef,
    sessionBookRef,
    loadedSessionRef,
    providerRef,
    modelRef,
    sessionCallbacksRef
  } = input

  /** 读取当前服务商（失败回退到上一次读到的值）。 */
  const resolveProvider = useCallback(async (): Promise<AiProviderId> => {
    const api = window.api?.ai
    if (!api) return providerRef.current
    try {
      const config = await api.config.get()
      providerRef.current = config.provider
      return config.provider
    } catch (error) {
      chatLog.warn('AI 配置读取失败，沿用上次服务商', error)
      return providerRef.current
    }
  }, [providerRef])

  /** 确保当前书有会话（会话按书归属，与章无关；已有则直接复用）。 */
  const ensureSession = useCallback(async (): Promise<EnsuredSession> => {
    const book = bookIdRef.current
    // 只复用「同一本书」的会话：切书后旧 id 必须丢弃，切章则不受影响。
    if (sessionIdRef.current !== null && sessionBookRef.current === book) {
      return { id: sessionIdRef.current, created: false }
    }
    const api = window.api?.ai
    if (!api) return { id: null, created: false }
    const provider = await resolveProvider()

    try {
      const created = await api.sessions.create({
        bookId: book,
        provider,
        model: modelRef.current
      })
      const id = created?.id ?? null
      sessionIdRef.current = id
      sessionBookRef.current = book
      // 新会话的消息列表（含本轮乐观消息）即归属该 id：避免随后的 sessionId prop 变化
      // 被当成「切换会话」而中止刚启动的请求 / 清空消息。
      loadedSessionRef.current = id
      if (id !== null) sessionCallbacksRef.current.onSessionCreated?.(id)
      return { id, created: id !== null }
    } catch (error) {
      chatLog.warn('AI 会话创建失败', error)
      return { id: null, created: false }
    }
  }, [
    bookIdRef,
    loadedSessionRef,
    modelRef,
    resolveProvider,
    sessionBookRef,
    sessionCallbacksRef,
    sessionIdRef
  ])

  return { resolveProvider, ensureSession }
}
