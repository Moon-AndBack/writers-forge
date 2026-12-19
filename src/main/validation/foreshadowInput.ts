import { isRichDocNode, isValidRichTextJson } from '../database/richText'
import { RICH_TEXT_JSON_MAX_CHARS } from '../../shared/wordCount'
import type {
  ForeshadowAnchor,
  ForeshadowAnchorKind,
  ForeshadowBodyAnchor,
  ForeshadowCreatePayload,
  ForeshadowNoAnchor,
  ForeshadowOutlineAnchor,
  ForeshadowStatus,
  ForeshadowUpdatePatch
} from '../database/foreshadows'

/**
 * 伏笔域入参消毒（自 `ipc/foreshadows.ts` 抽取，IPC 与 MCP 写操作共用）。
 *
 * 锚点 / 载荷消毒保持既有语义：畸形整包拒绝（返回 undefined），富文本描述畸形 / 超长
 * 仅丢弃该字段；锚点目标是否同书由数据层校验。
 */

/** 校验正整数 id。 */
export function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

/** 校验非空字符串（去空白后）。 */
export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

/** 校验可选非负整数：undefined / null / 0 以上整数。 */
function isOptionalIndex(value: unknown): value is number | null | undefined {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'number' && Number.isInteger(value) && value >= 0)
  )
}

/** 校验可选正整数 id：undefined / null / 正整数。 */
function isOptionalPositiveInt(value: unknown): value is number | null | undefined {
  return value === undefined || value === null || isPositiveInt(value)
}

/**
 * 消毒富文本描述入参：`undefined`（未提供）/ `null`（清空）原样返回；字符串须为**合法
 * JSON** 且在 `RICH_TEXT_JSON_MAX_CHARS`（字符数，真源 `src/shared/wordCount.ts`）以内，
 * 否则返回 `undefined` —— 由调用方**丢弃该字段**（不报错、不整包拒绝，保留纯文本
 * `description` 兼容路径）。空串按 `isValidRichTextJson` 规则视为合法（= 清空）。
 */
function sanitizeDescriptionJson(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return value
  if (typeof value !== 'string' || value.length > RICH_TEXT_JSON_MAX_CHARS) return undefined
  return isValidRichTextJson(value) ? value : undefined
}

const FORESHADOW_STATUSES: readonly string[] = ['planted', 'recovered', 'abandoned']
/** 回收点锚点仍为三态（章节 / 大纲条目 / 未记录）。 */
const FORESHADOW_ANCHOR_KINDS: readonly string[] = ['chapter', 'outline', 'none']
/** 正文埋点只接受章节锚点。 */
const BODY_ANCHOR_KINDS: readonly string[] = ['chapter', 'none']
/** 大纲埋点只接受大纲条目锚点。 */
const OUTLINE_ANCHOR_KINDS: readonly string[] = ['outline', 'none']
/** 关联伏笔：只接受真实锚点（`none` 无意义，拒为 `invalid`）。 */
export const ATTACH_ANCHOR_KINDS: readonly string[] = ['chapter', 'outline']

/** 校验伏笔状态枚举（含历史遗留 `recovered`，供 IPC 兼容；MCP 写工具另行收窄）。 */
export function isForeshadowStatus(value: unknown): value is ForeshadowStatus {
  return typeof value === 'string' && FORESHADOW_STATUSES.includes(value)
}

function isAnchorKindOf(value: unknown, allowed: readonly string[]): value is ForeshadowAnchorKind {
  return typeof value === 'string' && allowed.includes(value)
}

/**
 * 消毒锚点入参：undefined / null 原样返回；纯对象且字段类型合法 → 归一化对象；
 * 畸形 / `kind` 不在 `allowed` 集合 → undefined（调用方整包拒绝）。
 * 语义约束（目标是否同书）由数据层校验；槽位归属由 `allowed` 收窄：
 * 正文埋点只认 `chapter`、大纲埋点只认 `outline`、回收点三态皆可。
 */
export function sanitizeAnchor(
  value: unknown,
  allowed: readonly string[]
): ForeshadowAnchor | null | undefined {
  if (value === undefined || value === null) return value
  if (typeof value !== 'object' || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  if (!isAnchorKindOf(record.kind, allowed)) return undefined
  if (
    !isOptionalPositiveInt(record.chapterId) ||
    !isOptionalPositiveInt(record.outlineItemId) ||
    !isOptionalIndex(record.paragraphIdx) ||
    !isOptionalIndex(record.charStart) ||
    !isOptionalIndex(record.charEnd) ||
    (record.quote !== undefined && typeof record.quote !== 'string')
  ) {
    return undefined
  }
  if (record.kind === 'chapter') {
    // 正文埋点：`chapterId` 必填（缺失直接拒，不再下抛到数据层）。
    if (!isPositiveInt(record.chapterId)) return undefined
    const anchor: ForeshadowBodyAnchor = { kind: 'chapter', chapterId: record.chapterId }
    if (typeof record.paragraphIdx === 'number') anchor.paragraphIdx = record.paragraphIdx
    if (record.paragraphIdx === null) anchor.paragraphIdx = null
    if (typeof record.quote === 'string') anchor.quote = record.quote
    if (typeof record.charStart === 'number') anchor.charStart = record.charStart
    if (record.charStart === null) anchor.charStart = null
    if (typeof record.charEnd === 'number') anchor.charEnd = record.charEnd
    if (record.charEnd === null) anchor.charEnd = null
    return anchor
  }
  if (record.kind === 'outline') {
    // 大纲埋点：`outlineItemId` 必填。
    if (!isPositiveInt(record.outlineItemId)) return undefined
    const anchor: ForeshadowOutlineAnchor = {
      kind: 'outline',
      outlineItemId: record.outlineItemId
    }
    if (typeof record.paragraphIdx === 'number') anchor.paragraphIdx = record.paragraphIdx
    if (record.paragraphIdx === null) anchor.paragraphIdx = null
    if (typeof record.quote === 'string') anchor.quote = record.quote
    if (typeof record.charStart === 'number') anchor.charStart = record.charStart
    if (record.charStart === null) anchor.charStart = null
    if (typeof record.charEnd === 'number') anchor.charEnd = record.charEnd
    if (record.charEnd === null) anchor.charEnd = null
    return anchor
  }
  return { kind: 'none' }
}

/** 正文埋点锚点消毒：`kind` 只允许 `chapter` / `none`。 */
function sanitizeBodyAnchor(
  value: unknown
): ForeshadowBodyAnchor | ForeshadowNoAnchor | null | undefined {
  const anchor = sanitizeAnchor(value, BODY_ANCHOR_KINDS)
  if (anchor === undefined || anchor === null) return anchor
  return anchor.kind === 'outline' ? undefined : anchor
}

/** 大纲埋点锚点消毒：`kind` 只允许 `outline` / `none`。 */
function sanitizeOutlineAnchor(
  value: unknown
): ForeshadowOutlineAnchor | ForeshadowNoAnchor | null | undefined {
  const anchor = sanitizeAnchor(value, OUTLINE_ANCHOR_KINDS)
  if (anchor === undefined || anchor === null) return anchor
  return anchor.kind === 'chapter' ? undefined : anchor
}

/**
 * MCP 严格校验伏笔富文本描述 JSON：须为字符串且 ≤ `RICH_TEXT_JSON_MAX_CHARS`；
 * 空 / 空白串合法（= 清空）；非空白须为合法 JSON 且为块级富文本文档节点
 * （与数据层 `normalizeRichTextJson` 一致，避免非文档 JSON 在落库时抛错）。
 */
export function isStrictForeshadowDescriptionJson(value: unknown): value is string {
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

/** 消毒创建入参：标题须非空；其余字段可选，畸形 → undefined。 */
export function sanitizeCreatePayload(value: unknown): ForeshadowCreatePayload | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  if (!isNonEmptyString(record.title)) return undefined
  if (record.description !== undefined && typeof record.description !== 'string') return undefined
  if (record.status !== undefined && !isForeshadowStatus(record.status)) return undefined
  const anchor = sanitizeBodyAnchor(record.anchor)
  if (record.anchor !== undefined && anchor === undefined) return undefined
  const anchor2 = sanitizeOutlineAnchor(record.anchor2)
  if (record.anchor2 !== undefined && anchor2 === undefined) return undefined
  // 富文本描述：畸形 / 超长只丢该字段，不影响其余入参（纯文本 description 仍可用）。
  const descriptionJson = sanitizeDescriptionJson(record.descriptionJson)
  const payload: ForeshadowCreatePayload = { title: record.title }
  if (typeof record.description === 'string') payload.description = record.description
  if (descriptionJson !== undefined) payload.descriptionJson = descriptionJson
  if (isForeshadowStatus(record.status)) payload.status = record.status
  if (anchor !== undefined && anchor !== null) payload.anchor = anchor
  if (anchor2 !== undefined && anchor2 !== null) payload.anchor2 = anchor2
  return payload
}

/** 消毒更新补丁：字段缺省不变；`anchor` / `anchor2` / `recoverAnchor` 为 null 清除对应锚点；畸形 → undefined。 */
export function sanitizeUpdatePatch(value: unknown): ForeshadowUpdatePatch | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  if (record.title !== undefined && !isNonEmptyString(record.title)) return undefined
  if (record.description !== undefined && typeof record.description !== 'string') return undefined
  if (record.recoveryNote !== undefined && typeof record.recoveryNote !== 'string') return undefined
  const anchor = sanitizeBodyAnchor(record.anchor)
  if (record.anchor !== undefined && anchor === undefined) return undefined
  const anchor2 = sanitizeOutlineAnchor(record.anchor2)
  if (record.anchor2 !== undefined && anchor2 === undefined) return undefined
  const recoverAnchor = sanitizeAnchor(record.recoverAnchor, FORESHADOW_ANCHOR_KINDS)
  if (record.recoverAnchor !== undefined && recoverAnchor === undefined) return undefined
  // 富文本描述：畸形 / 超长只丢该字段（不整包拒绝）。
  const descriptionJson = sanitizeDescriptionJson(record.descriptionJson)
  const patch: ForeshadowUpdatePatch = {}
  if (typeof record.title === 'string') patch.title = record.title
  if (typeof record.description === 'string') patch.description = record.description
  if (descriptionJson !== undefined) patch.descriptionJson = descriptionJson
  if (typeof record.recoveryNote === 'string') patch.recoveryNote = record.recoveryNote
  if (record.anchor !== undefined) patch.anchor = anchor ?? null
  if (record.anchor2 !== undefined) patch.anchor2 = anchor2 ?? null
  if (record.recoverAnchor !== undefined) patch.recoverAnchor = recoverAnchor ?? null
  return patch
}
