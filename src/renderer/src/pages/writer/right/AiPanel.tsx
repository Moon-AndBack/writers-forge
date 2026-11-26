import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Textarea, useToast } from '../../../components/ui'
import { useRichTextEditor } from '../../../components/editor/richTextEditorContext'
import {
  clearSelectionMirror,
  showSelectionMirror
} from '../../../components/editor/linkSelectionMirror'
import { AI_QUICK_ACTIONS } from './ai/functions'
import type { AiComposeAction } from './ai/functions'
import { useAiConversation } from './ai/useAiConversation'
import { useAiSessions } from './ai/useAiSessions'
import { AiSessionBar } from './ai/AiSessionBar'
import { ACTION_LABEL_KEYS, fallbackActionFor, readFullText, toOption } from './ai/panelUtils'
import { useApplyToEditor } from './ai/useApplyToEditor'
import { useAiModels } from './ai/useAiModels'
import { useBookProfile } from './ai/useBookProfile'
import { AiControls } from './ai/AiControls'
import { BuiltinPrompt } from './ai/BuiltinPrompt'
import { ChatMessage } from './ai/ChatMessage'
import { AiComposerStatus } from './ai/AiComposerStatus'
import { useContextUsage } from './ai/useContextUsage'
import { useEditorMetrics } from './ai/useEditorMetrics'
import { useProofread } from './ai/proofread/useProofread'
import { ProofreadView } from './ai/proofread/ProofreadView'
import type { ChapterStatus } from '../chapters/chapterTree'

/** 失焦期选区镜像饰带类名（样式见 `styles/writer-ai-marks.css` 的 `.ai-selection-mirror`）。 */
const AI_SELECTION_MIRROR_CLASS = 'ai-selection-mirror'

export interface AiPanelProps {
  bookId: string
  chapterId: number | null
  /** 当前章的「卷名 · 章名」（携带全文时气泡用它替代正文；缺失时退回功能名）。 */
  chapterPath?: string
  /** 当前章状态（`done` → 定稿只读，校对据此提示；缺失时用编辑器可编辑态兜底）。 */
  chapterStatus?: ChapterStatus | null
  /**
   * 全书章 id → 位置串（「卷X 卷名 · 第X章 章名」），用于跨章回复的来源提示；
   * 由 `RightPane` 经 `formatChapterPlace` 记忆化生成（不向本面板传整棵章节树）。
   */
  chapterPlaces: ReadonlyMap<number, string>
  /** 点击跨章回复的来源提示：跳到来源章（模块切换与选中由页面层处理）。 */
  onOpenChapter: (chapterId: number) => void
  /** 页签是否可见（用于惰性加载）。 */
  active: boolean
  /**
   * 视图切换上报（`chat` / `proofread`）：右栏页签据此把 AI 项文案换成「校对」，
   * 返回对话或卸载时复位。缺省不关心。
   */
  onModeChange?: (mode: 'chat' | 'proofread') => void
}

/**
 * 章节右栏 AI 面板（逻辑层见 `right/ai/`）。
 *
 * 统一输入区（不再区分快捷 / 对话模式）：
 * - 主体：对话记录（`.rp-card--list`，占满剩余高度、自动贴底）；
 * - 底部 `.ai-panel__composer`：作品设定开关（「携带内置提示词」，默认开启）+
 *   多行输入框（Enter 发送 / Shift+Enter 换行）+ 控件行（见 `AiControls`）。
 *
 * 请求口径：功能规则进 system，输入框内容 + 勾选的上下文进 user（见 `composeMessages`）；
 * 作品设定（书稿频道 + 分类风格约束，见 `bookContext.ts` / `useBookProfile`）只进 system，
 * 无论润色 / 续写 / 改写 / 翻译 / 自由对话都带（可由开关关闭）。
 * 「携带全文」（整章正文）与「携带选中文本」互斥，默认勾「选中文本」。
 *
 * 气泡口径：胶囊显示功能名；输入为空时正文顶替为「完整选中文本 / 卷名 · 章名」，
 * 输入与携带内容同时存在时另挂 `attach` 预览（分隔线后 3 行折叠，不落库）。
 *
 * 模型：面板模型即全局当前模型（按服务商存于 `ai:<provider>:model`）。切换成功后
 * 写回配置并广播（见 `useAiModels.selectModel` / `aiConfigSync`）；设置页改服务商 /
 * 模型也会经事件同步回面板，避免拿旧服务商的模型名发送。
 *
 * 视图：会话栏右侧「校对」进入本章校对（`ProofreadView`）。结果只存内存，
 * 切章 / 切书清空；切回对话或切页签保留已完成条目（状态机见 `useProofread`）。
 *
 * 会话：同一本书可保存多条会话（跨章共享，切章不打断生成），头部会话栏一行承载
 * 「当前会话下拉 + ⋯ 操作 + 新建」（见 `AiSessionBar`）；默认打开该书最近一条
 * （见 `useAiSessions`），「新建」进入未落库草稿，首次发送时才创建会话；
 * 新建会话的首轮回复完成后由 AI 自动命名（失败回落首条消息截断）。
 *
 * 选区快照：点「发送」的瞬间读一次当前选区（见 `ai/useApplyToEditor` 的
 * `captureSelection`），随本轮 assistant 消息一起保存——回插优先用消息自带的
 * 快照，不重新读，保证「发起请求时选中的那段」就是被替换 / 插入参照的那段；
 * 快照仅内存，不落库。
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

  /** 面板视图：对话 / 本章校对。校对结果状态在 hook 内，跨视图保留。 */
  const [mode, setMode] = useState<'chat' | 'proofread'>('chat')

  // 视图切换上报右栏页签（AI 项文案随之换成「校对」）：用 ref 取最新回调，
  // 卸载时复位为对话，避免面板重新挂载后残留「校对」标签。
  const onModeChangeRef = useRef(onModeChange)
  useEffect(() => {
    onModeChangeRef.current = onModeChange
    onModeChangeRef.current?.(mode)
  }, [mode, onModeChange])
  useEffect(() => () => onModeChangeRef.current?.('chat'), [])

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

  /* ---------- 输入 / 功能 / 上下文勾选 ---------- */

  const [action, setAction] = useState<AiComposeAction>('polish')
  const [input, setInput] = useState('')
  /** 携带整章正文（与 `carrySelection` 互斥）。 */
  const [carryFull, setCarryFull] = useState(false)
  /** 携带编辑器选中文本（默认勾选）。 */
  const [carrySelection, setCarrySelection] = useState(true)
  /**
   * 携带内置提示词（作品设定：频道 + 分类风格约束）：默认开启。
   * 与「携带全文 / 选中文本」不同——它进 system，所有功能（含自由对话）都带。
   */
  const [carryBuiltin, setCarryBuiltin] = useState(true)

  /** 当前书籍的作品设定（无书 / 未激活 / 读取失败 → context 为空串）。 */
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
  } = useAiSessions({ bookId, chapterId, active })

  const handleNewSession = useCallback((): void => {
    selectSession(null)
  }, [selectSession])

  /** 新建会话被 AI 自动命名后刷新列表（不改当前选中，避免抢回用户已切换的会话）。 */
  const handleSessionTitled = useCallback((): void => {
    void refreshSessions()
  }, [refreshSessions])

  const { messages, generating, compressing, hydrating, summary, notice, send, abort } =
    useAiConversation({
      bookId,
      chapterId,
      active,
      model,
      sessionId: activeSessionId,
      onSessionCreated: notifySessionCreated,
      onSessionTitled: handleSessionTitled
    })

  /**
   * 本章校对：状态机挂在这里而不是 `ProofreadView`，切回对话 / 切页签时视图卸载，
   * 但已完成结果仍保留；切章 / 切书由 hook 自行清空。
   */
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
  const { selectionChars, totalChars, selectionText, selectionRange, editorFocused } =
    useEditorMetrics(editor, active)

  /**
   * 上下文占用估算：未压缩历史 + 已存摘要 + 输入框草稿 + 携带正文。
   * 窗口值按「服务商 + 模型」缓存；模型 / 服务商不变不重复 IPC，列表刷新后自动失效重取。
   */
  const usage = useContextUsage({
    model,
    provider: modelsState.provider ?? undefined,
    messages,
    covered: summary?.covered ?? 0,
    summaryText: summary?.content ?? '',
    draft: input,
    carryContext: carryFull ? readFullText(editor) : carrySelection ? selectionText : '',
    active
  })

  /**
   * 编辑器失焦但仍有非空选区时，在正文里标出该选区（面板聚焦时 ProseMirror
   * 不渲染原生选区，用户看不到「会带进 AI 的是哪段」）。
   *
   * 聚焦期**不在此处清理**：聚焦由点击正文触发，同步 dispatch 清理事务会与
   * ProseMirror 本次鼠标选区处理同帧执行并把它覆盖掉，这一次点击就落不下光标
   * （要点第二下）。聚焦期由 CSS 隐藏饰带
   * （`.ProseMirror-focused .ai-selection-mirror`）；选区一变，插件随该事务清空
   * 快照（见 linkSelectionMirror.ts 的 apply）。
   */
  useEffect(() => {
    if (!editor || editor.isDestroyed) return undefined
    // 页签不可见 / 未勾选「携带选中文本」：选区不会带进 AI，不留高亮。
    if (!active || !carrySelection) {
      clearSelectionMirror(editor)
      return undefined
    }
    if (editorFocused || selectionRange === null) return undefined
    showSelectionMirror(editor, selectionRange, AI_SELECTION_MIRROR_CLASS)
  }, [active, carrySelection, editor, editorFocused, selectionRange])

  /* ---------- 互斥勾选（谁被勾上，谁把另一个关掉） ---------- */

  const handleCarryFullChange = (checked: boolean): void => {
    setCarryFull(checked)
    if (checked) setCarrySelection(false)
  }

  const handleCarrySelectionChange = (checked: boolean): void => {
    setCarrySelection(checked)
    if (checked) setCarryFull(false)
  }

  /* ---------- 发送 ---------- */

  const handleSend = (): void => {
    // 生成中 / 整理上下文 / 会话或历史载入中由发送按钮切换成「停止」或禁用，此处再兜一层。
    if (generating || compressing || hydrating || sessionsLoading || chapterId === null) return

    const text = input.trim()
    const hasContext = carryFull ? totalChars > 0 : carrySelection ? selectionChars > 0 : false
    if (text === '' && !hasContext) return

    // 选区快照在点击发送的瞬间读（回插 range 依据），与本轮请求上下文同源。
    const snapshot = captureSelection()
    const context = carryFull ? readFullText(editor) : carrySelection ? (snapshot?.text ?? '') : ''
    if (text === '' && context.trim() === '') return

    // 气泡正文兜底：输入为空时用「完整选中文本 / 卷名 · 章名」顶替 content。
    // 选中文本不在此截断——气泡内按 3 行折叠，展开即看全文；全文场景本就是短串。
    const fullLabel = chapterPath ?? t('panel.carry.fullLabel')
    const display =
      text !== '' ? undefined : carryFull ? fullLabel : context.trim() !== '' ? context : undefined
    // 输入与携带内容同时存在：另挂预览（分隔线 + 3 行折叠），不落库。
    const attach =
      text !== '' && context.trim() !== ''
        ? carryFull
          ? { kind: 'full' as const, text: fullLabel }
          : { kind: 'selection' as const, text: context }
        : undefined
    const draft = input
    setInput('')
    void send({
      action,
      input: text,
      context,
      // 选区快照随本轮回复保存（仅内存）：回插用「发起时」的 range，而不是最后一次发送的。
      // `carryFull` 一并快照：勾选携带全文时回插落到全文末尾（此时选区通常只是折叠光标）。
      ...(snapshot !== null ? { selection: { ...snapshot, carryFull } } : {}),
      ...(display !== undefined ? { display } : {}),
      ...(attach !== undefined ? { attach } : {}),
      // 作品设定只进 system（见 `composeMessages`）；开关关闭 / 无文本时不传。
      ...(carryBuiltin ? { bookContext: profile.context } : {})
    }).then((accepted) => {
      // 超预算被拒：消息未发出，把输入恢复回输入框，方便换模型 / 减少携带内容后重发。
      if (!accepted) setInput(draft)
    })
  }

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key !== 'Enter' || event.shiftKey) return
    if (event.nativeEvent.isComposing) return
    event.preventDefault()
    handleSend()
  }

  /* ---------- 对话区自动贴底 ---------- */

  const listRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const list = listRef.current
    if (list === null) return
    list.scrollTop = list.scrollHeight
  }, [messages])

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

  const canSend =
    !compressing &&
    !hydrating &&
    !sessionsLoading &&
    (input.trim() !== '' ||
      (carryFull ? totalChars > 0 : carrySelection ? selectionChars > 0 : false))

  const carryHint = carryFull
    ? t('panel.carry.fullCount', { chars: totalChars })
    : carrySelection
      ? selectionChars > 0
        ? t('panel.carry.selectionCount', { chars: selectionChars })
        : t('panel.carry.selectionEmpty')
      : t('panel.carry.none')

  const actionOptions = [
    ...AI_QUICK_ACTIONS.map((item) => ({ value: item, label: t(ACTION_LABEL_KEYS[item]) })),
    { value: 'chat', label: t(ACTION_LABEL_KEYS.chat) }
  ]

  const emptyText =
    sessionsLoadError && sessionList.length === 0
      ? tCommon('loadFailedTitle')
      : hydrating || (sessionsLoading && sessionList.length === 0)
        ? t('panel.sessions.loading')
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

      {/* 主体：对话记录（占满剩余高度，自身滚动） */}
      <div ref={listRef} className="rp-card rp-card--list ai-chat">
        {messages.length === 0 ? (
          <div className="rp-list-empty">{emptyText}</div>
        ) : (
          messages.map((message, index) =>
            message.divider !== undefined ? (
              <div key={message.id} className="ai-chat__divider" role="separator">
                {t(
                  message.divider.kind === 'truncated' ? 'message.truncated' : 'message.compacted',
                  { rounds: message.divider.rounds }
                )}
              </div>
            ) : (
              <ChatMessage
                key={message.id}
                message={message}
                chapterId={chapterId}
                fallbackAction={fallbackActionFor(messages, index)}
                otherChapterPlace={
                  message.chapterId != null && message.chapterId !== chapterId
                    ? (chapterPlaces.get(message.chapterId) ?? null)
                    : undefined
                }
                onOpenChapter={onOpenChapter}
                onApplyReplace={handleApplyReplace}
                onApplyInsert={handleApplyInsert}
              />
            )
          )
        )}
      </div>

      {/* 统一输入区：作品设定开关 + 第一行输入，第二行模型 / 功能 / 上下文 / 发送 */}
      <div className="ai-panel__composer">
        <BuiltinPrompt
          enabled={carryBuiltin}
          onToggle={setCarryBuiltin}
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
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleComposerKeyDown}
        />
        <AiControls
          model={model}
          modelOptions={modelOptions}
          onModelChange={handleModelChange}
          action={action}
          actionOptions={actionOptions}
          onActionChange={setAction}
          carryFull={carryFull}
          carrySelection={carrySelection}
          onToggleCarryFull={() => handleCarryFullChange(!carryFull)}
          onToggleCarrySelection={() => handleCarrySelectionChange(!carrySelection)}
          generating={generating}
          canSend={canSend}
          onSend={handleSend}
          onAbort={abort}
        />
        <AiComposerStatus
          error={modelsState.error}
          errorLoading={modelsState.loading}
          onRefresh={modelsState.refresh}
          modelHint={modelHint}
          hint={carryHint}
          usage={usage}
          compressing={compressing}
          notice={notice}
        />
      </div>

      {toastNode}
    </div>
  )
}

export default AiPanel
