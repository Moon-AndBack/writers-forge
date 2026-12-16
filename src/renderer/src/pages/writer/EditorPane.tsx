import { memo } from 'react'
import type { EditorPaneProps } from './editor/editorPaneProps'
import { EditorPaneViews } from './editor/EditorPaneViews'
import { useEditorPaneDerived } from './editor/useEditorPaneDerived'

export type { EditorPaneProps } from './editor/editorPaneProps'

/**
 * 写作页中栏：按模块渲染对应 `.ep-view`（`is-active` 控制显示）。
 *
 * 章节 / 大纲 / 剧情 / 时间线视图按 `isModuleVisited` 首次激活懒挂载，之后保活（只隐藏不卸载）；
 * 章节视图已拆分至 `chapters/ChaptersView.tsx`（Tiptap 正文 + 持久化 + 实体高亮）；
 * 大纲视图为 `outline/OutlineEditor.tsx`（选中大纲章 → 编辑其关联文档正文）；
 * 剧情 / 时间线各有独立视图；设定档案五域（世界观 / 角色 / 势力 / 境界体系 / 物品功法）
 * 复用 `dossier/DossierView.tsx`（卡片网格，按 module 参数化）；伏笔 / 灵感为独立列表视图。
 */
function EditorPaneComponent(props: EditorPaneProps) {
  const derived = useEditorPaneDerived({
    chapter: props.chapter,
    chapters: props.chapters,
    volumes: props.volumes,
    outlineSelection: props.outlineSelection,
    outlineVolumes: props.outlineVolumes,
    outlineVolumeRows: props.outlineVolumeRows,
    outlineItems: props.outlineItems
  })

  return <EditorPaneViews {...props} {...derived} />
}

/**
 * 以 `memo` 包裹：中栏本身**不接收宽度 prop**，三栏拖拽只重渲染 `WorkspaceLayout`
 * （宽度经 `.workspace` 的自定义属性下发），本页不参与，本栏各中栏视图的 reconcile 被完全跳过。
 * 页面因其它原因重渲染（数据刷新、模块切换）时再由浅比较挡掉——其传入的 props 均已引用稳定：
 * 回调为 `useCallback` / 装配 hook 内的 `useCallback`，装配包为 `useMemo`，
 * 数据数组来自 state 或 `useMemo`。
 */
export const EditorPane = memo(EditorPaneComponent)

export default EditorPane
