import { isValidRichTextJson, isRichDocNode } from '../database/richText'
import { RICH_TEXT_JSON_MAX_CHARS } from '../../shared/wordCount'
import { PLOT_LINE_COLORS, PLOT_LINE_TYPES, type PlotLineType } from '../../shared/plot'
import type {
  CreatePlotLineOptions,
  CreatePlotSceneInput,
  UpdatePlotLinePatch,
  UpdatePlotScenePatch
} from '../database/plot'
import type { PlotSceneEntityInput } from '../database/plotSceneEntities'

/**
 * 剧情域入参消毒（自 `ipc/plot.ts` 抽取，IPC 与 MCP 写操作共用）。
 *
 * IPC 保持既有宽松 / 归一行为（非法入参回退安全默认或整包拒绝），
 * MCP handler 可在其之上做更严格的枚举 / 富文本文档节点校验；
 * 全部函数均为纯校验 / 归一，不访问数据库。
 */

/** `books.id` 为 TEXT（UUID 级），200 字符上限与 `ipc/aiValidate.ts` 的 `MAX_ID_CHARS` 对齐。 */
export const MAX_BOOK_ID_CHARS = 200

/** 剧情线名称 / 场景标题上限（字符数），与书籍 / 灵感标题同口径。 */
export const MAX_TITLE_CHARS = 200

/** 剧情线类型 / 颜色 key 上限（字符数）：合法值极短，超长字符串视为非法入参。 */
export const MAX_LINE_CODE_CHARS = 64

/** 时间线归属 id 上限（字符数，与 id 字段同口径）。 */
export const MAX_TIMELINE_ID_CHARS = 200

/** 时间线默认起点自由文本上限（字符数）。 */
export const MAX_ORIGIN_CHARS = 2_000

/** 场景时间原文 / 时间说明上限（字符数）。 */
export const MAX_TIME_TEXT_CHARS = 1_000
export const MAX_TIME_DESC_CHARS = 2_000

/** 场景纯文本正文上限（字符数）：与富文本 JSON 上限同口径，超限整包拒绝。 */
export const MAX_SCENE_DESCRIPTION_CHARS = RICH_TEXT_JSON_MAX_CHARS

/** 关联设定的 `role` 文本上限（预留扩展位，超长截断而非整包拒绝）。 */
export const SCENE_ENTITY_ROLE_MAX = 80

/** 单场景关联设定条数上限（防止异常入参拖垮写入）。 */
export const SCENE_ENTITY_MAX = 500

/** 校验书籍 id：非空字符串且不超过 MAX_BOOK_ID_CHARS。 */
export function isBookId(value: unknown): value is string {
  return typeof value === 'string' && value !== '' && value.length <= MAX_BOOK_ID_CHARS
}

/** 校验正整数 id。 */
export function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

/** 校验非空字符串（去空白后）且不超过 maxChars。 */
export function isNonEmptyString(value: unknown, maxChars: number): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= maxChars
}

/** 校验可选字符串：undefined / null / 不超过 maxChars 的字符串。 */
export function isOptionalString(
  value: unknown,
  maxChars: number
): value is string | null | undefined {
  return (
    value === undefined || value === null || (typeof value === 'string' && value.length <= maxChars)
  )
}

/** 校验可选富文本正文 JSON：undefined / null / 空串 / 字符数不超上限的合法 JSON 串（与大纲同口径）。 */
export function isOptionalContentJson(value: unknown): value is string | null | undefined {
  if (value === undefined || value === null) return true
  return (
    typeof value === 'string' &&
    value.length <= RICH_TEXT_JSON_MAX_CHARS &&
    isValidRichTextJson(value)
  )
}

/** 校验结构化年份：undefined / null（未定年）/ 任意整数（负 = 纪前，0 = 元年，正 = 纪后）。 */
export function isOptionalTimeYear(value: unknown): value is number | null | undefined {
  return (
    value === undefined || value === null || (typeof value === 'number' && Number.isInteger(value))
  )
}

/** 校验剧情线类型是否为 `PLOT_LINE_TYPES` 白名单之一（MCP 收紧口径）。 */
export function isPlotLineType(value: unknown): value is PlotLineType {
  return typeof value === 'string' && (PLOT_LINE_TYPES as readonly string[]).includes(value)
}

/** 校验剧情线颜色 key 是否为 `PLOT_LINE_COLORS` 白名单之一（MCP 收紧口径）。 */
export function isPlotLineColor(value: unknown): value is string {
  return typeof value === 'string' && PLOT_LINE_COLORS.some((option) => option.key === value)
}

/**
 * MCP 严格校验场景富文本 JSON：undefined / null / 空串合法；
 * 非空须为字符数不超上限的合法 JSON 且为块级文档节点（与数据层 `normalizeRichTextJson` 一致）。
 */
export function isStrictOptionalContentJson(value: unknown): value is string | null | undefined {
  if (value === undefined || value === null) return true
  if (typeof value !== 'string' || value.length > RICH_TEXT_JSON_MAX_CHARS) return false
  if (!isValidRichTextJson(value)) return false
  const trimmed = value.trim()
  if (trimmed === '') return true
  try {
    return isRichDocNode(JSON.parse(trimmed))
  } catch {
    return false
  }
}

/**
 * 校验关联设定入参：必须是数组，逐项为 `{ entityId: 正整数, role?, sortOrder? }`；
 * 任一项畸形 → 返回 undefined（调用方回 null，整包拒绝）。合法项原样归一后返回。
 */
export function sanitizeSceneEntityRows(value: unknown): PlotSceneEntityInput[] | undefined {
  if (!Array.isArray(value) || value.length > SCENE_ENTITY_MAX) return undefined
  const rows: PlotSceneEntityInput[] = []
  for (const raw of value) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined
    const record = raw as Record<string, unknown>
    if (!isPositiveInt(record.entityId)) return undefined
    if (record.role !== undefined && typeof record.role !== 'string') return undefined
    if (
      record.sortOrder !== undefined &&
      (typeof record.sortOrder !== 'number' || !Number.isInteger(record.sortOrder))
    ) {
      return undefined
    }
    rows.push({
      entityId: record.entityId,
      role:
        typeof record.role === 'string' ? record.role.slice(0, SCENE_ENTITY_ROLE_MAX) : undefined,
      sortOrder: typeof record.sortOrder === 'number' ? record.sortOrder : undefined
    })
  }
  return rows
}

/** 提取剧情线创建选项：undefined / null / 纯对象；只接受已认可字段。
 * 字符串透传（非法串由数据层白名单归一回默认）；非字符串标量视为畸形 → undefined（调用方回 null）。 */
export function sanitizeLineOptions(value: unknown): CreatePlotLineOptions | null | undefined {
  if (value === undefined || value === null) return value
  if (typeof value !== 'object' || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  if (
    !isOptionalString(record.lineType, MAX_LINE_CODE_CHARS) ||
    !isOptionalString(record.lineColor, MAX_LINE_CODE_CHARS) ||
    !isOptionalString(record.timelineId, MAX_TIMELINE_ID_CHARS) ||
    !isOptionalString(record.defaultOrigin, MAX_ORIGIN_CHARS)
  ) {
    return undefined
  }
  const options: CreatePlotLineOptions = {}
  if (typeof record.lineType === 'string') options.lineType = record.lineType
  if (typeof record.lineColor === 'string') options.lineColor = record.lineColor
  if (typeof record.timelineId === 'string') options.timelineId = record.timelineId
  if (typeof record.defaultOrigin === 'string') options.defaultOrigin = record.defaultOrigin
  return options
}

/** 校验剧情线更新补丁：undefined / null / 纯对象；只保留已认可字段。
 * `name` 空白串透传（数据层视同未提供）；类型 / 颜色字符串透传、数据层归一。 */
export function sanitizeLinePatch(value: unknown): UpdatePlotLinePatch | null | undefined {
  if (value === undefined || value === null) return value
  if (typeof value !== 'object' || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  if (
    (record.name !== undefined &&
      (typeof record.name !== 'string' || record.name.length > MAX_TITLE_CHARS)) ||
    !isOptionalString(record.lineType, MAX_LINE_CODE_CHARS) ||
    !isOptionalString(record.lineColor, MAX_LINE_CODE_CHARS)
  ) {
    return undefined
  }
  const patch: UpdatePlotLinePatch = {}
  if (typeof record.name === 'string') patch.name = record.name
  if (typeof record.lineType === 'string') patch.lineType = record.lineType
  if (typeof record.lineColor === 'string') patch.lineColor = record.lineColor
  return patch
}

/** 校验场景创建入参：undefined / null 建空场景回空对象；仅非对象或字段非法回 undefined。 */
export function sanitizeSceneInput(value: unknown): CreatePlotSceneInput | undefined {
  if (value === undefined || value === null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  if (
    !isOptionalString(record.timeText, MAX_TIME_TEXT_CHARS) ||
    !isOptionalTimeYear(record.timeYear) ||
    !isOptionalString(record.timeDesc, MAX_TIME_DESC_CHARS) ||
    !isOptionalString(record.title, MAX_TITLE_CHARS) ||
    !isOptionalString(record.description, MAX_SCENE_DESCRIPTION_CHARS) ||
    !isOptionalContentJson(record.descriptionJson)
  ) {
    return undefined
  }
  const input: CreatePlotSceneInput = {}
  if (typeof record.timeText === 'string') input.timeText = record.timeText
  if (typeof record.timeYear === 'number') input.timeYear = record.timeYear
  if (record.timeYear === null) input.timeYear = null
  if (typeof record.timeDesc === 'string') input.timeDesc = record.timeDesc
  if (typeof record.title === 'string') input.title = record.title
  if (typeof record.description === 'string') input.description = record.description
  if (typeof record.descriptionJson === 'string') input.descriptionJson = record.descriptionJson
  if (record.descriptionJson === null) input.descriptionJson = null
  return input
}

/** 校验场景更新补丁：undefined / null / 纯对象；只保留已认可字段。 */
export function sanitizeScenePatch(value: unknown): UpdatePlotScenePatch | null | undefined {
  if (value === undefined || value === null) return value
  if (typeof value !== 'object' || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  if (
    !isOptionalString(record.timeText, MAX_TIME_TEXT_CHARS) ||
    !isOptionalTimeYear(record.timeYear) ||
    !isOptionalString(record.timeDesc, MAX_TIME_DESC_CHARS) ||
    !isOptionalString(record.title, MAX_TITLE_CHARS) ||
    !isOptionalString(record.description, MAX_SCENE_DESCRIPTION_CHARS) ||
    !isOptionalContentJson(record.descriptionJson)
  ) {
    return undefined
  }
  const patch: UpdatePlotScenePatch = {}
  if (typeof record.timeText === 'string') patch.timeText = record.timeText
  if (typeof record.timeYear === 'number') patch.timeYear = record.timeYear
  if (record.timeYear === null) patch.timeYear = null
  if (typeof record.timeDesc === 'string') patch.timeDesc = record.timeDesc
  if (typeof record.title === 'string') patch.title = record.title
  if (typeof record.description === 'string') patch.description = record.description
  if (typeof record.descriptionJson === 'string') patch.descriptionJson = record.descriptionJson
  if (record.descriptionJson === null) patch.descriptionJson = null
  return patch
}
