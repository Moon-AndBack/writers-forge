import { useCallback, useEffect, useMemo, useRef } from 'react'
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
import EditorPane from './writer/EditorPane'
import { ConfirmDialog } from '@renderer/components/ui/ConfirmDialog'
import RightPane from './writer/RightPane'
import SidePane from './writer/SidePane'
import WorkspaceLayout from './writer/WorkspaceLayout'
import { hasSidePane } from './writer/data'
import type { ChapterStatus, CreateVolumeInput } from './writer/chapters/chapterTree'
import { useChapterStatusBar } from './writer/chapters/useChapterStatusBar'
import { useChapterWorkspace } from './writer/chapters/useChapterWorkspace'
import { useVolumes } from './writer/volumes/useVolumes'
import { useOutlineWorkspace } from './writer/outline/useOutlineWorkspace'
import { usePlotWorkspace } from './writer/plot/usePlotWorkspace'
import { usePlotStatusBar } from './writer/plot/usePlotStatusBar'
import { useTimelineWorkspace } from './writer/timeline/useTimelineWorkspace'
import { useTimelinePageActions } from './writer/timeline/useTimelinePageActions'
import { useDossierBundle } from './writer/dossier/useDossierBundle'
import { useForeshadowBundle } from './writer/foreshadow/useForeshadowBundle'
import { useInspirationBundle } from './writer/inspiration/useInspirationBundle'
import { usePlotTimelineBundle } from './writer/usePlotTimelineBundle'
import { useFlushAllModules } from './writer/useFlushAllModules'
import { useWriterModuleSwitch } from './writer/useWriterModuleSwitch'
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
  const { active, setActive } = useActivityBar()

  // 启动首屏模块：消费一次后清空 ref，避免后续重渲染 / 模块切换被改回。
  const initialModuleRef = useRef(initialModule)
  useEffect(() => {
    const target = initialModuleRef.current
    if (!target) return
    initialModuleRef.current = undefined
    setActive(target)
  }, [setActive])

  // 宽度 state 在 `WorkspaceLayout`；本页只持有两栏引用供分隔条实测起始宽。
  const sideRef = useRef<HTMLElement | null>(null)
  const rightRef = useRef<HTMLElement | null>(null)
  // 三栏插槽 ref 稳定，避免页面重渲染击穿 `memo(EditorPane)`。
  const mapSlots = useWorldMapSlots()

  // 共享卷源：章节 / 大纲两域唯一卷读写入口（章节取 normal+custom；大纲另经 useOutlineVolumes）。
  const {
    volumes,
    loading: volumesLoading,
    loadError: volumesLoadError,
    createVolume,
    renameVolume,
    deleteVolume,
    reload: reloadVolumes
  } = useVolumes(bookId ?? '')

  // 大纲域装配（条目树 + 大纲卷源 + 选中派生 + 大纲动作）：集中于 useOutlineWorkspace；
  // 卷写入口沿用页面层共享卷源；回收站操作另刷新共享卷列表（`reloadVolumes`）。
  const {
    outlineItems,
    outlineVolumes,
    outlineVolumeRows,
    outlineLoading,
    outlineLoadError,
    activeOutlineSelection,
    reloadOutline,
    reloadOutlineVolumes,
    handleOpenOutlineTarget,
    handleOutlineTrashChanged,
    handleRenameOutlineVolume,
    handleDeleteVolume,
    handleCreateOutlineChapter,
    handleCreateOutlineNonVolumeChapter,
    handleCreateOutlineGroup,
    handleCreateOutlineEntryInGroup,
    handleRenameOutlineItem,
    handleDeleteOutlineChapter,
    handleReorderOutlineChapter
  } = useOutlineWorkspace(bookId ?? '', renameVolume, deleteVolume, reloadVolumes)

  // 章节域装配（章树 + 选中 / 回收站态 + 章节动作）：集中于 useChapterWorkspace；回收站回调另同步卷池。
  const {
    chapters,
    chaptersLoading,
    chaptersLoadError,
    reloadChapters,
    setStatus,
    trashOpen,
    activeChapterId,
    activeChapter,
    isVolumeFull,
    handleSelectChapter,
    handleCreateChapter,
    handleDeleteChapter,
    handleSetChapterPin,
    handleReorderChapter,
    handleMoveChapter,
    handleToggleTrash,
    handleRenameChapter,
    handleTrashChanged,
    handleContentChanged
  } = useChapterWorkspace(bookId ?? '', handleOutlineTrashChanged)

  // 剧情树接库：剧情线 / 场景节点 + 增删改（仅 CRUD，无拖拽）。
  // 装配态（数据 + 选中 + 回调）集中于 usePlotWorkspace，避免页面层堆积。
  // 时间线域装配（多时间线列表 + 选中 + origin）：集中于 useTimelineWorkspace。
  // 必须先于剧情装配，以便把当前选中时间线 id 透传给剧情装配做过滤。
  const timeline = useTimelineWorkspace(bookId ?? '')
  const plot = usePlotWorkspace(bookId ?? '', timeline.activeId)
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

  /* ---------- 左栏读取失败重试（仅装配依赖：章节树 + 共享卷池 / 大纲树 + 大纲卷源） ---------- */
  const handleRetryChapters = useCallback((): void => {
    void reloadChapters()
    void reloadVolumes()
  }, [reloadChapters, reloadVolumes])
  const handleRetryOutline = useCallback((): void => {
    void reloadOutline()
    void reloadOutlineVolumes()
  }, [reloadOutline, reloadOutlineVolumes])

  /* ---------- 剧情页动作（左栏剧情线 / 中栏时间轴 / 右栏编辑器共享） ----------
     剧情装配见 usePlotWorkspace；剧情 / 时间线两处选中回调（更新选中 + 右栏隐藏时
     自动展开）收进 usePlotTimelineBundle，与 dossier 的 useDossierBundle 同款透传包。 ---------- */
  const {
    timelineSelection,
    timelineOriginSelected,
    timelineScene,
    onSelectPlotScene: handleSelectPlotScene,
    onSelectTimelineOrigin: handleSelectTimelineOrigin,
    onSelectTimelineScene: handleSelectTimelineScene
  } = usePlotTimelineBundle(plot, timeline.activeId, rightPaneHidden, showRightPane)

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

  /* 时间线切换 / 新建 / 删除会重建右栏起点卡：先补存（flushModule('timeline')）再过剧情守卫，
     补存必须先于 setActiveId；动作实现集中在 useTimelinePageActions。 */
  const { handleSelectTimeline, handleCreateTimeline, handleRenameTimeline, handleDeleteTimeline } =
    useTimelinePageActions(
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
        <WorkspaceLayout
          left={
            <SidePane
              bookId={bookId}
              module={active}
              paneRef={sideRef}
              mapSlotRef={mapSlots.filters}
              autoHidden={leftAutoHidden}
              volumes={volumes}
              chapters={chapters}
              chaptersLoading={chaptersLoading || volumesLoading}
              chaptersLoadError={chaptersLoadError ?? volumesLoadError}
              onRetryChapters={handleRetryChapters}
              activeChapterId={activeChapterId}
              onSelectChapter={handleSelectChapter}
              onCreateChapter={handleCreateChapter}
              onRenameVolume={handleRenameVolume}
              onDeleteVolume={handleDeleteVolume}
              onDeleteChapter={handleDeleteChapter}
              onSetChapterPin={handleSetChapterPin}
              onReorderChapter={handleReorderChapter}
              onMoveChapter={handleMoveChapter}
              isVolumeFull={isVolumeFull}
              outlineVolumes={outlineVolumes}
              outlineItems={outlineItems}
              outlineLoading={outlineLoading}
              outlineLoadError={outlineLoadError}
              onRetryOutline={handleRetryOutline}
              activeOutlineSelection={activeOutlineSelection}
              onOpenOutlineTarget={handleOpenOutlineTarget}
              onRenameOutlineVolume={handleRenameOutlineVolume}
              onDeleteOutlineVolume={handleDeleteVolume}
              onCreateOutlineChapter={handleCreateOutlineChapter}
              onRenameOutlineItem={handleRenameOutlineItem}
              onDeleteOutlineChapter={handleDeleteOutlineChapter}
              onReorderOutlineChapter={handleReorderOutlineChapter}
              onCreateOutlineEntryInGroup={handleCreateOutlineEntryInGroup}
              plotLines={plot.lines}
              allPlotLines={plot.allLines}
              plotScenes={plot.scenes}
              plotLoading={plot.loading}
              plotError={plot.error}
              onRetryPlot={plot.reload}
              activePlotLineId={plot.activeLineId}
              onSelectPlotLine={plot.selectLine}
              onUpdatePlotLine={plot.updateLine}
              onDeletePlotLine={plot.deleteLine}
              timelineEntries={timeline.list}
              timelineLoading={!timeline.loaded && timeline.loadError === null}
              timelineLoadError={timeline.loadError}
              onRetryTimeline={timeline.reload}
              activeTimelineId={timeline.activeId}
              onSelectTimeline={handleSelectTimeline}
              onRenameTimeline={handleRenameTimeline}
              onDeleteTimeline={handleDeleteTimeline}
            />
          }
          center={
            <EditorPane
              module={active}
              mapSlotRef={mapSlots.canvas}
              bookId={bookId}
              chapter={activeChapter}
              chapters={chapters}
              volumes={volumes}
              onStatusChange={handleStatusChange}
              onRenameChapter={handleRenameChapter}
              onSelectChapter={handleSelectChapter}
              onContentChanged={handleContentChanged}
              onCreateVolume={handleCreateVolume}
              onToggleTrash={handleToggleTrash}
              trashOpen={trashOpen}
              onTrashChanged={handleTrashChanged}
              outlineSelection={activeOutlineSelection}
              outlineVolumes={outlineVolumes}
              outlineVolumeRows={outlineVolumeRows}
              outlineItems={outlineItems}
              onRenameOutlineChapter={handleRenameOutlineItem}
              onRenameOutlineVolume={handleRenameOutlineVolume}
              onOutlineTrashChanged={handleOutlineTrashChanged}
              onOutlineVolumesRefresh={reloadOutlineVolumes}
              onCreateOutlineNonVolumeChapter={handleCreateOutlineNonVolumeChapter}
              onCreateOutlineGroup={handleCreateOutlineGroup}
              plotLine={plot.activeLine}
              plotScenes={plot.activeScenes}
              activePlotSceneId={plot.activeSceneId}
              onSelectPlotScene={handleSelectPlotScene}
              onAddPlotScene={plot.addScene}
              onUpdatePlotScene={plot.updateScene}
              onDeletePlotScene={plot.deleteScene}
              onCreatePlotLine={plot.createLine}
              timelineOriginSelected={timelineOriginSelected}
              timelineSelection={timelineSelection}
              onSelectTimelineOrigin={handleSelectTimelineOrigin}
              onSelectTimelineScene={handleSelectTimelineScene}
              timelineOrigin={timeline.origin}
              timelineDescriptionJson={timeline.descriptionJson}
              timelineOriginName={timeline.originName}
              activeTimelineName={timeline.activeEntry?.name}
              activeTimelineId={timeline.activeId}
              timelinePlotLines={plot.allLines}
              timelinePlotScenes={plot.scenes}
              timelinePlotLoading={plot.loading}
              timelinePlotError={plot.error}
              onReloadTimelinePlot={plot.reload}
              onCreateTimeline={handleCreateTimeline}
              dossier={dossierBundle}
              foreshadow={foreshadowBundle}
              inspiration={inspirationBundle}
              chapterFlushRef={chapterFlushRef}
              outlineFlushRef={outlineFlushRef}
            />
          }
          right={
            <RightPane
              module={active}
              paneRef={rightRef}
              mapSlotRef={mapSlots.details}
              hidden={rightPaneHidden}
              bookId={bookId}
              chapterId={activeChapterId}
              onOpenChapter={handleOpenChapter}
              chapters={chapters}
              volumes={volumes}
              plotLine={plot.activeLine}
              plotScene={plot.activeScene}
              onUpdatePlotScene={plot.updateScene}
              plotDirty={plot.dirty}
              onPlotDirtyChange={plot.reportDirty}
              plotSaveRef={plot.saveRef}
              plotSwitchPending={plot.switchPending}
              plotConfirming={plot.confirming}
              plotDraftResetKey={plot.draftResetKey}
              onResolvePlotSwitch={plot.resolveSwitch}
              outlineVolumes={outlineVolumes}
              outlineItems={outlineItems}
              activeVolumeId={activeOutlineVolumeId}
              plotAllLines={plot.allLines}
              plotScenes={plot.scenes}
              activePlotLineId={plot.activeLineId}
              timelines={timeline.list}
              timelineScene={timelineScene}
              timelineOriginSelected={timelineOriginSelected}
              activeTimelineId={timeline.activeId}
              onUpdateTimelineOrigin={timeline.updateOrigin}
              timelineFlushRef={timelineFlushRef}
              dossier={dossierBundle}
              foreshadow={foreshadowBundle}
              inspiration={inspirationBundle}
            />
          }
          leftHidden={leftAutoHidden}
          rightHidden={rightPaneHidden}
          sideRef={sideRef}
          rightRef={rightRef}
          mapOpen={worldMap.open}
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
