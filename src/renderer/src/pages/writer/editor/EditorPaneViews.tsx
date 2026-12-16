import ChaptersView from '../chapters/ChaptersView'
import ChaptersTrashView from '../chapters/ChaptersTrashView'
import OutlineEditor from '../outline/OutlineEditor'
import PlotTimeline from '../plot/PlotTimeline'
import TimelineView from '../timeline/TimelineView'
import DossierView from '../dossier/DossierView'
import ForeshadowView from '../foreshadow/ForeshadowView'
import InspirationView from '../inspiration/InspirationView'
import type { EditorPaneProps } from './editorPaneProps'
import type { EditorPaneDerived } from './useEditorPaneDerived'

/** 剧情回调缺省兜底：模块级常量，避免每次渲染新建函数击穿 `PlotTimeline` 卡片记忆化。 */
const NOOP = (): void => undefined

type EditorPaneViewsProps = EditorPaneProps & EditorPaneDerived

export function EditorPaneViews({
  module,
  isModuleVisited,
  mapSlotRef,
  bookId,
  chapter,
  chapters,
  volumes = [],
  onStatusChange,
  onRenameChapter,
  onSelectChapter,
  onContentChanged,
  onCreateVolume,
  onToggleTrash,
  trashOpen,
  onTrashChanged,
  onOutlineTrashChanged,
  onOutlineVolumesRefresh,
  onCreateOutlineNonVolumeChapter,
  onCreateOutlineGroup,
  onRenameOutlineChapter,
  onRenameOutlineVolume,
  outlineItems,
  plotLine = null,
  plotScenes = [],
  activePlotSceneId = null,
  onSelectPlotScene,
  onAddPlotScene,
  onUpdatePlotScene,
  onDeletePlotScene,
  onCreatePlotLine,
  timelineOriginSelected = false,
  onSelectTimelineOrigin,
  onSelectTimelineScene,
  timelineSelection,
  timelineOrigin,
  timelineDescriptionJson,
  timelineOriginName,
  activeTimelineName,
  activeTimelineId,
  timelinePlotLines = [],
  timelinePlotScenes = [],
  timelinePlotLoading = false,
  timelinePlotError = null,
  onReloadTimelinePlot,
  onCreateTimeline,
  dossier = null,
  foreshadow = null,
  inspiration = null,
  chapterFlushRef,
  outlineFlushRef,
  resolveForeshadowTargetLabel,
  outlineTarget,
  foreshadowChapterContext,
  foreshadowOutlineContext
}: EditorPaneViewsProps) {
  return (
    <main className="editor-pane" data-module={module}>
      {/* 章节视图：首次访问章节模块后挂载并保活（保留编辑器生命周期与 flushRef 注册）；
          回收站打开时仅以 is-active 隐藏，保持标题栏按钮组注册不中断（关闭回收站后可立即切回编辑器）。 */}
      <div
        className={`ep-view${module === 'chapters' && !trashOpen ? ' is-active' : ''}`}
        data-view="chapters"
      >
        {isModuleVisited('chapters') ? (
          <ChaptersView
            bookId={bookId}
            chapter={chapter}
            chapters={chapters}
            foreshadowContextLabel={foreshadowChapterContext}
            resolveForeshadowTargetLabel={resolveForeshadowTargetLabel}
            onStatusChange={onStatusChange}
            onRenameChapter={onRenameChapter}
            onSelectChapter={onSelectChapter}
            onContentChanged={onContentChanged}
            onCreateVolume={onCreateVolume}
            onToggleTrash={onToggleTrash}
            trashOpen={trashOpen}
            visible={module === 'chapters' && !trashOpen}
            flushRef={chapterFlushRef}
          />
        ) : null}
      </div>

      {/* 回收站视图（章节模块内切换；替代编辑器区）；仅打开时挂载，避免后台空跑 */}
      <div
        className={`ep-view ep-trash${module === 'chapters' && trashOpen ? ' is-active' : ''}`}
        data-view="trash"
      >
        {module === 'chapters' && trashOpen ? (
          <ChaptersTrashView bookId={bookId ?? ''} onChanged={onTrashChanged} />
        ) : null}
      </div>

      {/* 大纲视图：编辑目标（条目 / 分组 / 卷）→ 编辑其正文载体（条目行 / 卷纲行，
          经 `contentId` 绑定；分组容器同走其卷纲行）。首次访问大纲模块后挂载并保活以保留
          编辑器生命周期；未选中时由 OutlineEditor 渲染空态。 */}
      <div className={`ep-view${module === 'outline' ? ' is-active' : ''}`} data-view="outline">
        {isModuleVisited('outline') ? (
          <OutlineEditor
            target={outlineTarget}
            foreshadowContextLabel={foreshadowOutlineContext}
            resolveForeshadowTargetLabel={resolveForeshadowTargetLabel}
            onCommitTitle={(resolved, title) => {
              if (resolved.kind === 'entry') {
                onRenameOutlineChapter(resolved.id, title)
              } else {
                // 卷 / 分组均走共享卷通道（写 `title` 名段）。
                onRenameOutlineVolume(resolved.id, title)
              }
            }}
            onCreateVolume={(title) => onCreateVolume({ kind: 'normal', title })}
            bookId={bookId}
            onTrashChanged={onOutlineTrashChanged}
            onRefreshVolumes={onOutlineVolumesRefresh}
            onCreateNonVolumeChapter={onCreateOutlineNonVolumeChapter}
            onCreateGroup={onCreateOutlineGroup}
            flushRef={outlineFlushRef}
            visible={module === 'outline'}
          />
        ) : null}
      </div>

      {/* 剧情视图：选中剧情线 → 编排场景时间轴（纵向）；未选中线时由 PlotTimeline 渲染空态。
          首次访问剧情模块后挂载并保活以保持选择状态；剧情域仅 CRUD，无拖拽。 */}
      <div className={`ep-view${module === 'plot' ? ' is-active' : ''}`} data-view="plot">
        {isModuleVisited('plot') ? (
          <PlotTimeline
            line={plotLine}
            scenes={plotScenes}
            activeSceneId={activePlotSceneId}
            onSelectScene={onSelectPlotScene ?? NOOP}
            onAddScene={onAddPlotScene ?? NOOP}
            onUpdateScene={onUpdatePlotScene ?? NOOP}
            onDeleteScene={onDeletePlotScene ?? NOOP}
            bookId={bookId}
            activeTimelineName={activeTimelineName}
            activeTimelineId={activeTimelineId}
            timelineOrigin={timelineOrigin}
            onCreateLine={onCreatePlotLine}
          />
        ) : null}
      </div>

      {/* 独立时间线视图：一条主时间线只读线（起点默认元年，按书键回读）。
          元年卡可点选起点（右栏切到起点编辑卡）；场景卡选中进右栏只读详情。
          首次访问时间线模块后挂载并保活。 */}
      <div className={`ep-view${module === 'timeline' ? ' is-active' : ''}`} data-view="timeline">
        {isModuleVisited('timeline') ? (
          <TimelineView
            bookId={bookId}
            origin={timelineOrigin}
            descriptionJson={timelineDescriptionJson}
            originName={timelineOriginName}
            activeTimelineId={activeTimelineId}
            lines={timelinePlotLines}
            scenes={timelinePlotScenes}
            loading={timelinePlotLoading}
            error={timelinePlotError}
            onReload={onReloadTimelinePlot}
            onCreateTimeline={onCreateTimeline}
            originSelected={timelineOriginSelected}
            onSelectOrigin={onSelectTimelineOrigin}
            onSelectScene={onSelectTimelineScene}
            selectedSceneId={typeof timelineSelection === 'number' ? timelineSelection : null}
          />
        ) : null}
      </div>

      {/* 设定档案五域（世界观 / 角色 / 势力 / 境界体系 / 物品功法）：中栏卡片网格，按 module 参数化复用。
          仅活动模块为五域之一时挂载（`dossier` 由页面层按活动模块组装），避免后台空跑。 */}
      {dossier ? (
        <div className="ep-view is-active" data-view={dossier.module}>
          <DossierView key={dossier.module} bundle={dossier} />
        </div>
      ) : null}

      {/* 伏笔：中栏列表（列表卡，无标题栏动作）；仅活动模块为伏笔时挂载
          （选中 / 草稿真源在页面层装配包，视图无编辑器生命周期需常驻）。 */}
      {foreshadow ? (
        <div className="ep-view is-active" data-view="foreshadow">
          <ForeshadowView
            bundle={foreshadow}
            chapters={chapters}
            volumes={volumes}
            outlineItems={outlineItems ?? []}
          />
        </div>
      ) : null}

      {/* 灵感：中栏列表（标签筛选 + 卡片网格，无标题栏常驻动作）；仅活动模块为灵感时挂载
          （选中 / 草稿真源在页面层装配包，视图无编辑器生命周期需常驻）。 */}
      {inspiration ? (
        <div className="ep-view is-active" data-view="inspiration">
          <InspirationView bundle={inspiration} />
        </div>
      ) : null}

      <div ref={mapSlotRef} className="wf-map-slot wf-map-slot--canvas" />
    </main>
  )
}
