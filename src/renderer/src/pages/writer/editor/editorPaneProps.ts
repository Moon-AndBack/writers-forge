import type { RefObject } from 'react'
import type { WriterModule } from '../../../shell/activityBar'
import type { RichTextBodyValue } from '../../../components/editor/useRichTextBodyEditor'
import type {
  ChapterRow,
  ChapterStatus,
  CreateVolumeInput,
  RenameChapterPatch,
  VolumeRow
} from '../chapters/chapterTree'
import type { OutlineItemRow, OutlineSelection } from '../outline/outlineTree'
import type { OutlineVolumeContentRef } from '../outline/useOutlineVolumes'
import type { TimelineSelection } from '../usePlotTimelineBundle'
import type {
  CreatePlotLineOptions,
  CreatePlotSceneInput,
  PlotLineRow,
  PlotSceneRow,
  UpdatePlotScenePatch
} from '../plot/plotTree'
import type { DossierBundle } from '../dossier/dossierTree'
import type { ForeshadowBundle } from '../foreshadow/foreshadowTree'
import type { InspirationBundle } from '../inspiration/inspirationTree'

export interface EditorPaneProps {
  /** 当前激活模块。 */
  module: WriterModule
  /**
   * 模块本会话是否已访问（当前模块恒 true）：章节 / 大纲 / 剧情 / 时间线四个中栏视图
   * 仅首次访问后挂载，此后切走仍保持挂载（`is-active` 隐藏），保留撤销历史、滚动位置、
   * 草稿状态与 `flushRef` 注册。
   */
  isModuleVisited: (module: WriterModule) => boolean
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
