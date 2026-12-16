import { useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../components/ui'
import { RichTextEditorProvider } from '../components/editor/richTextEditorProvider'
import { useActivityBar, useRegisterActivityBar } from '../shell/activityBarContext'
import type { WriterModule } from '../shell/activityBarModules'
import { useRegisterUnsavedSwitchGuard } from '../shell/unsavedSwitchGuard'
import { useRegisterBeforeCloseFlush } from '../shell/beforeCloseFlush'
import { useRightPaneVisibility } from '../shell/rightPaneVisibility'
import { useWorldMapRoute } from '../shell/worldMap'
import WorldMapLayer from './writer/worldMap/WorldMapLayer'
import { useWorldMapSlots } from './writer/worldMap/worldMapSlots'
import { ConfirmDialog } from '@renderer/components/ui/ConfirmDialog'
import WriterColumns from './writer/WriterColumns'
import { hasSidePane } from './writer/data'
import type { ChapterStatus, CreateVolumeInput } from './writer/chapters/chapterTree'
import { useChapterStatusBar } from './writer/chapters/useChapterStatusBar'
import { usePlotStatusBar } from './writer/plot/usePlotStatusBar'
import { useTimelinePageActions } from './writer/timeline/useTimelinePageActions'
import { useDossierBundle } from './writer/dossier/useDossierBundle'
import { useForeshadowBundle } from './writer/foreshadow/useForeshadowBundle'
import { useInspirationBundle } from './writer/inspiration/useInspirationBundle'
import { usePlotTimelineBundle } from './writer/usePlotTimelineBundle'
import { useFlushAllModules } from './writer/useFlushAllModules'
import { useWriterModuleActivation } from './writer/useWriterModuleActivation'
import { useWriterModuleData } from './writer/useWriterModuleData'
import { useWriterModuleSwitch } from './writer/useWriterModuleSwitch'
import { NO_RIGHT_PANE_DEMAND, type RightPaneDemand } from './writer/right/rightPaneDemand'
import { useWriterRichTextSlots } from './writer/useWriterRichTextSlots'
import { useWriterShortcuts } from './writer/useWriterShortcuts'
import '../styles/writer.css'

export interface WriterProps {
  /**
   * 当前写作的书籍 id（来自路由参数 `/write/:bookId`）。
   * 用于透传给编辑器做实体匹配（entities:match 按书隔离）。
   */
  bookId?: string
  /**
   * 启动首屏模块（仅由启动重定向经路由 state 传入）：
   * 挂载后应用一次即丢弃，之后用户切换模块 / 重新进入书籍不受影响。
   */
  initialModule?: WriterModule
}

/**
 * 写作页外壳：三栏布局（左栏章节 / 中栏编辑 / 右栏大纲）+ 两个可拖拽分隔条。
 * 当前模块由 `useActivityBar().active` 决定；三栏宽度由 `WorkspaceLayout` 持有，
 * 拖拽逐帧只重渲染该组件；无实体左栏的模块收起左栏并隐藏左分隔条。
 * 章节树 / 正文接真实数据库；章节页另有标题栏按钮组、回收站视图与卷 / 章 hover 操作。
 * 关系大图（`?map=1`）经三栏常驻插槽原位渲染，不清空编辑器状态。
 */
export default function Writer({ bookId, initialModule }: WriterProps) {
  // 声明本页需要外壳活动栏（挂载注册、卸载注销）
  useRegisterActivityBar(true)
  const { active: shellActive, setActive } = useActivityBar()
  // 启动首屏模块结算（首帧即按目标模块计算）+ 本会话已访问模块集合（中栏懒挂载依据）。
  const { module: active, isModuleVisited } = useWriterModuleActivation(
    shellActive,
    setActive,
    initialModule
  )

  // 宽度 state 在 `WorkspaceLayout`；本页只持有两栏引用供分隔条实测起始宽。
  const sideRef = useRef<HTMLElement | null>(null)
  const rightRef = useRef<HTMLElement | null>(null)
  // 三栏插槽 ref 稳定，避免页面重渲染击穿 `memo(EditorPane)`。
  const mapSlots = useWorldMapSlots()

  // 右栏页签数据需求（由 RightPane 仅在右栏实际可见且模块为章节 / 大纲时按当前页签回报）。
  const [rightPaneDemand, setRightPaneDemand] = useState<RightPaneDemand>(NO_RIGHT_PANE_DEMAND)

  // 数据域需求编排（活动模块 + 可见右栏页签需求 → 各域 enabled；首次启用后保活、换书按书失效）。
  // 卷池 / 大纲 / 章节 / 剧情 / 时间线数据 hooks 与重试回调集中于此，页面层只消费结果。
  const {
    volumesStore,
    chapterWorkspace,
    outlineWorkspace,
    plot,
    timeline,
    handleRetryChapters,
    handleRetryOutline,
    handleRetryPlotTimeline
  } = useWriterModuleData(active, bookId ?? '', rightPaneDemand)
  const { volumes, createVolume, renameVolume } = volumesStore
  const { activeOutlineSelection } = outlineWorkspace
  const { chapters, setStatus, activeChapterId, activeChapter, handleSelectChapter } =
    chapterWorkspace
  // 剧情正文聚焦编辑 → 状态栏右下角排版组（无页宽）；未编辑时不注册，外壳回退全局组。
  usePlotStatusBar(plot.editing)

  // 章节模块状态栏（「第X章 共Y章」）：位置派生 + 模块级注册集中于 useChapterStatusBar。
  useChapterStatusBar({ volumes, chapters, activeChapterId })

  // 右栏大纲主下拉的「当前正在编辑的卷」：
  // - 章节模块 = 选中章所属卷（自定义卷不在大纲下拉选项中，由面板回退默认优先级）；
  // - 大纲模块 = 选中的正文卷；分组 / 条目不算「卷」，保持面板默认优先级。
  const activeOutlineVolumeId = useMemo<number | null>(() => {
    if (active === 'chapters') return activeChapter?.volumeId ?? null
    if (active === 'outline' && activeOutlineSelection?.kind === 'volume') {
      return activeOutlineSelection.id
    }
    return null
  }, [active, activeChapter, activeOutlineSelection])

  const sideHidden = !hasSidePane(active)

  // 右栏显隐：用户偏好由标题栏切换按钮读写（settings 持久化，Provider 在 App 层），
  // 此处消费——隐藏时右栏 `.rightpane.is-hidden` 宽归零、右分隔条同步隐藏
  // （`Splitter hidden` 复用左栏同款禁用逻辑）。窄窗（≤1240px）下 CSS 媒体查询
  // 会额外强制隐藏，与本偏好叠加（见 rightPaneVisibilityProvider 注释）。
  const { hidden: rightPaneHidden, show: showRightPane } = useRightPaneVisibility()

  // 保存失败提示（不切换 / 删除失败 / 脏态保留，可重试）：多处共用同一条 toast。
  const { show: showSaveFailed, node: saveFailedToast } = useToast()
  const { t: tCommon } = useTranslation('common')
  const { t: tModule } = useTranslation('module')
  /* ---------- 章节页动作（左栏 hover / 标题栏按钮组 / 回收站共享） ---------- */

  // 新建卷（弹窗提交）：章节域与大纲域**共用本入口**（写入主进程 `CreateVolumeInput`）。
  const handleCreateVolume = useCallback(
    (input: CreateVolumeInput): void => {
      void createVolume(input)
    },
    [createVolume]
  )

  // 卷重命名：写 `title` 名段（名段由面板层按卷 kind 归一化后传入）。
  const handleRenameVolume = useCallback(
    (id: number, title: string): void => {
      void renameVolume(id, title)
    },
    [renameVolume]
  )

  // 章节状态切换：包一层以稳定引用——内联箭头函数会让 `memo(EditorPane)` 在页面重渲染时失效。
  const handleStatusChange = useCallback(
    (id: number, status: ChapterStatus): void => {
      void setStatus(id, status)
    },
    [setStatus]
  )

  // 设定档案四域透传包（仅活动模块为四域之一时非空；选中 + 右栏隐藏时自动展开已收进 hook）。
  const dossierBundle = useDossierBundle(active, bookId ?? '', rightPaneHidden, showRightPane)

  // 伏笔透传包（仅活动模块为伏笔时非空；选中 + 右栏隐藏时自动展开已收进 hook）。
  const foreshadowBundle = useForeshadowBundle(active, bookId ?? '', rightPaneHidden, showRightPane)

  // 灵感透传包（仅活动模块为灵感时非空；选中 + 右栏隐藏时自动展开已收进 hook）。
  const inspirationBundle = useInspirationBundle(
    active,
    bookId ?? '',
    rightPaneHidden,
    showRightPane
  )

  /* ---------- 关闭前统一 flush（外壳调用） ----------
     章节 / 大纲经中栏 ref，剧情 / 设定档案 / 伏笔 / 灵感经右栏保存入口；任一失败不阻断其它。 */
  const chapterFlushRef = useRef<(() => Promise<void>) | null>(null)
  const outlineFlushRef = useRef<(() => Promise<void>) | null>(null)
  // 时间线起点描述：右栏选中起点（起点卡挂载）时写入补存入口（关窗前统一 flush）。
  const timelineFlushRef = useRef<(() => Promise<void>) | null>(null)
  const { flushAll, flushModule } = useFlushAllModules({
    chapterFlushRef,
    outlineFlushRef,
    plotSaveRef: plot.saveRef,
    saveDossierDraft: dossierBundle?.saveDraft ?? null,
    saveForeshadowDraft: foreshadowBundle?.saveDraft ?? null,
    saveInspirationDraft: inspirationBundle?.saveDraft ?? null,
    timelineFlushRef
  })
  useRegisterBeforeCloseFlush(flushAll)

  /* ---------- 剧情页动作（左栏剧情线 / 中栏时间轴 / 右栏编辑器共享） ----------
     剧情装配见 usePlotWorkspace；剧情 / 时间线两处选中回调（更新选中 + 右栏隐藏时
     自动展开）收进 usePlotTimelineBundle，与 dossier 的 useDossierBundle 同款透传包；
     传入 flushModule 供切离起点编辑卡前补存时间线草稿。 ---------- */
  const plotTimeline = usePlotTimelineBundle(
    plot,
    timeline.activeId,
    rightPaneHidden,
    showRightPane,
    flushModule
  )

  /* 时间线切换 / 新建 / 删除会重建右栏起点卡：先补存（flushModule('timeline')）再过剧情守卫，
     补存必须先于 setActiveId；动作实现集中在 useTimelinePageActions。 */
  const timelineActions = useTimelinePageActions(
    timeline,
    plot.guardSwitch,
    flushModule,
    showSaveFailed,
    tCommon('saveFailed')
  )

  // 富文本编辑器槽位表：编辑器实例由各域右栏自行注册，此处只提供聚焦态真源与上报入口。
  // 剧情取 `usePlotWorkspace`（状态栏 / 切换守卫同源）；设定库的聚焦态 state 收在 hook 内；
  // 灵感 / 伏笔的聚焦态真源在各自 bundle（活动模块不匹配时为 null → 按未编辑处理）。
  const richTextEditorSlots = useWriterRichTextSlots(
    plot.editing,
    plot.reportEditing,
    inspirationBundle ?? undefined,
    foreshadowBundle ?? undefined
  )

  /* ---------- 模块切换未保存守卫（活动栏图标 / 筛选浮层发起） ----------
     外壳经 `useRequestSwitch` 把目标模块交给本页裁决：同模块 / 无脏 → 直接切，有脏草稿 → 两态确认。
     脏态判定、保存 / 放弃分派与章节 / 大纲切走前强制落库收进 `useWriterModuleSwitch`。 */
  const switchGuard = useWriterModuleSwitch({
    active,
    setActive,
    plot,
    dossier: dossierBundle,
    foreshadow: foreshadowBundle,
    inspiration: inspirationBundle,
    flushModule,
    onSaveFailed: () => showSaveFailed(tCommon('saveFailed'))
  })
  const worldMap = useWorldMapRoute(switchGuard.handleSwitch) // 活动栏切模块先关图
  const leftAutoHidden = sideHidden && !worldMap.open
  useRegisterUnsavedSwitchGuard(worldMap.requestModuleSwitch)

  const { handleSwitch: handleModuleSwitch } = switchGuard
  // AI 跨章来源提示跳转：回到章节模块（同模块为 no-op，其它模块走同一守卫）后选中来源章。
  const handleOpenChapter = useCallback(
    (id: number): void => {
      handleModuleSwitch('chapters')
      handleSelectChapter(id)
    },
    [handleModuleSwitch, handleSelectChapter]
  )

  // 写作页全局快捷键（Ctrl+S 保存当前模块 / Ctrl+F 搜索 · 仅章节 · 大纲 / Ctrl+1..9 切模块）。
  // 应用菜单已移除，菜单加速键不可用，快捷键在此注册；Esc 不接管，仍由弹窗 / 搜索浮窗自理。
  useWriterShortcuts({
    active,
    switchModule: switchGuard.handleSwitch,
    saveModule: flushModule,
    disabled: worldMap.open
  })

  return (
    <section className="app-view writer-view is-active" data-view="writer">
      {/* 富文本编辑器共享上下文（通用注册表）：右栏编辑器注册 `editor`，标题栏动作
          （`PlotActivityActions` / `DossierActivityActions`）按槽位读取，供聚焦编辑时
          在标题栏左侧渲染富文本工具栏。 */}
      <RichTextEditorProvider bookId={bookId} slots={richTextEditorSlots}>
        <WriterColumns
          module={active}
          bookId={bookId}
          sideRef={sideRef}
          rightRef={rightRef}
          mapSlots={mapSlots}
          leftAutoHidden={leftAutoHidden}
          rightPaneHidden={rightPaneHidden}
          mapOpen={worldMap.open}
          activeOutlineVolumeId={activeOutlineVolumeId}
          isModuleVisited={isModuleVisited}
          volumesStore={volumesStore}
          chapterWorkspace={chapterWorkspace}
          outlineWorkspace={outlineWorkspace}
          plot={plot}
          timeline={timeline}
          plotTimeline={plotTimeline}
          timelineActions={timelineActions}
          dossier={dossierBundle}
          foreshadow={foreshadowBundle}
          inspiration={inspirationBundle}
          chapterFlushRef={chapterFlushRef}
          outlineFlushRef={outlineFlushRef}
          timelineFlushRef={timelineFlushRef}
          handleCreateVolume={handleCreateVolume}
          handleRenameVolume={handleRenameVolume}
          handleStatusChange={handleStatusChange}
          handleRetryChapters={handleRetryChapters}
          handleRetryOutline={handleRetryOutline}
          handleRetryPlotTimeline={handleRetryPlotTimeline}
          handleOpenChapter={handleOpenChapter}
          onRightPaneDemandChange={setRightPaneDemand}
        />
      </RichTextEditorProvider>

      {/* 关系大图三栏插槽：打开期间三栏原位内容仅隐藏可见性，保留编辑器状态。 */}
      <WorldMapLayer
        open={worldMap.open}
        bookId={bookId}
        onClose={worldMap.closeMap}
        slots={mapSlots}
      />

      {/* 模块切换未保存守卫确认框（两态：保存并切换 / 放弃并切换）；Esc / 遮罩 = 放弃并切换。
          与右栏域内 `switchPending`（切条目）是两个独立场景，不合并、不互相干扰。 */}
      <ConfirmDialog
        open={switchGuard.pendingModule !== null}
        title={tCommon('unsavedModuleSwitch.title')}
        message={tCommon('unsavedModuleSwitch.message', {
          module: tModule(active),
          target: tModule(switchGuard.pendingModule ?? active)
        })}
        confirmText={tCommon('unsavedModuleSwitch.saveAndSwitch')}
        cancelText={tCommon('unsavedModuleSwitch.discardAndSwitch')}
        tone="default"
        confirming={switchGuard.confirming}
        onConfirm={switchGuard.saveAndSwitch}
        onClose={switchGuard.discardAndSwitch}
      />
      {saveFailedToast}
    </section>
  )
}
