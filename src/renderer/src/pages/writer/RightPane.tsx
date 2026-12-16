import { useEffect, useMemo, useState } from 'react'
import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import type { WriterModule } from '../../shell/activityBar'
import { useRightPaneVisibility } from '../../shell/rightPaneVisibility'
import { useAiAssistantEnabled } from '@renderer/shell/settings/useAiAssistantEnabled'
import type { ChapterRow, VolumeRow } from './chapters/chapterTree'
import type { DossierBundle } from './dossier/dossierTree'
import type { ForeshadowBundle } from './foreshadow/foreshadowTree'
import type { InspirationBundle } from './inspiration/inspirationTree'
import type { OutlineItemRow } from './outline/outlineTree'
import type { PlotLineRow, PlotSceneRow, UpdatePlotScenePatch } from './plot/plotTree'
import ChapterOutlineTabPane from './right/ChapterOutlineTabPane'
import ModuleDetailPane from './right/ModuleDetailPane'
import {
  demandForRightPaneTab,
  NO_RIGHT_PANE_DEMAND,
  type RightPaneDemand
} from './right/rightPaneDemand'
import {
  CHAPTER_RIGHT_PANE_TABS,
  OUTLINE_RIGHT_PANE_TABS,
  type RightPaneTab
} from './right/rightPaneTabSets'
import type { TimelineEntry } from './timeline/timelineOrigin'
import type { TimelineOriginPatch } from './timeline/useTimelineWorkspace'

/**
 * 写作页右栏外壳：按模块渲染对应 `.rp-view`（内容统一为 `.rp-body`；各模块均不设面板头，
 * 模块标题由中栏承载，首块直接从栏级内衬起排）。
 *
 * 章节 / 大纲页签容器与六个面板拆至 `right/ChapterOutlineTabPane.tsx`；剧情 / 时间线 /
 * 设定档案 / 伏笔 / 灵感详情视图与确认框拆至 `right/ModuleDetailPane.tsx`。本文件只保留
 * 外壳、页签状态与回退、模块分发、props 转发，以及右栏实际可见时的数据需求回报。
 */
export function RightPane({
  module,
  paneRef,
  mapSlotRef,
  hidden = false,
  bookId,
  chapterId = null,
  onOpenChapter,
  chapters,
  volumes,
  outlineVolumes,
  outlineItems,
  activeVolumeId = null,
  plotAllLines,
  plotScenes,
  activePlotLineId = null,
  timelines,
  plotLine = null,
  plotScene = null,
  onUpdatePlotScene,
  plotDirty = false,
  onPlotDirtyChange,
  plotSaveRef,
  plotSwitchPending = false,
  plotConfirming = false,
  plotDraftResetKey = 0,
  onResolvePlotSwitch,
  timelineScene = null,
  timelineOriginSelected = false,
  activeTimelineId = null,
  onUpdateTimelineOrigin,
  timelineFlushRef,
  dossier = null,
  foreshadow = null,
  inspiration = null,
  isModuleVisited,
  onDemandChange,
  outlineLoading = false,
  outlineLoadError = null,
  onRetryOutline,
  plotLoading = false,
  plotLoadError = null,
  onRetryPlotTimeline
}: {
  module: WriterModule
  paneRef: RefObject<HTMLElement | null>
  /** 关系大图右栏插槽（常驻；`?map=1` 时显示详情）。 */
  mapSlotRef: RefObject<HTMLDivElement | null>
  /** 是否隐藏（标题栏面板开关的偏好；隐藏时挂 `.is-hidden`）。 */
  hidden?: boolean
  /** 书籍 id（路由参数）；时间线起点按书键读取。 */
  bookId?: string
  /** 当前选中章节 id（AI 面板按章加载会话；null = 未选中章节）。 */
  chapterId?: number | null
  /** 从 AI 跨章回复的来源提示跳转到来源章（模块切换与选中由页面层处理）。 */
  onOpenChapter: (chapterId: number) => void
  /** 未删除章（伏笔右栏解析章节锚点目标）。 */
  chapters: readonly ChapterRow[]
  /** 章节页可见卷（伏笔右栏补全「卷 · 章」完整位置）。 */
  volumes: readonly VolumeRow[]
  /** 大纲页可见卷（与左栏同源）。 */
  outlineVolumes: VolumeRow[]
  /** 未删除大纲条目（与左栏同源）。 */
  outlineItems: OutlineItemRow[]
  /** 当前正在编辑的卷 id（章节模块 = 选中章所属卷；大纲模块 = 选中的正文卷）。 */
  activeVolumeId?: number | null
  /** 全书未删除剧情线（页面层 `plot.allLines`；章节「剧情」页签与大纲模块右栏在当前时间线内筛选用）。 */
  plotAllLines: PlotLineRow[]
  /** 全书剧情场景（页面层 `plot.scenes`）。 */
  plotScenes: PlotSceneRow[]
  /** 当前选中剧情线 id（剧情面板下拉默认值 / 卡片高亮）。 */
  activePlotLineId?: number | null
  /** 全书时间线（剧情面板时间线下拉选项）。 */
  timelines: TimelineEntry[]
  /** 当前选中剧情线（仅作编辑器上下文提示）。 */
  plotLine?: PlotLineRow | null
  /** 当前选中剧情场景；null = 未选中（渲染空态）。 */
  plotScene?: PlotSceneRow | null
  /** 保存剧情场景补丁（手动保存，仅变更字段；返回写入 promise 供「保存中」态 / 关闭前 flush 判定成败）。 */
  onUpdatePlotScene?: (id: number, patch: UpdatePlotScenePatch) => void | Promise<boolean>
  /** 剧情节点是否有未保存改动（保存按钮禁用态）。 */
  plotDirty?: boolean
  /** 剧情节点脏态上报（编辑器草稿与场景行比对结果）。 */
  onPlotDirtyChange?: (dirty: boolean) => void
  /** 保存入口（编辑器挂载时写入；切换确认「保存」/ 关闭前 flush 据此落库）。 */
  plotSaveRef?: RefObject<(() => void | Promise<boolean>) | null>
  /** 是否有挂起的剧情切换（有改动时暂缓，弹两态确认）。 */
  plotSwitchPending?: boolean
  /** 剧情切换保存结算中（确认弹框据此禁用按钮）。 */
  plotConfirming?: boolean
  /** 草稿重置键：递增即重挂 `PlotEditor`，把草稿回退到场景行值。 */
  plotDraftResetKey?: number
  /**
   * 结算挂起的剧情切换：`save=true` 先保存再切换，`false` 丢弃草稿直接切换。
   * 返回是否已切换：保存失败为 `false`（不切换、脏态保留）。
   */
  onResolvePlotSwitch?: (save: boolean) => void | Promise<boolean>
  /** 时间线选中场景（只读详情）；null = 未选中场景。 */
  timelineScene?: PlotSceneRow | null
  /** 是否选中时间线元年卡（true = 右栏只显示起点编辑卡；false 时按 `timelineScene` 显示详情 / 空态）。 */
  timelineOriginSelected?: boolean
  /** 当前选中时间线 id（右栏 origin 面板跟随切换）。 */
  activeTimelineId?: string | null
  /** 保存当前选中时间线的起点补丁（名字 + 描述合并为一次落库；返回是否写入成功）。 */
  onUpdateTimelineOrigin: (patch: TimelineOriginPatch) => Promise<boolean>
  /** 时间线起点卡关闭前 flush 入口（页面层聚合调用）。 */
  timelineFlushRef?: RefObject<(() => Promise<void>) | null>
  /** 设定档案五域装配包（仅活动模块为五域之一时非空；详情面板消费）。 */
  dossier?: DossierBundle | null
  /** 伏笔装配包（仅活动模块为伏笔时非空；详情面板消费）。 */
  foreshadow?: ForeshadowBundle | null
  /** 灵感装配包（仅活动模块为灵感时非空；详情面板消费）。 */
  inspiration?: InspirationBundle | null
  /** 模块本会话是否已访问（时间线右栏首次访问后懒挂载并保活依据）。 */
  isModuleVisited: (module: WriterModule) => boolean
  /** 右栏数据需求回报（仅实际可见且模块为章节 / 大纲时按当前页签上报）。 */
  onDemandChange?: (demand: RightPaneDemand) => void
  /** 大纲域加载态 / 错误 / 重试（右栏「大纲」页签三态）。 */
  outlineLoading?: boolean
  outlineLoadError?: unknown | null
  onRetryOutline: () => void
  /** 剧情 + 时间线加载态 / 错误 / 重试（右栏「剧情」页签三态）。 */
  plotLoading?: boolean
  plotLoadError?: unknown | null
  onRetryPlotTimeline: () => void
}) {
  // 面板标题 / aria 为固定标签（i18n）；面板内容为演示数据或子组件（不译）。
  const { t } = useTranslation('writer')

  // 页签状态按模块隔离：章节默认「大纲」，大纲默认「剧情」；两模块共用同一套面板实例。
  const [chapterTab, setChapterTab] = useState<RightPaneTab>('outline')
  const [outlineTab, setOutlineTab] = useState<RightPaneTab>('plot')
  // AI 面板内部视图（对话 / 校对）：只影响 AI 页签文案，不新增页签、不改页签值。
  const [aiMode, setAiMode] = useState<'chat' | 'proofread'>('chat')

  const isChapterView = module === 'chapters'
  const isOutlineView = module === 'outline'
  // AI 助手总开关（设置 → AI 助手，键 `aiAssistantEnabled`）：关闭时页签集剔除「AI」，
  // 顺序仍以 `rightPaneTabSets` 为唯一真源。
  const aiEnabled = useAiAssistantEnabled()
  const paneTabs = useMemo(() => {
    const base = isOutlineView ? OUTLINE_RIGHT_PANE_TABS : CHAPTER_RIGHT_PANE_TABS
    return aiEnabled ? base : base.filter((tab) => tab !== 'ai')
  }, [isOutlineView, aiEnabled])
  const storedTab = isOutlineView ? outlineTab : chapterTab
  // 当前页签不在本模块可见集内（如章节停在「大纲 / AI」后切到大纲模块、或关闭 AI 开关）→ 回退本模块首项。
  const activeTab = paneTabs.includes(storedTab) ? storedTab : paneTabs[0]
  const handleTabChange = (next: RightPaneTab): void => {
    if (isOutlineView) setOutlineTab(next)
    else setChapterTab(next)
  }

  // 实际可见性：用户偏好隐藏 OR 窄窗（CSS 媒体查询强制隐藏）均视为不可见，不触发页签数据需求。
  const { effectiveHidden } = useRightPaneVisibility()
  const rightPaneVisible = !hidden && !effectiveHidden

  // 按当前页签上报数据需求：仅右栏实际可见且模块为章节 / 大纲时按 activeTab 计算；
  // 隐藏 / 窄窗 / 其它模块一律上报零需求（已有数据由数据 hooks 保活）。
  useEffect(() => {
    if (!onDemandChange) return
    if ((!isChapterView && !isOutlineView) || !rightPaneVisible) {
      onDemandChange(NO_RIGHT_PANE_DEMAND)
      return
    }
    onDemandChange(demandForRightPaneTab(activeTab, isChapterView))
  }, [onDemandChange, isChapterView, isOutlineView, rightPaneVisible, activeTab])

  return (
    <aside
      ref={paneRef}
      className={`rightpane${hidden ? ' is-hidden' : ''}`}
      style={{ width: 'var(--wf-right-width)' }}
      aria-label={t('rightPaneAria')}
      aria-hidden={hidden || undefined}
    >
      {/* 章节 / 大纲模块：共用同一套页签容器与面板实例（截取于 ChapterOutlineTabPane）。 */}
      <ChapterOutlineTabPane
        module={module}
        rightPaneVisible={rightPaneVisible}
        activeTab={activeTab}
        paneTabs={paneTabs}
        onTabChange={handleTabChange}
        aiMode={aiMode}
        onAiModeChange={setAiMode}
        aiEnabled={aiEnabled}
        bookId={bookId}
        chapterId={chapterId}
        onOpenChapter={onOpenChapter}
        chapters={chapters}
        volumes={volumes}
        outlineVolumes={outlineVolumes}
        outlineItems={outlineItems}
        activeVolumeId={activeVolumeId}
        plotAllLines={plotAllLines}
        plotScenes={plotScenes}
        activePlotLineId={activePlotLineId}
        timelines={timelines}
        activeTimelineId={activeTimelineId}
        outlineLoading={outlineLoading}
        outlineLoadError={outlineLoadError}
        onRetryOutline={onRetryOutline}
        plotLoading={plotLoading}
        plotLoadError={plotLoadError}
        onRetryPlotTimeline={onRetryPlotTimeline}
      />

      {/* 剧情 / 时间线 / 设定档案 / 伏笔 / 灵感模块详情与确认框（拆至 ModuleDetailPane）。 */}
      <ModuleDetailPane
        module={module}
        bookId={bookId}
        isModuleVisited={isModuleVisited}
        chapters={chapters}
        volumes={volumes}
        outlineItems={outlineItems}
        plotLine={plotLine}
        plotScene={plotScene}
        onUpdatePlotScene={onUpdatePlotScene}
        plotDirty={plotDirty}
        onPlotDirtyChange={onPlotDirtyChange}
        plotSaveRef={plotSaveRef}
        plotSwitchPending={plotSwitchPending}
        plotConfirming={plotConfirming}
        plotDraftResetKey={plotDraftResetKey}
        onResolvePlotSwitch={onResolvePlotSwitch}
        timelineScene={timelineScene}
        timelineOriginSelected={timelineOriginSelected}
        activeTimelineId={activeTimelineId}
        onUpdateTimelineOrigin={onUpdateTimelineOrigin}
        timelineFlushRef={timelineFlushRef}
        dossier={dossier}
        foreshadow={foreshadow}
        inspiration={inspiration}
      />

      <div ref={mapSlotRef} className="wf-map-slot wf-map-slot--details rp-body" />
    </aside>
  )
}

export default RightPane
