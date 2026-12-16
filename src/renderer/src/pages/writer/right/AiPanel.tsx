import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, useToast } from '../../../components/ui'
import { LoadErrorState } from '../../../components/LoadErrorState'
import { useRichTextEditor } from '../../../components/editor/richTextEditorContext'
import { useAiConversation } from './ai/useAiConversation'
import { useAiSessions } from './ai/useAiSessions'
import { AiSessionBar } from './ai/AiSessionBar'
import { toOption } from './ai/panelUtils'
import { useApplyToEditor } from './ai/useApplyToEditor'
import { useAiModels } from './ai/useAiModels'
import { useBookProfile } from './ai/useBookProfile'
import { AiChatList } from './ai/AiChatList'
import { AiComposer } from './ai/AiComposer'
import { useEditorMetrics } from './ai/useEditorMetrics'
import { useAiPanelComposer } from './ai/useAiPanelComposer'
import { useProofread } from './ai/proofread/useProofread'
import { ProofreadView } from './ai/proofread/ProofreadView'
import type { ChapterStatus } from '../chapters/chapterTree'

export interface AiPanelProps {
  bookId: string
  chapterId: number | null
  /** 当前章的「卷名 · 章名」（携带全文时气泡用它替代正文；缺失时退回功能名）。 */
  chapterPath?: string
  /** 当前章状态（`done` → 定稿只读，校对据此提示；缺失时用编辑器可编辑态兜底）。 */
  chapterStatus?: ChapterStatus | null
  /**
   * 全书章 id → 位置串（「卷X 卷名 · 第X章 章名」），用于跨章回复的来源提示；
   * 由 `RightPane` 经 `formatChapterPlace` 记忆化生成。
   */
  chapterPlaces: ReadonlyMap<number, string>
  /** 点击跨章回复的来源提示：跳到来源章（模块切换与选中由页面层处理）。 */
  onOpenChapter: (chapterId: number) => void
  /** 页签是否可见（用于惰性加载）。 */
  active: boolean
  /** 视图切换上报（`chat` / `proofread`），右栏页签据此把 AI 项文案换成「校对」。 */
  onModeChange?: (mode: 'chat' | 'proofread') => void
}

/**
 * 章节右栏 AI 面板（逻辑层见 `right/ai/`）：会话栏 → 对话记录（`AiChatList`）→
 * 统一输入区（`AiComposer`：作品设定开关 + 输入框 + 控件行 + 状态行）。
 *
 * 请求口径：功能规则进 system，输入 + 勾选的上下文进 user（见 `composeMessages`）；
 * 作品设定只进 system（见 `useBookProfile`），可由开关关闭。「携带全文」与「携带选中文本」
 * 互斥；气泡显示功能名，输入为空时正文顶替为选中文本 / 卷名 · 章名。
 *
 * 模型 / 会话 / 对话 / 校对 / 回插 / 指标 / 上下文占用：本层编排，逻辑见 `ai/` 各 hook。
 * 选区快照：点「发送」瞬间读一次（`captureSelection`），随 assistant 消息保存（仅内存）。
 */
export function AiPanel({
  bookId,
  chapterId,
  chapterPath,
  chapterStatus = null,
  chapterPlaces,
  onOpenChapter,
  active,
  onModeChange
}: AiPanelProps) {
  const { t } = useTranslation('ai')
  const { t: tCommon } = useTranslation('common')
  const { show: showToast, node: toastNode } = useToast()
  const { editor } = useRichTextEditor('chapter')

  /** 面板视图：对话 / 本章校对（结果状态在 `useProofread` 内，跨视图保留）。 */
  const [mode, setMode] = useState<'chat' | 'proofread'>('chat')

  // 视图切换上报右栏页签（AI 项文案随之换成「校对」），卸载时复位为对话。
  const onModeChangeRef = useRef(onModeChange)
  useEffect(() => {
    onModeChangeRef.current = onModeChange
    onModeChangeRef.current?.(mode)
  }, [mode, onModeChange])
  useEffect(() => () => onModeChangeRef.current?.('chat'), [])

  // 跨章跳转回调引用稳定：父层重渲染不使消息气泡的 memo 失效。
  const onOpenChapterRef = useRef(onOpenChapter)
  useEffect(() => {
    onOpenChapterRef.current = onOpenChapter
  }, [onOpenChapter])
  const handleOpenChapter = useCallback((id: number): void => {
    onOpenChapterRef.current(id)
  }, [])
  /* ---------- 模型（写回全局配置） ---------- */

  const modelsState = useAiModels(active)
  const { selectModel } = modelsState
  const model = modelsState.current

  const modelOptions = useMemo(() => {
    if (model !== '' && !modelsState.models.includes(model)) {
      return [{ value: model, label: model }, ...modelsState.models.map(toOption)]
    }
    return modelsState.models.map(toOption)
  }, [model, modelsState.models])

  /** 切换模型：写回全局配置；失败回退旧值并提示。 */
  const handleModelChange = useCallback(
    (value: string): void => {
      void selectModel(value).then((saved) => {
        if (!saved) showToast(t('panel.model.saveFailed'))
      })
    },
    [selectModel, showToast, t]
  )

  /** 当前书籍的作品设定（无书 / 未激活 / 读取失败 → 空串）。 */
  const profile = useBookProfile(bookId, active)

  /* ---------- 会话 ---------- */

  const {
    sessions: sessionList,
    activeSessionId,
    loading: sessionsLoading,
    loadError: sessionsLoadError,
    select: selectSession,
    notifyCreated: notifySessionCreated,
    refresh: refreshSessions,
    rename: renameSession,
    remove: removeSession
  } = useAiSessions({ bookId, active })

  const handleNewSession = useCallback((): void => {
    selectSession(null)
  }, [selectSession])

  /** 新建会话被 AI 自动命名后刷新列表（不改当前选中，避免抢回用户已切换的会话）。 */
  const handleSessionTitled = useCallback((): void => {
    void refreshSessions()
  }, [refreshSessions])

  const {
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
  } = useAiConversation({
    bookId,
    chapterId,
    active,
    model,
    sessionId: activeSessionId,
    onSessionCreated: notifySessionCreated,
    onSessionTitled: handleSessionTitled
  })

  /** 本章校对：状态机挂在这里，切视图只卸载视图、结果保留（切章 / 切书由 hook 清空）。 */
  const proofread = useProofread({
    editor,
    bookId,
    chapterId,
    chapterStatus,
    active: active && mode === 'proofread',
    chatBusy: generating
  })
  const { status: proofreadStatus, stop: proofreadStop } = proofread

  const handleOpenProofread = useCallback((): void => {
    if (generating || compressing || hydrating) return
    setMode('proofread')
  }, [compressing, generating, hydrating])

  const handleBackToChat = useCallback((): void => {
    // 切视图前显式中止在途批次，避免对话立刻发请求与校对并发。
    if (proofreadStatus === 'running') proofreadStop()
    setMode('chat')
  }, [proofreadStatus, proofreadStop])

  /* ---------- 回插（选区快照随消息走，见 `ai/useApplyToEditor`） ---------- */

  const { captureSelection, handleApplyReplace, handleApplyInsert } = useApplyToEditor({
    editor,
    showToast,
    t
  })

  /**
   * 编辑器派生的只读指标（选区 / 全章字数、选区文案、焦点），订阅逻辑见 `useEditorMetrics`。
   * 页签不可见时传 `active` 门控：不订阅、不统计（字数走 `readTotalChars` 的块级缓存）。
   */
  const metrics = useEditorMetrics(editor, active)

  /* ---------- 统一输入区（输入 / 功能 / 上下文开关 / 发送） ---------- */

  const composer = useAiPanelComposer({
    editor,
    active,
    chapterId,
    chapterPath,
    generating,
    compressing,
    hydrating,
    sessionsLoading,
    metrics,
    captureSelection,
    send,
    bookContext: profile.context,
    t
  })

  /* ---------- 渲染 ---------- */

  if (!active) return null

  if (chapterId === null) {
    return (
      <div className="rp-panel rp-panel--center">
        <div className="rp-list-empty">{t('panel.empty.noChapter')}</div>
      </div>
    )
  }

  if (mode === 'proofread') {
    return (
      <>
        <ProofreadView controller={proofread} onBack={handleBackToChat} />
        {toastNode}
      </>
    )
  }

  const modelHint = modelsState.loading
    ? t('panel.model.loading')
    : modelOptions.length === 0 && modelsState.error === null
      ? t('panel.model.empty')
      : null

  const chatLoading = hydrating || (sessionsLoading && sessionList.length === 0)
  const historyLoadFailed = !chatLoading && historyError && messages.length === 0
  const emptyText = chatLoading
    ? t('panel.sessions.loading')
    : historyLoadFailed || (sessionsLoadError && sessionList.length === 0)
      ? tCommon('loadFailedTitle')
      : t('panel.empty.chat')

  return (
    <div className="rp-panel">
      {/* 会话栏：一行承载「当前会话下拉 + 操作 + 新建」（见 AiSessionBar） */}
      {/* 会话列表读取失败且无可用会话：用行内错误替代会话栏，避免把失败显示成「新对话」。 */}
      {sessionsLoadError && sessionList.length === 0 ? (
        <div className="ai-panel__error" role="alert">
          <span>{t('panel.sessions.loadFailed')}</span>
          <Button size="sm" variant="secondary" onClick={() => void refreshSessions()}>
            {tCommon('retry')}
          </Button>
        </div>
      ) : (
        <AiSessionBar
          sessions={sessionList}
          activeSessionId={activeSessionId}
          busy={generating || compressing || hydrating}
          onSelect={selectSession}
          onCreate={handleNewSession}
          onRename={renameSession}
          onDelete={removeSession}
          onProofread={handleOpenProofread}
        />
      )}

      {/* 主体：对话记录（占满剩余高度，自身滚动；自动贴底见 `AiChatList`） */}
      {historyLoadFailed ? (
        <div className="rp-card rp-card--list ai-chat">
          <LoadErrorState compact onRetry={retryHistoryLoad} />
        </div>
      ) : (
        <AiChatList
          messages={messages}
          chapterId={chapterId}
          chapterPlaces={chapterPlaces}
          onOpenChapter={handleOpenChapter}
          onApplyReplace={handleApplyReplace}
          onApplyInsert={handleApplyInsert}
          emptyText={emptyText}
        />
      )}

      {/* 统一输入区：作品设定开关 + 第一行输入，第二行模型 / 功能 / 上下文 / 发送 */}
      <AiComposer
        composer={composer}
        editor={editor}
        active={active}
        messages={messages}
        summaryCovered={summary?.covered ?? 0}
        summaryText={summary?.content ?? ''}
        selectionText={metrics.selectionText}
        profile={profile}
        models={modelsState}
        modelOptions={modelOptions}
        onModelChange={handleModelChange}
        modelHint={modelHint}
        generating={generating}
        onAbort={abort}
        compressing={compressing}
        notice={notice}
      />

      {toastNode}
    </div>
  )
}

export default AiPanel
