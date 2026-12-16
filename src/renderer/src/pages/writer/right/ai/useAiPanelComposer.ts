import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { Editor } from '@tiptap/core'
import type { TFunction } from 'i18next'
import type { SelectOption } from '../../../../components/ui'
import {
  clearSelectionMirror,
  showSelectionMirror
} from '../../../../components/editor/linkSelectionMirror'
import type { EditorSelectionSnapshot } from '../../../../components/editor/useEditorSelection'
import { AI_QUICK_ACTIONS } from './functions'
import type { AiComposeAction, AiComposeInput } from './functions'
import { ACTION_LABEL_KEYS, readFullText } from './panelUtils'
import type { EditorMetrics } from './useEditorMetrics'

/**
 * 章节右栏 AI · 统一输入区（从 `AiPanel.tsx` 抽出，控制单文件行数，AGENTS §3）。
 *
 * 只管输入框草稿、功能选择、三个上下文开关、发送与键盘提交，以及失焦期选区镜像；
 * 模型 / 会话 / 对话 / 校对 / 回插 / 上下文占用仍由 `AiPanel` 编排。
 * 「携带全文」与「携带选中文本」互斥，默认勾后者；「携带内置提示词」独立，默认开启。
 */

/** 失焦期选区镜像饰带类名（样式见 `styles/writer-ai-marks.css` 的 `.ai-selection-mirror`）。 */
const AI_SELECTION_MIRROR_CLASS = 'ai-selection-mirror'

/** 本 hook 的入参：编辑器、页签激活态、当前章、发送门控与请求通道。 */
export interface UseAiPanelComposerInput {
  editor: Editor | null
  /** 页签是否可见（不可见时不画选区镜像）。 */
  active: boolean
  /** 当前章（null = 无章，禁止发送）。 */
  chapterId: number | null
  /** 当前章「卷名 · 章名」（携带全文时气泡正文兜底）。 */
  chapterPath?: string
  /** 发送门控：生成 / 整理上下文 / 载入会话 / 载入历史，任一为真即禁用或切换「停止」。 */
  generating: boolean
  compressing: boolean
  hydrating: boolean
  sessionsLoading: boolean
  /** 编辑器派生指标（选区 / 全章字数 / 选区 range / 焦点）。 */
  metrics: EditorMetrics
  /** 发送瞬间的选区快照（回插依据，见 `useApplyToEditor`）。 */
  captureSelection: () => EditorSelectionSnapshot | null
  /** 发送一次请求（false = 超预算被拒，输入回填）。 */
  send: (compose: AiComposeInput) => Promise<boolean>
  /** 作品设定提示词（「携带内置提示词」开启时只进 system）。 */
  bookContext: string
  /** `ai` 命名空间翻译函数。 */
  t: TFunction<'ai'>
}

/** 统一输入区的状态与动作（输入草稿经订阅通道交给 `AiComposer`，按键不触发 `AiPanel` 重渲染）。 */
export interface AiPanelComposerState {
  /** 订阅输入草稿变化（供 `AiComposer` 走 `useSyncExternalStore`）。 */
  subscribeInput: (listener: () => void) => () => void
  /** 读取当前草稿快照（原始值，可直接作为 `useSyncExternalStore` 的 getSnapshot）。 */
  getInputSnapshot: () => string
  setInput: (value: string) => void
  action: AiComposeAction
  setAction: (value: AiComposeAction) => void
  carryFull: boolean
  carrySelection: boolean
  carryBuiltin: boolean
  setCarryBuiltin: (checked: boolean) => void
  handleCarryFullChange: (checked: boolean) => void
  handleCarrySelectionChange: (checked: boolean) => void
  handleSend: () => void
  handleComposerKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void
  /** 非生成 / 整理 / 载入态，且有输入或有携带内容时可用（按当前草稿求值）。 */
  canSendForInput: (input: string) => boolean
  /** 上下文携带提示（已翻译）。 */
  carryHint: string
  actionOptions: SelectOption[]
}

export function useAiPanelComposer(input: UseAiPanelComposerInput): AiPanelComposerState {
  const {
    editor,
    active,
    chapterId,
    chapterPath,
    metrics,
    captureSelection,
    send,
    bookContext,
    t
  } = input
  const { generating, compressing, hydrating, sessionsLoading } = input
  const { selectionChars, totalChars, selectionRange, editorFocused } = metrics

  const [action, setAction] = useState<AiComposeAction>('polish')
  /** 输入框当前草稿（真源）：变更只通知输入区订阅者；发送被拒时据此判断是否已有后续输入。 */
  const inputRef = useRef('')
  /** 输入区订阅者：按键只重渲染订阅的 `AiComposer`，不触发 `AiPanel` 重渲染。 */
  const inputListenersRef = useRef(new Set<() => void>())
  const subscribeInput = useCallback((listener: () => void): (() => void) => {
    inputListenersRef.current.add(listener)
    return () => {
      inputListenersRef.current.delete(listener)
    }
  }, [])
  const getInputSnapshot = useCallback((): string => inputRef.current, [])
  const setInput = useCallback((value: string): void => {
    if (inputRef.current === value) return
    inputRef.current = value
    for (const listener of [...inputListenersRef.current]) listener()
  }, [])
  const [carryFull, setCarryFull] = useState(false)
  const [carrySelection, setCarrySelection] = useState(true)
  const [carryBuiltin, setCarryBuiltin] = useState(true)

  /** 编辑器失焦且选区非空时标出选区（聚焦期由 CSS 隐藏饰带；选区变化由插件清空快照）。 */
  useEffect(() => {
    if (!editor || editor.isDestroyed) return undefined
    if (!active || !carrySelection) {
      clearSelectionMirror(editor)
      return undefined
    }
    if (editorFocused || selectionRange === null) return undefined
    showSelectionMirror(editor, selectionRange, AI_SELECTION_MIRROR_CLASS)
  }, [active, carrySelection, editor, editorFocused, selectionRange])

  const handleCarryFullChange = (checked: boolean): void => {
    setCarryFull(checked)
    if (checked) setCarrySelection(false)
  }

  const handleCarrySelectionChange = (checked: boolean): void => {
    setCarrySelection(checked)
    if (checked) setCarryFull(false)
  }

  const handleSend = (): void => {
    if (generating || compressing || hydrating || sessionsLoading || chapterId === null) return

    const currentInput = inputRef.current
    const text = currentInput.trim()
    const hasContext = carryFull ? totalChars > 0 : carrySelection ? selectionChars > 0 : false
    if (text === '' && !hasContext) return

    const snapshot = captureSelection()
    const context = carryFull ? readFullText(editor) : carrySelection ? (snapshot?.text ?? '') : ''
    if (text === '' && context.trim() === '') return

    // 气泡正文兜底：输入为空时用「完整选中文本 / 卷名 · 章名」顶替 content（不截断，气泡内折叠）。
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
    const draft = currentInput
    setInput('')
    void send({
      action,
      input: text,
      context,
      // 选区快照随本轮回复保存（仅内存）：回插用「发起时」的 range 与携带全文标记。
      ...(snapshot !== null ? { selection: { ...snapshot, carryFull } } : {}),
      ...(display !== undefined ? { display } : {}),
      ...(attach !== undefined ? { attach } : {}),
      ...(carryBuiltin ? { bookContext } : {})
    }).then((accepted) => {
      // 等待期间用户已输入新内容时不覆盖：仅输入框仍为空时恢复被拒的草稿。
      if (!accepted && inputRef.current === '') setInput(draft)
    })
  }

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key !== 'Enter' || event.shiftKey) return
    if (event.nativeEvent.isComposing) return
    event.preventDefault()
    handleSend()
  }

  const canSendForInput = (value: string): boolean =>
    !compressing &&
    !hydrating &&
    !sessionsLoading &&
    (value.trim() !== '' ||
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

  return {
    subscribeInput,
    getInputSnapshot,
    setInput,
    action,
    setAction,
    carryFull,
    carrySelection,
    carryBuiltin,
    setCarryBuiltin,
    handleCarryFullChange,
    handleCarrySelectionChange,
    handleSend,
    handleComposerKeyDown,
    canSendForInput,
    carryHint,
    actionOptions
  }
}
