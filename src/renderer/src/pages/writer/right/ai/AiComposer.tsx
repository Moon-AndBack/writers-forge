import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import type { Editor } from '@tiptap/core'
import { Textarea } from '../../../../components/ui'
import type { SelectOption } from '../../../../components/ui'
import { AiComposerStatus } from './AiComposerStatus'
import { AiControls } from './AiControls'
import { BuiltinPrompt } from './BuiltinPrompt'
import type { AiConversationMessage, AiContextNotice } from './chatRuntime'
import type { AiModelsState } from './useAiModels'
import type { AiPanelComposerState } from './useAiPanelComposer'
import type { BookProfileState } from './useBookProfile'
import { readFullText } from './panelUtils'
import { useContextUsage } from './useContextUsage'

/**
 * AI 面板的统一输入区（从 `AiPanel.tsx` 抽出，控制单文件行数，AGENTS §3）。
 *
 * 底部 `.ai-panel__composer` 的完整布局：作品设定开关（`BuiltinPrompt`）→
 * 多行输入框（Enter 发送 / Shift+Enter 换行）→ 控件行（`AiControls`：模型 / 功能 /
 * 上下文 / 发送）→ 状态行（`AiComposerStatus`：字数 / 错误 / 占用）。
 *
 * 状态与请求逻辑由 `useAiPanelComposer` 持有，本组件订阅输入草稿并做受控渲染；
 * 模型列表状态由 `AiPanel` 传入。
 */
export interface AiComposerProps {
  /** 输入区状态与动作（输入 / 功能 / 上下文开关 / 发送）。 */
  composer: AiPanelComposerState
  /** 正文编辑器（携带全文占用估算）。 */
  editor: Editor | null
  /** 面板是否激活（上下文占用估算门控）。 */
  active: boolean
  /** 当前会话消息（上下文占用估算）。 */
  messages: AiConversationMessage[]
  /** 已被摘要覆盖的消息条数（上下文占用估算）。 */
  summaryCovered: number
  /** 已存摘要正文（上下文占用估算）。 */
  summaryText: string
  /** 当前选区文本（携带选中文本时上下文占用估算）。 */
  selectionText: string
  /** 当前书籍的作品设定（空串时整块不渲染）。 */
  profile: BookProfileState
  /** 模型列表状态（当前模型 / 错误 / 加载 / 刷新）。 */
  models: AiModelsState
  modelOptions: SelectOption[]
  /** 请求切换模型（写回全局配置，失败由调用方提示）。 */
  onModelChange: (value: string) => void
  /** 模型加载中 / 空列表的行内提示（无则 null）。 */
  modelHint: string | null
  /** 是否正在生成（发送按钮切换成「停止」）。 */
  generating: boolean
  /** 中止当前请求（生成中「停止」）。 */
  onAbort: () => void
  /** 是否正在整理上下文（摘要 / 截断）。 */
  compressing: boolean
  /** 上次发送因超预算被拒（null = 无）。 */
  notice: AiContextNotice | null
}

export function AiComposer({
  composer,
  editor,
  active,
  messages,
  summaryCovered,
  summaryText,
  selectionText,
  profile,
  models,
  modelOptions,
  onModelChange,
  modelHint,
  generating,
  onAbort,
  compressing,
  notice
}: AiComposerProps) {
  const { t } = useTranslation('ai')
  /** 输入框草稿：只在本组件订阅，按键不触发 `AiPanel` 重渲染。 */
  const input = useSyncExternalStore(
    composer.subscribeInput,
    composer.getInputSnapshot,
    composer.getInputSnapshot
  )
  /** 携带的上下文正文：全文读取走 `readFullText` 的 doc 级缓存，键盘重渲染不重扫全篇。 */
  const carryContext = composer.carryFull
    ? readFullText(editor)
    : composer.carrySelection
      ? selectionText
      : ''
  /** 上下文占用估算：草稿按防抖参与（与原 `AiPanel` 口径一致）。 */
  const usage = useContextUsage({
    model: models.current,
    provider: models.provider ?? undefined,
    messages,
    covered: summaryCovered,
    summaryText,
    draft: input,
    carryContext,
    active
  })

  return (
    <div className="ai-panel__composer">
      <BuiltinPrompt
        enabled={composer.carryBuiltin}
        onToggle={composer.setCarryBuiltin}
        text={profile.context}
        hasCategories={profile.hasCategories}
      />
      <Textarea
        className="ai-panel__input"
        size="sm"
        rows={3}
        value={input}
        placeholder={t('panel.composer.placeholder')}
        aria-label={t('panel.composer.placeholder')}
        onChange={(event) => composer.setInput(event.target.value)}
        onKeyDown={composer.handleComposerKeyDown}
      />
      <AiControls
        model={models.current}
        modelOptions={modelOptions}
        onModelChange={onModelChange}
        action={composer.action}
        actionOptions={composer.actionOptions}
        onActionChange={composer.setAction}
        carryFull={composer.carryFull}
        carrySelection={composer.carrySelection}
        onToggleCarryFull={() => composer.handleCarryFullChange(!composer.carryFull)}
        onToggleCarrySelection={() => composer.handleCarrySelectionChange(!composer.carrySelection)}
        generating={generating}
        canSend={composer.canSendForInput(input)}
        onSend={composer.handleSend}
        onAbort={onAbort}
      />
      <AiComposerStatus
        error={models.error}
        errorLoading={models.loading}
        onRefresh={models.refresh}
        modelHint={modelHint}
        hint={composer.carryHint}
        usage={usage}
        compressing={compressing}
        notice={notice}
      />
    </div>
  )
}

export default AiComposer
