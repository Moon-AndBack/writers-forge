/**
 * 写作页数据域需求编排：按「当前活动模块 + 可见右栏页签需求」计算各域 `enabled`，
 * 统一调用章节 / 大纲 / 剧情 / 时间线 / 卷池数据 hooks，并返回三栏所需对象与重试回调。
 *
 * 需求矩阵（`initialModule` 结算后的 `module`；右栏需求由 `RightPane` 仅在右栏实际可见且
 * 模块为章节 / 大纲时按当前页签上报，无回调时按 `NO_RIGHT_PANE_DEMAND` 保守运行）：
 * - 章节域（章树 + workspace）：`chapters` / `foreshadow`，或右栏「伏笔」页签；
 * - 卷池（useVolumes）：章节域条件 + `outline`；
 * - 大纲域（条目树 + 卷纲载体）：`outline` / `foreshadow`，或右栏「大纲」/「伏笔」页签
 *   （伏笔总览需要大纲条目解析锚点）；
 * - 剧情 + 时间线（成对）：`plot` / `timeline`，或右栏「剧情」页签。
 *
 * 各数据 hooks 均支持 `enabled` + 按书保活：首次启用后切走保留数据、不重复请求；换书即按
 * 新书重新进入 loading（旧书数据不串书）。
 */
import { useCallback } from 'react'
import type { WriterModule } from '../../shell/activityBarModules'
import type { ChapterWorkspace } from './chapters/useChapterWorkspace'
import { useChapterWorkspace } from './chapters/useChapterWorkspace'
import type { OutlineWorkspace } from './outline/useOutlineWorkspace'
import { useOutlineWorkspace } from './outline/useOutlineWorkspace'
import type { PlotWorkspace } from './plot/usePlotWorkspace'
import { usePlotWorkspace } from './plot/usePlotWorkspace'
import { NO_RIGHT_PANE_DEMAND, type RightPaneDemand } from './right/rightPaneDemand'
import type { TimelineWorkspace } from './timeline/useTimelineWorkspace'
import { useTimelineWorkspace } from './timeline/useTimelineWorkspace'
import type { VolumesStore } from './volumes/useVolumes'
import { useVolumes } from './volumes/useVolumes'

export interface WriterModuleData {
  volumesStore: VolumesStore
  chapterWorkspace: ChapterWorkspace
  outlineWorkspace: OutlineWorkspace
  plot: PlotWorkspace
  timeline: TimelineWorkspace
  /** 时间线视图统一首次读取态（`!loaded && loadError === null`）。 */
  timelineLoading: boolean
  handleRetryChapters: () => void
  handleRetryOutline: () => void
  handleRetryPlotTimeline: () => void
}

export function useWriterModuleData(
  module: WriterModule,
  bookId: string,
  rightPaneDemand: RightPaneDemand = NO_RIGHT_PANE_DEMAND
): WriterModuleData {
  const tabbedModule = module === 'chapters' || module === 'outline'
  const demand = tabbedModule ? rightPaneDemand : NO_RIGHT_PANE_DEMAND

  const chaptersEnabled = module === 'chapters' || module === 'foreshadow' || demand.foreshadow
  const volumesEnabled = chaptersEnabled || module === 'outline'
  const outlineEnabled =
    module === 'outline' || module === 'foreshadow' || demand.outline || demand.foreshadow
  const plotTimelineEnabled = module === 'plot' || module === 'timeline' || demand.plot

  // 共享卷源：章节 / 大纲两域唯一卷读写入口（章节取 normal+custom；大纲另经 useOutlineVolumes）。
  const volumesStore = useVolumes(bookId, volumesEnabled)
  const { renameVolume, deleteVolume, reload: reloadVolumes } = volumesStore

  // 大纲域装配（条目树 + 大纲卷源 + 选中派生 + 大纲动作）。
  const outlineWorkspace = useOutlineWorkspace(
    bookId,
    renameVolume,
    deleteVolume,
    reloadVolumes,
    outlineEnabled
  )
  const { reloadOutline, reloadOutlineVolumes, handleOutlineTrashChanged } = outlineWorkspace

  // 章节域装配（章树 + 选中 / 回收站态 + 章节动作）。
  const chapterWorkspace = useChapterWorkspace(bookId, handleOutlineTrashChanged, chaptersEnabled)
  const { reloadChapters } = chapterWorkspace

  // 剧情 / 时间线成对启用：时间线先于剧情装配（当前时间线 id 透传剧情过滤）。
  const timeline = useTimelineWorkspace(bookId, plotTimelineEnabled)
  const plot = usePlotWorkspace(bookId, timeline.activeId, plotTimelineEnabled)

  const handleRetryChapters = useCallback((): void => {
    void reloadChapters()
    void reloadVolumes()
  }, [reloadChapters, reloadVolumes])

  const handleRetryOutline = useCallback((): void => {
    void reloadOutline()
    void reloadOutlineVolumes()
  }, [reloadOutline, reloadOutlineVolumes])

  const reloadPlot = plot.reload
  const reloadTimeline = timeline.reload
  const handleRetryPlotTimeline = useCallback((): void => {
    void reloadPlot()
    reloadTimeline()
  }, [reloadPlot, reloadTimeline])

  return {
    volumesStore,
    chapterWorkspace,
    outlineWorkspace,
    plot,
    timeline,
    timelineLoading: !timeline.loaded && timeline.loadError === null,
    handleRetryChapters,
    handleRetryOutline,
    handleRetryPlotTimeline
  }
}

export default useWriterModuleData
