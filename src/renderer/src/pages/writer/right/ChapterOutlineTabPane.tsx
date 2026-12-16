/**
 * 章节 / 大纲模块右栏共用页签容器与六个面板（大纲 / 剧情 / 伏笔 / 灵感 / 实体 / AI）。
 *
 * 自 `RightPane.tsx` 拆出（AGENTS §3 单文件 ≤500 行）：只负责页签条 + 六个常驻面板实例
 * （只用 `hidden` 切换显隐，列表滚动位置不丢），以及各面板的 `active` / 三态 / 重试 props 转发。
 */
import { useMemo } from 'react'
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { formatChapterPlace } from '../../../../../shared/place'
import type { WriterModule } from '../../../shell/activityBarModules'
import type { ChapterRow, VolumeRow } from '../chapters/chapterTree'
import { useChapterLabels } from '../chapters/useChapterLabels'
import type { OutlineItemRow } from '../outline/outlineTree'
import type { PlotLineRow, PlotSceneRow } from '../plot/plotTree'
import type { TimelineEntry } from '../timeline/timelineOrigin'
import { AiPanel } from './AiPanel'
import { EntitiesOverviewPanel } from './EntitiesOverviewPanel'
import { ForeshadowOverviewPanel } from './ForeshadowOverviewPanel'
import { InspirationOverviewPanel } from './InspirationOverviewPanel'
import { OutlineRightPanel } from './OutlineRightPanel'
import { PlotFilterPanel } from './PlotFilterPanel'
import { RightPaneTabs } from './RightPaneTabs'
import type { RightPaneTab } from './rightPaneTabSets'

export interface ChapterOutlineTabPaneProps {
  /** 当前激活模块（页面层已结算启动首屏模块）。 */
  module: WriterModule
  /** 右栏实际可见性（用户偏好 AND 非窄窗）：非可见时不触发页签数据需求。 */
  rightPaneVisible: boolean
  activeTab: RightPaneTab
  paneTabs: readonly RightPaneTab[]
  onTabChange: (tab: RightPaneTab) => void
  aiMode: 'chat' | 'proofread'
  onAiModeChange: (mode: 'chat' | 'proofread') => void
  /** AI 助手总开关（关闭时右栏不渲染 AiPanel）。 */
  aiEnabled: boolean
  bookId?: string
  chapterId?: number | null
  onOpenChapter: (chapterId: number) => void
  chapters: readonly ChapterRow[]
  volumes: readonly VolumeRow[]
  outlineVolumes: VolumeRow[]
  outlineItems: OutlineItemRow[]
  activeVolumeId?: number | null
  plotAllLines: PlotLineRow[]
  plotScenes: PlotSceneRow[]
  activePlotLineId?: number | null
  timelines: TimelineEntry[]
  activeTimelineId?: string | null
  /** 大纲域加载态 / 错误 / 重试（右栏「大纲」页签三态）。 */
  outlineLoading: boolean
  outlineLoadError: unknown | null
  onRetryOutline: () => void
  /** 剧情 + 时间线加载态 / 错误 / 重试（右栏「剧情」页签三态）。 */
  plotLoading: boolean
  plotLoadError: unknown | null
  onRetryPlotTimeline: () => void
}

export function ChapterOutlineTabPane({
  module,
  rightPaneVisible,
  activeTab,
  paneTabs,
  onTabChange,
  aiMode,
  onAiModeChange,
  aiEnabled,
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
  activeTimelineId = null,
  outlineLoading,
  outlineLoadError,
  onRetryOutline,
  plotLoading,
  plotLoadError,
  onRetryPlotTimeline
}: ChapterOutlineTabPaneProps): ReactElement {
  const { t: tAi } = useTranslation('ai')

  const isChapterView = module === 'chapters'
  const isOutlineView = module === 'outline'
  const isTabbed = isChapterView || isOutlineView

  // AI 气泡的「卷名 · 章名」：与正文编辑头 / 伏笔关联串同源（见 EditorPane 的拼法）。
  const chapterLabels = useChapterLabels()
  const aiChapterPath = useMemo(() => {
    if (chapterId === null) return undefined
    const chapter = chapters.find((row) => row.id === chapterId)
    if (chapter === undefined) return undefined
    const volume = volumes.find((row) => row.id === chapter.volumeId)
    return volume !== undefined
      ? `${chapterLabels.volumeLabel(volume)} · ${chapterLabels.chapterLabel(chapter)}`
      : chapterLabels.chapterLabel(chapter)
  }, [chapterId, chapters, volumes, chapterLabels])

  // 当前章状态（定稿只读）：AI 校对前置检查用；章不在列表（加载 / 已删）时为 null。
  const aiChapterStatus = useMemo(() => {
    if (chapterId === null) return null
    return chapters.find((row) => row.id === chapterId)?.status ?? null
  }, [chapterId, chapters])

  // 跨章 AI 回复的来源位置：只传「章 id → 位置串」映射，面板不持有整棵章节树。
  const aiChapterPlaces = useMemo(() => {
    const volumeById = new Map(volumes.map((volume) => [volume.id, volume]))
    const places = new Map<number, string>()
    for (const chapter of chapters) {
      const volume = volumeById.get(chapter.volumeId) ?? null
      places.set(chapter.id, formatChapterPlace(volume, chapter, chapterLabels))
    }
    return places
  }, [chapters, volumes, chapterLabels])

  return (
    <div
      className={`rp-view${isTabbed ? ' is-active' : ''}`}
      data-view={isOutlineView ? 'outline' : 'chapters'}
    >
      <RightPaneTabs
        value={activeTab}
        onChange={onTabChange}
        tabs={paneTabs}
        labelOverrides={
          isChapterView && activeTab === 'ai' && aiMode === 'proofread'
            ? { ai: tAi('panel.proofread.entry') }
            : undefined
        }
      />
      {/* 大纲页签：仅章节模块可见（大纲模块页签集不含 outline，此处恒 hidden，但保持挂载）。 */}
      <div className="rp-tabpanel" hidden={!isChapterView || activeTab !== 'outline'}>
        <OutlineRightPanel
          bookId={bookId ?? ''}
          volumes={outlineVolumes}
          items={outlineItems}
          activeVolumeId={activeVolumeId}
          active={rightPaneVisible && isChapterView && activeTab === 'outline'}
          loading={outlineLoading}
          loadError={outlineLoadError}
          onRetry={onRetryOutline}
        />
      </div>
      {/* 剧情页签：两模块同款面板（双下拉筛选 + 只读时间轴卡片 + 悬停正文浮窗）。 */}
      <div className="rp-tabpanel" hidden={activeTab !== 'plot'}>
        <PlotFilterPanel
          lines={plotAllLines}
          scenes={plotScenes}
          timelines={timelines}
          activeTimelineId={activeTimelineId}
          activeLineId={activePlotLineId}
          bookId={bookId ?? ''}
          active={rightPaneVisible && isTabbed && activeTab === 'plot'}
          loading={plotLoading}
          loadError={plotLoadError}
          onRetry={onRetryPlotTimeline}
        />
      </div>
      {/* 伏笔页签：全书伏笔按派生状态排序后平铺的只读卡片总览（章节 / 大纲两模块同款）。
          `active` 仅在「章节或大纲模块 + 伏笔页签可见」时为真（惰性加载，切离即停拉）；
          面板常驻，切页签不丢滚动位置。数据由面板自行拉取（不启用 `useForeshadowBundle`，
          避免顺带挂载伏笔详情面板）。 */}
      <div className="rp-tabpanel" hidden={activeTab !== 'foreshadow'}>
        <ForeshadowOverviewPanel
          bookId={bookId ?? ''}
          active={isTabbed && activeTab === 'foreshadow'}
          chapters={chapters}
          volumes={volumes}
          outlineItems={outlineItems}
        />
      </div>
      {/* 灵感页签：全书灵感平铺的只读卡片总览，点卡片在右栏内展开只读详情（两模块同款）。
          `active` 仅在「章节或大纲模块 + 灵感页签可见」时为真（惰性加载，切离即停拉）；
          面板常驻，切页签不丢滚动位置。数据由面板自行拉取（不启用 `useInspirationBundle`，
          后者仅在灵感模块激活时返回值）。 */}
      <div className="rp-tabpanel" hidden={activeTab !== 'inspiration'}>
        <InspirationOverviewPanel
          bookId={bookId ?? ''}
          active={isTabbed && activeTab === 'inspiration'}
        />
      </div>
      {/* 实体页签：全书五域实体按设定域分组的只读卡片总览，点卡片在右栏内展开富文本只读详情
          （两模块同款）。`active` 仅在「章节或大纲模块 + 实体页签可见」时为真（惰性加载，
          切离即停拉）；面板常驻，切页签不丢滚动位置。数据由面板自行拉取（`useBookEntities`
          一次拉全五域），不启用 `useDossierBundle`——后者按当前活动模块门控，在章节模块下为空。 */}
      <div className="rp-tabpanel" hidden={activeTab !== 'entities'}>
        <EntitiesOverviewPanel
          bookId={bookId ?? ''}
          active={isTabbed && activeTab === 'entities'}
        />
      </div>
      {/* AI 页签：模型 / 功能下拉 + 快捷结果或对话列表，结果可回插正文。
          `active` 仅在「章节模块 + 页签可见」时为真（惰性加载）；大纲模块页签集不含 AI，
          必须为假，否则会话与流式状态会一直挂着。总开关关闭时整块不渲染（条件卸载）：
          面板的流式订阅在卸载时退订并 abort 在途请求，配置与会话历史保留。
          开关开启时面板常驻：切页签只中止在途请求（半截回复落库），消息保留，回来直接复用。 */}
      {aiEnabled ? (
        <div className="rp-tabpanel" hidden={!isChapterView || activeTab !== 'ai'}>
          <AiPanel
            bookId={bookId ?? ''}
            chapterId={chapterId}
            chapterPath={aiChapterPath}
            chapterStatus={aiChapterStatus}
            chapterPlaces={aiChapterPlaces}
            onOpenChapter={onOpenChapter}
            active={isChapterView && activeTab === 'ai'}
            onModeChange={onAiModeChange}
          />
        </div>
      ) : null}
    </div>
  )
}

export default ChapterOutlineTabPane
