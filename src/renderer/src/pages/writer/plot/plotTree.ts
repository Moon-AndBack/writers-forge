/**
 * 写作页剧情树：渲染层类型镜像 + 展示口径纯函数。
 *
 * 数据真源为主进程 `plot` 域（`PlotLineRow` / `PlotSceneRow`，经 preload 全局 `Api`
 * 透传）。本模块**不发起 IPC**，只做：
 * - **类型镜像**：渲染层与主进程分离、无法 `import` 主进程模块，此处镜像
 *   `src/main/database/plot.ts` 的行类型（对齐 `outline/outlineTree.ts` 的镜像约定）；
 * - **共享常量**：线类型 / 色板 / time origin 解析直接引用 `src/shared/plot.ts`（单一真源）；
 * - **分组排序**：`scenesOfLine` 按 `lineId` 归拢场景（带符号年份优先、未定年沉底，
 *   同年 `sortOrder, id` 升序）；`groupScenesByYear` 全书跨线按年份聚合
 *   （同年一排，未定年组沉底）；
 * - **展示名**：空名回退占位（仅展示层，不改数据）。
 *
 * 剧情域为**剧情线 → 场景节点**两级结构：无特殊卷 / 特殊章、无编号、无 pin /
 * status / document 关联；仅 CRUD，无拖拽排序（对齐用户确认口径）。
 * 出场实体**不落库**：由渲染层据正文经 `entities.match` 匹配生成胶囊
 * （见 `usePlotBodyEntities`），故本模块无 `characters` 字段 / 解析函数。
 */

import { PLOT_LINE_COLORS } from '../../../../../shared/plot'
import { plotEraLabels, plotYearLabel, type PlotEraLabels } from '../../../utils/yearLabel'

/** 剧情线行（镜像主进程 `PlotLineRow`）。`deletedAt` 非 null 表示已软删除；
 * `lineType` 为 8 型 key（默认 `'main'`），`lineColor` 为 16 色 key（默认首 key）。 */
export interface PlotLineRow {
  id: number
  bookId: string
  name: string
  lineType: string
  lineColor: string
  timelineId: string
  defaultOrigin: string
  sortOrder: number
  createdAt: string
  deletedAt: string | null
}

/**
 * 剧情线类型 / 色板 / time origin 解析的**单一真源**在 `src/shared/plot.ts`
 * （主进程 `database/plotShared` 与渲染层共用）。此处按本模块既有公开面重导出，
 * 页面导入路径零改动；`getPlotLineColorValue` 为渲染层展示专用辅助，留在本模块。
 */
export {
  DEFAULT_PLOT_LINE_COLOR,
  DEFAULT_PLOT_LINE_TYPE,
  PLOT_LINE_COLORS,
  PLOT_LINE_TYPES,
  normalizePlotLineColor,
  normalizePlotLineType,
  parseTimelineOrigin
} from '../../../../../shared/plot'
export type { PlotLineColorOption, PlotLineType } from '../../../../../shared/plot'

/** 线颜色 key → 色值；未知 key 回退首色（与封面 `getCoverGradient` 同口径）。 */
export function getPlotLineColorValue(key: string): string {
  return (PLOT_LINE_COLORS.find((option) => option.key === key) ?? PLOT_LINE_COLORS[0]).value
}

/**
 * 场景节点行（镜像主进程 `PlotSceneRow`）。
 * 时间结构化两列：`timeYear`（**带符号整数**，负 = 纪前 / 0 = 元年 / 正 = 纪后；
 * null = 未定年）+ `timeDesc`（补充说明）；`timeText` 保留原文，未定年时回退展示。
 *
 * 正文富文本化（与大纲正文同口径）：`descriptionJson` 为**整条块级 Tiptap JSON**
 * （`null` = 空正文）；`description` 为**派生纯文本摘要**（卡片摘要 / 搜索真源，恒与 JSON 同步），
 * 故卡片 / 只读视图直接消费 `description` 即可，无需解析 JSON；亦为**实体匹配的正文真源**。
 *
 * `descriptionJson` **仅完整行携带**（镜像主进程）：`listScenes` 走投影列，不返回该字段；
 * 正文由右栏选中时经 `plot:getSceneContent` 按需读取（见 `usePlotSceneContent`）。
 */
export interface PlotSceneRow {
  id: number
  bookId: string
  lineId: number
  timeText: string
  timeYear: number | null
  timeDesc: string
  title: string
  /** 派生纯文本摘要（`descriptionJson` 的 text 拼接结果；空正文 = ''）。 */
  description: string
  /** 整条块级 Tiptap JSON 串；`null` = 空正文。**列表投影行缺省**（未读取）。 */
  descriptionJson?: string | null
  sortOrder: number
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

/** 创建场景入参（均可选，缺省取空；`timeYear` 缺省为 null）。
 * `descriptionJson` 缺省时按纯文本 `description` 包成合法富文本文档（两列恒同步）。 */
export interface CreatePlotSceneInput {
  timeText?: string
  timeYear?: number | null
  timeDesc?: string
  title?: string
  description?: string
  descriptionJson?: string | null
}

/** 更新场景补丁：字段缺省则保持不变（`timeYear` 显式传 null = 清空）。
 * `descriptionJson` 显式传 null = 清空正文；仅传 `description`（纯文本）时按行包成富文本文档。 */
export interface UpdatePlotScenePatch {
  timeText?: string
  timeYear?: number | null
  timeDesc?: string
  title?: string
  description?: string
  descriptionJson?: string | null
}

/** 创建剧情线选项（渲染层经 `api.plot.createLine` 透传；缺省取默认类型 + 首色）。 */
export interface CreatePlotLineOptions {
  lineType?: string
  lineColor?: string
  timelineId?: string
  defaultOrigin?: string
}

/** 更新剧情线补丁（渲染层经 `api.plot.updateLine` 透传；字段缺省则保持不变）。 */
export interface UpdatePlotLinePatch {
  name?: string
  lineType?: string
  lineColor?: string
}

/**
 * 剧情线显示名：`name` 非空取原文，否则回退占位 `emptyLabel`
 * （调用方经 `t('unnamedLine')` 提供，避免本模块硬编码用户可见文案）。
 */
export function plotLineLabel(line: Pick<PlotLineRow, 'name'>, emptyLabel: string): string {
  const name = line.name.trim()
  return name !== '' ? line.name : emptyLabel
}

/** 场景标题显示名：`title` 非空取原文，否则回退占位 `emptyLabel`。 */
export function plotSceneTitle(scene: Pick<PlotSceneRow, 'title'>, emptyLabel: string): string {
  const title = scene.title.trim()
  return title !== '' ? scene.title : emptyLabel
}

/**
 * 纪元标签 / 年份格式化的**单一真源**已抽到 `src/renderer/src/utils/yearLabel.ts`
 * （剧情场景 / 时间线 / 角色出生年共用）。此处按本模块既有公开面重导出，页面导入路径零改动。
 */
export { plotEraLabels, plotYearLabel }
export type { PlotEraLabels }

/**
 * 场景时间显示名：带符号年份（格式化）+ 描述优先，皆空时回退 `timeText` 原文，再空回占位。
 * 年份统一经 `plotYearLabel` 格式化为「纪前 N 年 / 元年 / 纪后 N 年」，不在此处另拼纪元文案。
 */
export function plotSceneTime(
  scene: Pick<PlotSceneRow, 'timeText' | 'timeYear' | 'timeDesc'>,
  emptyLabel: string,
  eraLabels: PlotEraLabels
): string {
  const desc = scene.timeDesc.trim()
  let head = ''
  if (typeof scene.timeYear === 'number' && Number.isInteger(scene.timeYear)) {
    head = plotYearLabel(scene.timeYear, eraLabels, '')
  }
  const structured = head !== '' && desc !== '' ? `${head} · ${desc}` : head !== '' ? head : desc
  if (structured !== '') return structured
  const legacy = scene.timeText.trim()
  return legacy !== '' ? scene.timeText : emptyLabel
}

/**
 * 取某条剧情线下的场景（带符号年份优先、未定年沉底；同年按 `sortOrder, id` 升序）。
 * 数据源为全书场景列表；仅按 `lineId` 过滤，不改其它线。
 */
export function scenesOfLine(scenes: readonly PlotSceneRow[], lineId: number): PlotSceneRow[] {
  return scenes
    .filter((scene) => scene.lineId === lineId)
    .slice()
    .sort(comparePlotScenesByTime)
}

/**
 * 场景年份（带符号整数 → 可排序键）：
 * 负 = 纪前 / 0 = 元年 / 正 = 纪后；未定年（null 或非整数）回 `null`（沉底）。
 */
export function plotAbsoluteYear(scene: Pick<PlotSceneRow, 'timeYear'>): number | null {
  if (typeof scene.timeYear === 'number' && Number.isInteger(scene.timeYear)) return scene.timeYear
  return null
}

/**
 * 场景时间排序比较器：带符号年份优先（纪前负年 → 元年 0 → 纪后正年），
 * 未定年沉底；同年 / 未定年组内按 `sortOrder, id` 兜底。
 * 与主进程 `listPlotScenes` 的 SQL 排序、`groupScenesByYear` 同口径。
 */
export function comparePlotScenesByTime(a: PlotSceneRow, b: PlotSceneRow): number {
  const yearA = plotAbsoluteYear(a)
  const yearB = plotAbsoluteYear(b)
  if (yearA === null || yearB === null) {
    if (yearA !== yearB) return yearA === null ? 1 : -1
  } else if (yearA !== yearB) {
    return yearA - yearB
  }
  return a.sortOrder - b.sortOrder || a.id - b.id
}

/**
 * 年组行：全书跨线按带符号年份聚合，同年一排（组内多卡）。
 * `absoluteYear` 为 null = 未定年组（沉底）；组内按 `sortOrder, id` 升序。
 */
export interface PlotYearGroup {
  /** 带符号年份（负 = 纪前 / 0 = 元年 / 正 = 纪后；null = 未定年组）。 */
  absoluteYear: number | null
  /** 分组键（`y:<年份>` / `undated`，供 React key）。 */
  key: string
  /** 组内场景（已按 `sortOrder, id` 升序）。 */
  scenes: PlotSceneRow[]
}

/**
 * 全书按带符号年份分组：已定年升序，未定年组沉底；同年按 `sortOrder, id` 升序。
 * 跨线合并：不按 `lineId` 过滤，同年多线场景同组一排。
 */
export function groupScenesByYear(scenes: readonly PlotSceneRow[]): PlotYearGroup[] {
  const ordered = scenes.slice().sort(comparePlotScenesByTime)
  const groups: PlotYearGroup[] = []
  const indexByKey = new Map<string, PlotYearGroup>()
  for (const scene of ordered) {
    const absoluteYear = plotAbsoluteYear(scene)
    const key = absoluteYear === null ? 'undated' : `y:${absoluteYear}`
    let group = indexByKey.get(key)
    if (!group) {
      group = { absoluteYear, key, scenes: [] }
      indexByKey.set(key, group)
      groups.push(group)
    }
    group.scenes.push(scene)
  }
  return groups
}
