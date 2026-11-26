import { memo, useCallback, useMemo } from 'react'
import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import type { WriterModule } from '../../shell/activityBar'
import type { RichTextBodyValue } from '../../components/editor/useRichTextBodyEditor'
import ChaptersView from './chapters/ChaptersView'
import ChaptersTrashView from './chapters/ChaptersTrashView'
import { useChapterLabels } from './chapters/useChapterLabels'
import {
  volumeNameLabel,
  type ChapterRow,
  type ChapterStatus,
  type CreateVolumeInput,
  type RenameChapterPatch,
  type VolumeRow
} from './chapters/chapterTree'
import OutlineEditor from './outline/OutlineEditor'
import {
  outlineItemLabel,
  type OutlineEditorTarget,
  type OutlineItemRow,
  type OutlineSelection
} from './outline/outlineTree'
import type { OutlineVolumeContentRef } from './outline/useOutlineVolumes'
import PlotTimeline from './plot/PlotTimeline'
import TimelineView from './timeline/TimelineView'
import type { TimelineSelection } from './usePlotTimelineBundle'
import type {
  CreatePlotLineOptions,
  CreatePlotSceneInput,
  PlotLineRow,
  PlotSceneRow,
  UpdatePlotScenePatch
} from './plot/plotTree'
import DossierView from './dossier/DossierView'
import type { DossierBundle } from './dossier/dossierTree'
import ForeshadowView from './foreshadow/ForeshadowView'
import type { ForeshadowBundle } from './foreshadow/foreshadowTree'
import { formatChapterPlace } from '../../../../shared/place'
import InspirationView from './inspiration/InspirationView'
import type { InspirationBundle } from './inspiration/inspirationTree'
import type { ForeshadowLabelResolver } from '../../components/editor/useForeshadowMarks'

/** 剧情回调缺省兜底：模块级常量，避免每次渲染新建函数击穿 `PlotTimeline` 卡片记忆化。 */
const NOOP = (): void => undefined

export interface EditorPaneProps {
  /** 当前激活模块。 */
  module: WriterModule
  /** 关系大图中栏插槽（常驻；`?map=1` 时显示画布）。 */
  mapSlotRef: RefObject<HTMLDivElement | null>
  /** 书籍 id（路由参数），透传给章节视图做实体匹配。 */
  bookId?: string
  /** 当前选中章节行（页面层共享状态）。 */
  chapter: ChapterRow | null
  /** 同书全部未删除章（特殊 → 普通切换时预判组内编号）。 */
  chapters: ChapterRow[]
  /** 章节页可见卷（`normal` + `custom`；供正文右键伏笔弹窗派生「卷 · 章」关联展示）。 */
  volumes?: VolumeRow[]
  /** 状态切换回调（两态）。 */
  onStatusChange: (id: number, status: ChapterStatus) => void
  /** 编辑头章节名落库回调（字段直映射）。 */
  onRenameChapter: (id: number, patch: RenameChapterPatch) => void
  /** 搜索命中跳转到其它章：切换页面选中章。 */
  onSelectChapter: (id: number) => void
  /** 正文替换后回调（刷新章节树等）。 */
  onContentChanged: (chapterIds: number[]) => void
  /** 新建卷（创建弹窗提交；页面层调共享卷源 `createVolume`）。 */
  onCreateVolume: (input: CreateVolumeInput) => void
  /** 切换回收站视图。 */
  onToggleTrash: () => void
  /** 回收站视图是否打开。 */
  trashOpen: boolean
  /** 回收站视图内还原 / 彻底删除后回调（页面刷新章节树）。 */
  onTrashChanged: () => void
  /** 大纲回收站视图内还原 / 彻底删除后回调（页面刷新大纲树）。 */
  onOutlineTrashChanged: () => void
  /** 大纲卷回收站还原卷后回调（页面重取大纲卷与卷纲载体）。 */
  onOutlineVolumesRefresh: () => void
  /** 新建非卷单条目（创建弹窗提交；`name` 可空 = 空名条目；页面层调共享章源）。 */
  onCreateOutlineNonVolumeChapter: (name: string) => void
  /** 新建非卷分组（创建弹窗提交；`name` 可空 = 默认名分组；页面层调共享章源）。 */
  onCreateOutlineGroup: (name: string) => void
  /** 大纲条目重命名（编辑头题名提交：条目；走条目通道）。 */
  onRenameOutlineChapter: (id: number, title: string) => void
  /** 大纲卷 / 分组重命名（编辑头题名提交：卷 / 分组；走共享卷通道，写 `title` 名段）。 */
  onRenameOutlineVolume: (id: number, title: string) => void
  /** 当前大纲编辑选中态（页面层共享，与左栏大纲树一致）。 */
  outlineSelection?: OutlineSelection | null
  /** 大纲页可见卷（`kind IN ('normal','group')`；供卷 / 分组目标解析）。 */
  outlineVolumes?: VolumeRow[]
  /** 各承载卷纲的卷（正文卷 / 分组）的卷纲载体行（`volumeId → 卷纲行 id`），供卷 / 分组目标解析 `contentId`。 */
  outlineVolumeRows?: OutlineVolumeContentRef[]
  /** 大纲未删除条目（按 id 查选中条目）。 */
  outlineItems?: OutlineItemRow[]
  /** 当前选中剧情线（页面层共享，与左栏剧情线列表一致）。 */
  plotLine?: PlotLineRow | null
  /** 当前选中线下的场景（绝对年升序、未定年沉底，同年按 `sortOrder, id` 升序）。 */
  plotScenes?: PlotSceneRow[]
  /** 当前选中剧情场景 id（页面层共享，与右栏编辑器一致）。 */
  activePlotSceneId?: number | null
  /** 剧情场景选中回调。 */
  onSelectPlotScene?: (id: number) => void
  /** 新建剧情场景节点（节点弹窗提交时间 + 标题后追加到当前线末尾）。 */
  onAddPlotScene?: (input?: CreatePlotSceneInput) => void
  /** 更新剧情场景补丁（中栏时间 / 标题改动即时落库）。 */
  onUpdatePlotScene?: (id: number, patch: UpdatePlotScenePatch) => void
  /** 软删除剧情场景节点（中栏卡内删除按钮经二次确认后调用）。 */
  onDeletePlotScene?: (id: number) => void
  /** 新建剧情线（三字段弹窗提交；剧情视图标题栏入口落库用）。 */
  onCreatePlotLine?: (name?: string, options?: CreatePlotLineOptions) => Promise<PlotLineRow | null>
  /** 是否选中时间线元年卡（页面层持有，与右栏起点编辑共享）。 */
  timelineOriginSelected?: boolean
  /** 时间线元年卡选中回调（页面层包装：选中 + 隐藏时自动展开右栏）。 */
  onSelectTimelineOrigin?: () => void
  /** 时间线场景选中回调（页面层包装：选中 + 隐藏时自动展开右栏）。 */
  onSelectTimelineScene?: (id: number) => void
  /** 时间线选中项（`'origin'` / 场景 id / null；页面层持有，中栏据此点亮选中场景卡）。 */
  timelineSelection?: TimelineSelection
  /** 当前选中时间线的 origin（中栏显示）。 */
  timelineOrigin?: string
  /** 当前选中时间线的起点描述富文本（Tiptap JSON 串；中栏元年卡逐段渲染，为空回退「故事开始了」）。 */
  timelineDescriptionJson?: string
  /** 当前选中时间线的起点卡片标题（中栏元年卡卡头；空串回退「起点」）。 */
  timelineOriginName?: string
  /** 当前激活时间线名称（新建剧情线弹窗只读展示用）。 */
  activeTimelineName?: string
  /** 当前激活时间线 id（新建剧情线继承用）。 */
  activeTimelineId?: string | null
  /** 全书未删除剧情线（页面层 `plot.allLines`；独立时间线视图按当前时间线过滤）。 */
  timelinePlotLines?: PlotLineRow[]
  /** 全书未删除场景（页面层 `plot.scenes`；独立时间线视图按当前时间线的剧情线过滤）。 */
  timelinePlotScenes?: PlotSceneRow[]
  /** 剧情树是否仍在首次加载（独立时间线视图加载态）。 */
  timelinePlotLoading?: boolean
  /** 剧情树最近一次加载失败信息（`null` = 正常；独立时间线视图错误态）。 */
  timelinePlotError?: string | null
  /** 重新拉取剧情树（独立时间线视图错误态重试）。 */
  onReloadTimelinePlot?: () => void
  /** 新建时间线入口（标题栏按钮）；缺省则不渲染。 */
  onCreateTimeline?: (name: string, description?: RichTextBodyValue) => void | Promise<unknown>
  /** 设定档案五域装配包（仅活动模块为五域之一时非空；中栏卡片视图消费）。 */
  dossier?: DossierBundle | null
  /** 伏笔装配包（仅活动模块为伏笔时非空；中栏列表视图消费）。 */
  foreshadow?: ForeshadowBundle | null
  /** 灵感装配包（仅活动模块为灵感时非空；中栏列表视图消费）。 */
  inspiration?: InspirationBundle | null
  /** 章节正文立即落盘入口（视图写入；页面层「关闭前统一 flush」聚合用）。 */
  chapterFlushRef?: RefObject<(() => Promise<void>) | null>
  /** 大纲正文立即落盘入口（视图写入；页面层「关闭前统一 flush」聚合用）。 */
  outlineFlushRef?: RefObject<(() => Promise<void>) | null>
}

/**
 * 写作页中栏：按模块渲染对应 `.ep-view`（常驻，`is-active` 控制显示）。
 *
 * 章节视图已拆分至 `chapters/ChaptersView.tsx`（Tiptap 正文 + 持久化 + 实体高亮）；
 * 大纲视图为 `outline/OutlineEditor.tsx`（选中大纲章 → 编辑其关联文档正文）；
 * 剧情 / 时间线各有独立视图；设定档案五域（世界观 / 角色 / 势力 / 境界体系 / 物品功法）
 * 复用 `dossier/DossierView.tsx`（卡片网格，按 module 参数化）；伏笔 / 灵感为独立列表视图。
 */
function EditorPaneComponent({
  module,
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
  outlineSelection,
  outlineVolumes,
  outlineVolumeRows,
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
  outlineFlushRef
}: EditorPaneProps) {
  // 大纲条目的空名兜底（与 `OutlineEditor` 编辑头同口径）。
  const { t: tOutline } = useTranslation('outline')
  const { t: tForeshadow } = useTranslation('foreshadow')
  const labels = useChapterLabels()

  /**
   * 伏笔正文标记的**位置名解析**（埋设 / 回收悬停文案里「在哪一章 / 哪个条目」）：
   * 章节 → `formatChapterPlace`（「卷X 卷名 · 第X章 章名」，与伏笔列表卡 / 右栏同口径；
   * 所属卷缺失时退化为「第X章 章名」）；大纲条目 → `anchor.outline` + 条目名。
   * 目标行已不存在（已删）→ 空串，标记层按「未知位置」兜底。
   * 只有本层同时持有 chapters / volumes / outlineItems，故解析集中在此、经 props 下传，
   * 标记层（`useForeshadowMarks`）不依赖任何具体数据源。
   */
  const resolveForeshadowTargetLabel = useCallback<ForeshadowLabelResolver>(
    (target) => {
      if (target.kind === 'chapter') {
        const row = chapters.find((item) => item.id === target.id)
        if (!row) return ''
        const volume = volumes.find((item) => item.id === row.volumeId) ?? null
        return formatChapterPlace(volume, row, labels)
      }
      const item = outlineItems?.find((row) => row.id === target.id)
      if (!item) return ''
      return tForeshadow('anchor.outline', {
        name: outlineItemLabel(item, tOutline('unnamedChapter'))
      })
    },
    [chapters, volumes, outlineItems, labels, tForeshadow, tOutline]
  )
  // 编辑目标解析：由 `OutlineSelection` 查行派生（未选中 / 目标已删除 / 卷缺失 → null）。
  const outlineTarget = useMemo<OutlineEditorTarget | null>(() => {
    if (!outlineSelection || !outlineVolumes) return null
    if (outlineSelection.kind === 'volume') {
      const volume = outlineVolumes.find((row) => row.id === outlineSelection.id)
      if (!volume || volume.kind !== 'normal' || volume.deletedAt !== null) return null
      // 正文档的正文载体 = 其卷纲行（`scope='volume'`）；分组容器同走卷纲行（见下 group 分支）。
      const ref = outlineVolumeRows?.find((row) => row.volumeId === volume.id)
      return {
        kind: 'volume',
        id: volume.id,
        contentId: ref?.id ?? null,
        title: volumeNameLabel(volume),
        prefix: labels.volumePrefixLabel(volume),
        // 「最后编辑」时间源 = 卷纲载体行（正文保存随之刷新）；无卷纲行 → null。
        updatedAt: ref?.updatedAt ?? null
      }
    }
    if (outlineSelection.kind === 'group') {
      const group = outlineVolumes.find((row) => row.id === outlineSelection.id)
      if (!group || group.kind !== 'group' || group.deletedAt !== null) return null
      // 分组容器同样承载卷纲正文：正文载体 = 其卷纲行（`scope='volume'`，与正文卷同逻辑）；
      // 分组无「卷X」编号前缀（`kind !== 'normal'` → prefix 恒空）。
      const ref = outlineVolumeRows?.find((row) => row.volumeId === group.id)
      return {
        kind: 'group',
        id: group.id,
        contentId: ref?.id ?? null,
        title: group.title,
        prefix: '',
        updatedAt: ref?.updatedAt ?? null
      }
    }
    // 条目：编辑头只显示条目标题（不显示所属卷编号前缀）；大纲条目为纯自定义名。
    const item = outlineItems?.find((row) => row.id === outlineSelection.id)
    if (!item) return null
    return {
      kind: 'entry',
      id: item.id,
      contentId: item.id,
      title: item.title,
      prefix: '',
      // 条目「最后编辑」时间源 = 条目行自身 `updated_at`。
      updatedAt: item.updatedAt
    }
  }, [outlineSelection, outlineVolumes, outlineVolumeRows, outlineItems, labels])

  /* ---------- 伏笔创建弹窗「关联」展示串 ----------
     章节：卷在前、章在后（章名含「第X章 · 名」编号口径）；
     大纲：卷纲 / 分组行只有自身名；条目行 = 所属卷 / 分组名 + 条目名；
     无上下文（目标缺失）→ 空串（弹窗展示「未关联」）。 */
  const foreshadowChapterContext = useMemo(() => {
    if (!chapter) return ''
    const volume = volumes.find((row) => row.id === chapter.volumeId)
    return volume
      ? `${labels.volumeLabel(volume)} · ${labels.chapterLabel(chapter)}`
      : labels.chapterLabel(chapter)
  }, [chapter, volumes, labels])

  const foreshadowOutlineContext = useMemo(() => {
    if (!outlineSelection || !outlineVolumes) return ''
    if (outlineSelection.kind === 'volume') {
      const volume = outlineVolumes.find(
        (row) => row.id === outlineSelection.id && row.kind === 'normal'
      )
      return volume ? labels.volumeLabel(volume) : ''
    }
    if (outlineSelection.kind === 'group') {
      const group = outlineVolumes.find(
        (row) => row.id === outlineSelection.id && row.kind === 'group'
      )
      return group ? group.title || tOutline('unnamedGroup') : ''
    }
    const item = outlineItems?.find((row) => row.id === outlineSelection.id)
    if (!item) return ''
    const itemName = outlineItemLabel(item, tOutline('unnamedChapter'))
    const parent =
      item.volumeId === null
        ? null
        : (outlineVolumes.find((row) => row.id === item.volumeId) ?? null)
    if (parent === null) return itemName
    const parentName = parent.kind === 'group' ? parent.title : labels.volumeLabel(parent)
    return parentName !== '' ? `${parentName} · ${itemName}` : itemName
  }, [outlineSelection, outlineVolumes, outlineItems, labels, tOutline])

  return (
    <main className="editor-pane" data-module={module}>
      {/* 章节视图常驻（有 props 与编辑器生命周期）；回收站打开时仅以 is-active 隐藏，
          保持标题栏按钮组注册不中断（关闭回收站后可立即切回编辑器）。 */}
      <div
        className={`ep-view${module === 'chapters' && !trashOpen ? ' is-active' : ''}`}
        data-view="chapters"
      >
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
          flushRef={chapterFlushRef}
        />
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
          经 `contentId` 绑定；分组容器同走其卷纲行）。常驻挂载以保留编辑器生命周期；未选中时由
          OutlineEditor 渲染空态。 */}
      <div className={`ep-view${module === 'outline' ? ' is-active' : ''}`} data-view="outline">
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
        />
      </div>

      {/* 剧情视图：选中剧情线 → 编排场景时间轴（纵向）；未选中线时由 PlotTimeline 渲染空态。
          常驻挂载保持选择状态；剧情域仅 CRUD，无拖拽。 */}
      <div className={`ep-view${module === 'plot' ? ' is-active' : ''}`} data-view="plot">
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
      </div>

      {/* 独立时间线视图：一条主时间线只读线（起点默认元年，按书键回读）。
          元年卡可点选起点（右栏切到起点编辑卡）；场景卡选中进右栏只读详情。 */}
      <div className={`ep-view${module === 'timeline' ? ' is-active' : ''}`} data-view="timeline">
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

/**
 * 以 `memo` 包裹：中栏本身**不接收宽度 prop**，三栏拖拽只重渲染 `WorkspaceLayout`
 * （宽度经 `.workspace` 的自定义属性下发），本页不参与，本栏 5+ 个常驻视图（章节 /
 * 大纲 / 剧情 / 时间线 / 设定档案 / 伏笔 / 灵感）的 reconcile 被完全跳过。页面因其它原因
 * 重渲染（数据刷新、模块切换）时再由浅比较挡掉——其传入的 props 均已引用稳定：
 * 回调为 `useCallback` / 装配 hook 内的 `useCallback`，装配包为 `useMemo`，
 * 数据数组来自 state 或 `useMemo`。
 */
export const EditorPane = memo(EditorPaneComponent)

export default EditorPane
