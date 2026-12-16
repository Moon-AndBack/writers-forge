import { useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ChatMessage } from './ChatMessage'
import type { AiComposeAction } from './functions'
import type { AiConversationMessage } from './chatRuntime'

/**
 * AI 面板的消息列表（从 `AiPanel.tsx` 抽出，控制单文件行数，AGENTS §3）。
 *
 * 只管主体滚动区：自动贴底（消息变化后滚到末尾）+ 空态 + 消息气泡 / 压缩分隔行。
 * 文案走 `ai` 命名空间；空态文案（加载 / 错误 / 无对话）由 `AiPanel` 按状态判定后传入。
 */
export interface AiChatListProps {
  messages: AiConversationMessage[]
  /** 当前章（回插与来源提示的判定基准）。 */
  chapterId: number
  /** 全书章 id → 位置串（跨章回复的来源提示）。 */
  chapterPlaces: ReadonlyMap<number, string>
  onOpenChapter: (chapterId: number) => void
  onApplyReplace: (message: AiConversationMessage) => void
  onApplyInsert: (message: AiConversationMessage) => void
  /** 空态文案（已翻译；调用方按加载 / 错误 / 无对话择一）。 */
  emptyText: string
}

export function AiChatList({
  messages,
  chapterId,
  chapterPlaces,
  onOpenChapter,
  onApplyReplace,
  onApplyInsert,
  emptyText
}: AiChatListProps) {
  const { t } = useTranslation('ai')

  /* ---------- 自动贴底 ---------- */

  const listRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const list = listRef.current
    if (list === null) return
    list.scrollTop = list.scrollHeight
  }, [messages])

  /* 历史消息的功能兜底：按消息一次推导并缓存（等价 `fallbackActionFor`），仅消息变化时重算。 */
  const fallbackActions = useMemo(() => {
    const actions: Array<AiComposeAction | undefined> = []
    let pairedAction: AiComposeAction | undefined
    for (const message of messages) {
      actions.push(pairedAction)
      if (message.divider === undefined && message.role === 'user') pairedAction = message.action
    }
    return actions
  }, [messages])

  return (
    <div ref={listRef} className="rp-card rp-card--list ai-chat">
      {messages.length === 0 ? (
        <div className="rp-list-empty">{emptyText}</div>
      ) : (
        messages.map((message, index) =>
          message.divider !== undefined ? (
            <div key={message.id} className="ai-chat__divider" role="separator">
              {t(message.divider.kind === 'truncated' ? 'message.truncated' : 'message.compacted', {
                rounds: message.divider.rounds
              })}
            </div>
          ) : (
            <ChatMessage
              key={message.id}
              message={message}
              chapterId={chapterId}
              fallbackAction={fallbackActions[index]}
              otherChapterPlace={
                message.chapterId != null && message.chapterId !== chapterId
                  ? (chapterPlaces.get(message.chapterId) ?? null)
                  : undefined
              }
              onOpenChapter={onOpenChapter}
              onApplyReplace={onApplyReplace}
              onApplyInsert={onApplyInsert}
            />
          )
        )
      )}
    </div>
  )
}

export default AiChatList
