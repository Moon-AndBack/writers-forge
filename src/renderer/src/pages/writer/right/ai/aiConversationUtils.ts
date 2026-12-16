import type { AiConversationMessage } from './chatRuntime'
import type { AiComposeInput } from './functions'

/**
 * 章节右栏 AI · 会话纯工具（从 `useAiConversation` 拆出，见 AGENTS §3）。
 */

/** 会话创建 / 自动命名回调的快照（异步路径与流式回调经 ref 读取）。 */
export interface AiSessionCallbacks {
  onSessionCreated?: (id: number) => void
  onSessionTitled?: () => void
}

/**
 * 自由对话历史：不含空内容消息；报错中断的半截回复仍带上——它是模型自己的产出，
 * 丢掉会断掉多轮连贯性，界面已另行标注「因错误中断」。
 */
export function selectChatHistory(messages: AiConversationMessage[]): AiConversationMessage[] {
  return messages.filter(
    (m) => m.content.trim() !== '' && (m.interrupted === true || m.error === undefined)
  )
}

/**
 * 本轮 user 气泡的展示文本：输入为空时退回面板给的 `display`
 * （完整选中文本 / 「卷名 · 章名」），让「只勾上下文」的轮次在历史里也看得出做了什么；
 * `display` 不进模型消息。
 */
export function resolveUserText(compose: AiComposeInput): string {
  return compose.input.trim() || compose.display?.trim() || ''
}
