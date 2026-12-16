/**
 * 写作页三栏装配：左栏（SidePane）/ 中栏（EditorPane）/ 右栏（RightPane）与分隔条。
 *
 * 自 `Writer.tsx` 拆出以满足单文件 ≤500 行（AGENTS §3）：跨栏 provider / 状态 / 快捷键留在
 * `Writer.tsx`，本文件只做三栏 JSX 装配。传入的域装配对象与回调均沿用 `Writer.tsx` 的
 * 稳定引用，避免击穿 `memo(EditorPane)` 的浅比较。
 */
import type { RefObject } from 'react'
import type { WriterModule } from '../../shell/activityBarModules'
import type { ChapterStatus, CreateVolumeInput } from './chapters/chapterTree'
import type { ChapterWorkspace } from './chapters/useChapterWorkspace'
import type { DossierBundle } from './dossier/dossierTree'
import type { ForeshadowBundle } from './foreshadow/foreshadowTree'
import type { InspirationBundle } from './inspiration/inspirationTree'
import type { OutlineWorkspace } from './outline/useOutlineWorkspace'
import type { PlotWorkspace } from './plot/usePlotWorkspace'
import type { TimelinePageActions } from './timeline/useTimelinePageActions'
import type { TimelineWorkspace } from './timeline/useTimelineWorkspace'
import type { PlotTimelineBundle } from './usePlotTimelineBundle'
import type { RightPaneDemand } from './right/rightPaneDemand'
import type { VolumesStore } from './volumes/useVolumes'
import type { WorldMapSlots } from './worldMap/worldMapSlots'
import EditorPane from './EditorPane'
import RightPane from './RightPane'
import SidePane from './SidePane'
import WorkspaceLayout from './WorkspaceLayout'

export interface WriterColumnsProps {
  /** 当前激活模块（已结算启动首屏模块）。 */
  module: WriterModule
  bookId?: string
  /** 三栏插槽 ref（稳定引用）。 */
  sideRef: RefObject<HTMLElement | null>
  rightRef: RefObject<HTMLElement | null>
  mapSlots: WorldMapSlots
  /** 左栏自动隐藏（无实体左栏模块；关系大图打开时临时展开）。 */
  leftAutoHidden: boolean
  /** 右栏隐藏（用户偏好；窄窗另有 CSS 媒体查询叠加）。 */
  rightPaneHidden: boolean
  /** 关系大图是否打开。 */
  mapOpen: boolean
  /** 右栏大纲主下拉的「当前正在编辑的卷」。 */
  activeOutlineVolumeId: number | null
  /** 模块本会话是否已访问（中栏视图首次激活懒挂载、之后保活依据）。 */
  isModuleVisited: (module: WriterModule) => boolean
  volumesStore: VolumesStore
  chapterWorkspace: ChapterWorkspace
  outlineWorkspace: OutlineWorkspace
  plot: PlotWorkspace
  timeline: TimelineWorkspace
  plotTimeline: PlotTimelineBundle
  timelineActions: TimelinePageActions
  dossier: DossierBundle | null
  foreshadow: ForeshadowBundle | null
  inspiration: InspirationBundle | null
  chapterFlushRef: RefObject<(() => Promise<void>) | null>
  outlineFlushRef: RefObject<(() => Promise<void>) | null>
  timelineFlushRef: RefObject<(() => Promise<void>) | null>
  handleCreateVolume: (input: CreateVolumeInput) => void
  handleRenameVolume: (id: number, title: string) => void
  handleStatusChange: (id: number, status: ChapterStatus) => void
  handleRetryChapters: () => void
  handleRetryOutline: () => void
  handleRetryPlotTimeline: () => void
  handleOpenChapter: (id: number) => void
  /** 右栏实际可见时的页签数据需求回报（透传 RightPane → Writer 需求矩阵）。 */
  onRightPaneDemandChange?: (demand: RightPaneDemand) => void
}

export default function WriterColumns({
  module,
  bookId,
  sideRef,
  rightRef,
  mapSlots,
  leftAutoHidden,
  rightPaneHidden,
  mapOpen,
  activeOutlineVolumeId,
  isModuleVisited,
  volumesStore,
  chapterWorkspace,
  outlineWorkspace,
  plot,
  timeline,
  plotTimeline,
  timelineActions,
  dossier,
  foreshadow,
  inspiration,
  chapterFlushRef,
  outlineFlushRef,
  timelineFlushRef,
  handleCreateVolume,
  handleRenameVolume,
  handleStatusChange,
  handleRetryChapters,
  handleRetryOutline,
  handleRetryPlotTimeline,
  handleOpenChapter,
  onRightPaneDemandChange
}: WriterColumnsProps) {
  const timelineLoading = !timeline.loaded && timeline.loadError === null

  return (
    <WorkspaceLayout
      left={
        <SidePane
          bookId={bookId}
          module={module}
          paneRef={sideRef}
          mapSlotRef={mapSlots.filters}
          autoHidden={leftAutoHidden}
          volumes={volumesStore.volumes}
          chapters={chapterWorkspace.chapters}
          chaptersLoading={chapterWorkspace.chaptersLoading || volumesStore.loading}
          chaptersLoadError={chapterWorkspace.chaptersLoadError ?? volumesStore.loadError}
          onRetryChapters={handleRetryChapters}
          activeChapterId={chapterWorkspace.activeChapterId}
          onSelectChapter={chapterWorkspace.handleSelectChapter}
          onCreateChapter={chapterWorkspace.handleCreateChapter}
          onRenameVolume={handleRenameVolume}
          onDeleteVolume={outlineWorkspace.handleDeleteVolume}
          onDeleteChapter={chapterWorkspace.handleDeleteChapter}
          onSetChapterPin={chapterWorkspace.handleSetChapterPin}
          onReorderChapter={chapterWorkspace.handleReorderChapter}
          onMoveChapter={chapterWorkspace.handleMoveChapter}
          isVolumeFull={chapterWorkspace.isVolumeFull}
          outlineVolumes={outlineWorkspace.outlineVolumes}
          outlineItems={outlineWorkspace.outlineItems}
          outlineLoading={outlineWorkspace.outlineLoading}
          outlineLoadError={outlineWorkspace.outlineLoadError}
          onRetryOutline={handleRetryOutline}
          activeOutlineSelection={outlineWorkspace.activeOutlineSelection}
          onOpenOutlineTarget={outlineWorkspace.handleOpenOutlineTarget}
          onRenameOutlineVolume={outlineWorkspace.handleRenameOutlineVolume}
          onDeleteOutlineVolume={outlineWorkspace.handleDeleteVolume}
          onCreateOutlineChapter={outlineWorkspace.handleCreateOutlineChapter}
          onRenameOutlineItem={outlineWorkspace.handleRenameOutlineItem}
          onDeleteOutlineChapter={outlineWorkspace.handleDeleteOutlineChapter}
          onReorderOutlineChapter={outlineWorkspace.handleReorderOutlineChapter}
          onCreateOutlineEntryInGroup={outlineWorkspace.handleCreateOutlineEntryInGroup}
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
          timelineLoading={timelineLoading}
          timelineLoadError={timeline.loadError}
          onRetryTimeline={timeline.reload}
          activeTimelineId={timeline.activeId}
          onSelectTimeline={timelineActions.handleSelectTimeline}
          onRenameTimeline={timelineActions.handleRenameTimeline}
          onDeleteTimeline={timelineActions.handleDeleteTimeline}
        />
      }
      center={
        <EditorPane
          module={module}
          isModuleVisited={isModuleVisited}
          mapSlotRef={mapSlots.canvas}
          bookId={bookId}
          chapter={chapterWorkspace.activeChapter}
          chapters={chapterWorkspace.chapters}
          volumes={volumesStore.volumes}
          onStatusChange={handleStatusChange}
          onRenameChapter={chapterWorkspace.handleRenameChapter}
          onSelectChapter={chapterWorkspace.handleSelectChapter}
          onContentChanged={chapterWorkspace.handleContentChanged}
          onCreateVolume={handleCreateVolume}
          onToggleTrash={chapterWorkspace.handleToggleTrash}
          trashOpen={chapterWorkspace.trashOpen}
          onTrashChanged={chapterWorkspace.handleTrashChanged}
          outlineSelection={outlineWorkspace.activeOutlineSelection}
          outlineVolumes={outlineWorkspace.outlineVolumes}
          outlineVolumeRows={outlineWorkspace.outlineVolumeRows}
          outlineItems={outlineWorkspace.outlineItems}
          onRenameOutlineChapter={outlineWorkspace.handleRenameOutlineItem}
          onRenameOutlineVolume={outlineWorkspace.handleRenameOutlineVolume}
          onOutlineTrashChanged={outlineWorkspace.handleOutlineTrashChanged}
          onOutlineVolumesRefresh={outlineWorkspace.reloadOutlineVolumes}
          onCreateOutlineNonVolumeChapter={outlineWorkspace.handleCreateOutlineNonVolumeChapter}
          onCreateOutlineGroup={outlineWorkspace.handleCreateOutlineGroup}
          plotLine={plot.activeLine}
          plotScenes={plot.activeScenes}
          activePlotSceneId={plot.activeSceneId}
          onSelectPlotScene={plotTimeline.onSelectPlotScene}
          onAddPlotScene={plot.addScene}
          onUpdatePlotScene={plot.updateScene}
          onDeletePlotScene={plot.deleteScene}
          onCreatePlotLine={plot.createLine}
          timelineOriginSelected={plotTimeline.timelineOriginSelected}
          timelineSelection={plotTimeline.timelineSelection}
          onSelectTimelineOrigin={plotTimeline.onSelectTimelineOrigin}
          onSelectTimelineScene={plotTimeline.onSelectTimelineScene}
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
          onCreateTimeline={timelineActions.handleCreateTimeline}
          dossier={dossier}
          foreshadow={foreshadow}
          inspiration={inspiration}
          chapterFlushRef={chapterFlushRef}
          outlineFlushRef={outlineFlushRef}
        />
      }
      right={
        <RightPane
          module={module}
          paneRef={rightRef}
          mapSlotRef={mapSlots.details}
          hidden={rightPaneHidden}
          bookId={bookId}
          chapterId={chapterWorkspace.activeChapterId}
          onOpenChapter={handleOpenChapter}
          chapters={chapterWorkspace.chapters}
          volumes={volumesStore.volumes}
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
          outlineVolumes={outlineWorkspace.outlineVolumes}
          outlineItems={outlineWorkspace.outlineItems}
          activeVolumeId={activeOutlineVolumeId}
          plotAllLines={plot.allLines}
          plotScenes={plot.scenes}
          activePlotLineId={plot.activeLineId}
          timelines={timeline.list}
          timelineScene={plotTimeline.timelineScene}
          timelineOriginSelected={plotTimeline.timelineOriginSelected}
          activeTimelineId={timeline.activeId}
          onUpdateTimelineOrigin={timeline.updateOrigin}
          timelineFlushRef={timelineFlushRef}
          dossier={dossier}
          foreshadow={foreshadow}
          inspiration={inspiration}
          isModuleVisited={isModuleVisited}
          onDemandChange={onRightPaneDemandChange}
          outlineLoading={outlineWorkspace.outlineLoading}
          outlineLoadError={outlineWorkspace.outlineLoadError}
          onRetryOutline={handleRetryOutline}
          plotLoading={plot.loading || timelineLoading}
          plotLoadError={plot.error ?? timeline.loadError}
          onRetryPlotTimeline={handleRetryPlotTimeline}
        />
      }
      leftHidden={leftAutoHidden}
      rightHidden={rightPaneHidden}
      sideRef={sideRef}
      rightRef={rightRef}
      mapOpen={mapOpen}
    />
  )
}
