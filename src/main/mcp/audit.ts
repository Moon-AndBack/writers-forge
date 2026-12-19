import { randomBytes } from 'node:crypto'
import { logger } from '../logger'
import { COVER_COLORS } from '../../shared/coverColors'
import { PLOT_LINE_COLORS, PLOT_LINE_TYPES } from '../../shared/plot'
import { RELATION_SEMANTIC_LABELS } from '../../shared/worldRelationCodes'
import { CLEAN_WORD_CATEGORIES } from '../database/cleanWordCategories'
import {
  FACTION_SUBTYPE_FIELDS,
  ITEM_SUBTYPE_FIELDS,
  WORLDVIEW_SUBTYPE_FIELDS
} from '../../shared/worldSubtypeFields'
import type { BridgeErrorCode } from '../../shared/mcp/bridgeProtocol'

/**
 * MCP 桥接调用审计：只记录 op、短请求 id、耗时、结果码、目标 id 与参数规模摘要。
 *
 * 绝不记录 token、正文全文、密钥、绝对数据库路径；
 * 未预期异常的原始 error 仅在主进程日志中记录（沿用既有 `log.error(..., { error })` 习惯）。
 */

const log = logger.scope('mcp')

/** 允许进入审计日志的参数摘要（安全字段白名单）。 */
export type AuditParamSummary = Record<string, string | number | boolean>

/** 审计可记录的图片 mime（与 `database/images.ts` 白名单对齐；只记枚举，不记其它内容）。 */
const AUDIT_IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const

/** 子类专属字段白名单键并集（只允许白名单键名进入审计，绝不记录字段值）。 */
const WORLDVIEW_AUDIT_KEYS: readonly string[] = Object.values(WORLDVIEW_SUBTYPE_FIELDS).flat()
const ITEM_AUDIT_KEYS: readonly string[] = Object.values(ITEM_SUBTYPE_FIELDS).flat()
const FACTION_AUDIT_KEYS: readonly string[] = Object.values(FACTION_SUBTYPE_FIELDS).flat()

function hasSemanticCode(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(RELATION_SEMANTIC_LABELS, value)
  )
}

function safeFieldKeys(record: Record<string, unknown>, allowed: readonly string[]): string | null {
  const keys = Object.keys(record).filter((key) => allowed.includes(key))
  return keys.length > 0 ? clipText(keys.join(','), 120) : null
}

/** 生成短请求 id，用于串联主进程审计日志。 */
export function createAuditRequestId(): string {
  return randomBytes(6).toString('hex')
}

function clipText(value: string, maxChars: number): string {
  return value.length > maxChars ? `${value.slice(0, maxChars)}…` : value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 锚点 `kind` 白名单窄化（只取枚举，绝不读取 quote / 其它文本字段）。 */
function anchorKindOf(value: unknown): 'chapter' | 'outline' | 'none' | null {
  if (!isRecord(value)) return null
  return value.kind === 'chapter' || value.kind === 'outline' || value.kind === 'none'
    ? value.kind
    : null
}

/** 窄化枚举 / 标识字符串字段并截断；不入日志的字段（query / tag）只记长度。 */
export function summarizeBridgeParams(params: unknown): AuditParamSummary {
  if (!isRecord(params)) return {}
  const summary: AuditParamSummary = {}

  const bookId = params.bookId
  if (typeof bookId === 'string') summary.bookId = clipText(bookId, 80)

  const timelineId = params.timelineId
  if (typeof timelineId === 'string') summary.timelineId = clipText(timelineId, 80)

  const entityType = params.entityType
  if (typeof entityType === 'string') summary.entityType = clipText(entityType, 64)

  const scope = params.scope
  if (scope === 'book' || scope === 'chapter') summary.scope = scope

  for (const key of [
    'chapterId',
    'sceneId',
    'lineId',
    'itemId',
    'id',
    'subtypeId',
    'fromId',
    'toId',
    'relationId',
    'sortOrder',
    'offset',
    'limit',
    'volumeId',
    'paragraphIdx',
    'start',
    'end',
    'index',
    'outlineItemId'
  ]) {
    const value = params[key]
    if (typeof value === 'number' && Number.isFinite(value)) summary[key] = value
  }

  if (hasSemanticCode(params.semanticCode)) summary.semanticCode = params.semanticCode
  if (params.direction === 'out' || params.direction === 'in' || params.direction === 'both') {
    summary.direction = params.direction
  }

  if (typeof params.timeYear === 'number' && Number.isFinite(params.timeYear)) {
    summary.timeYear = params.timeYear
  }
  if (
    typeof params.lineType === 'string' &&
    (PLOT_LINE_TYPES as readonly string[]).includes(params.lineType)
  ) {
    summary.lineType = params.lineType
  }
  if (
    typeof params.lineColor === 'string' &&
    PLOT_LINE_COLORS.some((option) => option.key === params.lineColor)
  ) {
    summary.lineColor = params.lineColor
  }

  if (params.kind === 'normal' || params.kind === 'custom' || params.kind === 'group') {
    summary.kind = params.kind
  }
  if (params.pin === 'top' || params.pin === 'bottom') summary.pin = params.pin

  const includeRichJson = params.includeRichJson
  if (typeof includeRichJson === 'boolean') summary.includeRichJson = includeRichJson

  if (params.mode === 'replace' || params.mode === 'append') summary.mode = params.mode
  if (params.abandoned === true || params.abandoned === false) {
    summary.abandoned = params.abandoned
  }
  if (params.enabled === true || params.enabled === false) {
    summary.enabled = params.enabled
  }
  if (params.slot === 'body' || params.slot === 'outline' || params.slot === 'recover') {
    summary.slot = params.slot
  }
  if (params.role === 'anchor' || params.role === 'recover') summary.role = params.role
  if (
    typeof params.category === 'string' &&
    (CLEAN_WORD_CATEGORIES as readonly string[]).includes(params.category)
  ) {
    summary.category = params.category
  }
  if (params.source === 'builtin' || params.source === 'user') summary.source = params.source

  const status = params.status
  if (
    status === 'draft' ||
    status === 'done' ||
    status === 'planted' ||
    status === 'abandoned' ||
    status === 'writing' ||
    status === 'paused' ||
    status === 'revising' ||
    status === 'dropped'
  ) {
    summary.status = status
  }
  if (typeof params.isSpecial === 'boolean') summary.isSpecial = params.isSpecial

  if (params.channel === 'male' || params.channel === 'female' || params.channel === 'publish') {
    summary.channel = params.channel
  }
  if (
    params.lengthType === 'long' ||
    params.lengthType === 'medium' ||
    params.lengthType === 'short'
  ) {
    summary.lengthType = params.lengthType
  }
  if (
    typeof params.coverColor === 'string' &&
    COVER_COLORS.some((option) => option.key === params.coverColor)
  ) {
    summary.coverColor = params.coverColor
  }
  if (params.variant === 'meta' || params.variant === 'thumb' || params.variant === 'original') {
    summary.variant = params.variant
  }

  if (Array.isArray(params.paragraphs)) summary.paragraphsCount = params.paragraphs.length
  if (Array.isArray(params.aliases)) summary.aliasesCount = params.aliases.length
  if (Array.isArray(params.tags)) summary.tagsCount = params.tags.length
  if (Array.isArray(params.categories)) summary.categoriesCount = params.categories.length
  if (Array.isArray(params.characterBirths)) {
    summary.characterBirthsCount = params.characterBirths.length
  }
  if (Array.isArray(params.codes)) {
    summary.codesCount = params.codes.length
    const safeCodes = params.codes.filter(hasSemanticCode)
    if (safeCodes.length > 0) summary.codes = clipText(safeCodes.join(','), 120)
  }

  if (typeof params.query === 'string') summary.queryLength = params.query.length
  if (typeof params.replacement === 'string') summary.replacementLength = params.replacement.length
  if (Array.isArray(params.chapterIds)) summary.chapterIdsCount = params.chapterIds.length
  if (Array.isArray(params.skippedDoneChapterIds)) {
    summary.skippedDoneCount = params.skippedDoneChapterIds.length
  }
  if (typeof params.skippedDoneCount === 'number' && Number.isFinite(params.skippedDoneCount)) {
    summary.skippedDoneCount = params.skippedDoneCount
  }
  for (const key of ['replaced', 'chapters', 'inserted', 'updated', 'skipped'] as const) {
    const value = params[key]
    if (typeof value === 'number' && Number.isFinite(value)) summary[key] = value
  }
  if (Array.isArray(params.words)) summary.wordsCount = params.words.length
  if (typeof params.word === 'string') summary.wordLength = params.word.length
  if (typeof params.tag === 'string') summary.tagLength = params.tag.length
  if (typeof params.title === 'string') summary.titleLength = params.title.length
  if (typeof params.name === 'string') summary.nameLength = params.name.length
  if (typeof params.body === 'string') summary.bodyLength = params.body.length
  if (typeof params.content === 'string') summary.contentLength = params.content.length
  // 设定库扩展字段只记录长度 / 数量 / 白名单键名，绝不记录正文、字段值或备注原文。
  if (params.bodyJson !== undefined) {
    summary.hasBodyJson = typeof params.bodyJson === 'string'
    if (typeof params.bodyJson === 'string') summary.bodyJsonLength = params.bodyJson.length
  }
  if (typeof params.gender === 'string') summary.genderLength = params.gender.length
  if (typeof params.role === 'string') summary.roleLength = params.role.length
  if (typeof params.note === 'string') summary.noteLength = params.note.length
  if (typeof params.validFrom === 'string') summary.validFromLength = params.validFrom.length
  if (typeof params.validTo === 'string') summary.validToLength = params.validTo.length
  for (const [field, allowed] of [
    ['worldviewFields', WORLDVIEW_AUDIT_KEYS],
    ['itemFields', ITEM_AUDIT_KEYS],
    ['factionFields', FACTION_AUDIT_KEYS]
  ] as const) {
    const record = params[field]
    if (isRecord(record)) {
      summary[`${field}Count`] = Object.keys(record).length
      const keys = safeFieldKeys(record, allowed)
      if (keys !== null) summary[`${field}Keys`] = keys
    }
  }
  if (Array.isArray(params.customFields)) summary.customFieldsCount = params.customFields.length
  // 剧情 / 时间线文本字段只记录字符长度，绝不记录原文内容。
  if (typeof params.description === 'string') summary.descriptionLength = params.description.length
  if (typeof params.defaultOrigin === 'string') {
    summary.defaultOriginLength = params.defaultOrigin.length
  }
  if (typeof params.originName === 'string') summary.originNameLength = params.originName.length
  if (typeof params.timeText === 'string') summary.timeTextLength = params.timeText.length
  if (typeof params.timeDesc === 'string') summary.timeDescLength = params.timeDesc.length
  if (params.descriptionJson !== undefined) {
    summary.hasDescriptionJson = typeof params.descriptionJson === 'string'
    if (typeof params.descriptionJson === 'string') {
      summary.descriptionJsonLength = params.descriptionJson.length
    }
  }
  if (Array.isArray(params.rows)) summary.rowsCount = params.rows.length
  // 伏笔锚点只记录是否提供、kind 枚举与目标 id，绝不记录 quote / 原文摘录。
  if (params.anchor !== undefined) {
    const anchor = params.anchor
    const kind = anchorKindOf(anchor)
    summary.hasAnchor = anchor !== null && kind !== 'none'
    if (kind !== null) summary.anchorKind = kind
    if (isRecord(anchor)) {
      if (typeof anchor.chapterId === 'number' && Number.isFinite(anchor.chapterId)) {
        summary.anchorChapterId = anchor.chapterId
      }
      if (typeof anchor.outlineItemId === 'number' && Number.isFinite(anchor.outlineItemId)) {
        summary.anchorOutlineItemId = anchor.outlineItemId
      }
    }
  }
  if (params.anchor2 !== undefined) {
    const anchor2 = params.anchor2
    const kind = anchorKindOf(anchor2)
    summary.hasAnchor2 = anchor2 !== null && kind !== 'none'
    if (kind !== null) summary.anchor2Kind = kind
  }
  if (params.recoverAnchor !== undefined) {
    const recoverAnchor = params.recoverAnchor
    const kind = anchorKindOf(recoverAnchor)
    summary.hasRecoverAnchor = recoverAnchor !== null && kind !== 'none'
    if (kind !== null) summary.recoverAnchorKind = kind
  }
  // 富文本 JSON / 纯文本正文只记录是否提供与字符长度，绝不记录内容。
  if (params.contentJson !== undefined) {
    summary.hasContentJson = typeof params.contentJson === 'string'
    if (typeof params.contentJson === 'string') {
      summary.contentJsonLength = params.contentJson.length
    }
  }
  if (typeof params.text === 'string') summary.textLength = params.text.length
  if (typeof params.intro === 'string') summary.introLength = params.intro.length
  if (typeof params.coverChar === 'string') summary.coverCharLength = params.coverChar.length

  // 封面二进制只记录 mime 枚举与 base64 文本长度，绝不记录 dataBase64 内容。
  if (
    typeof params.mime === 'string' &&
    (AUDIT_IMAGE_MIMES as readonly string[]).includes(params.mime)
  ) {
    summary.mime = params.mime
  }
  if (typeof params.dataBase64 === 'string') summary.base64Length = params.dataBase64.length
  if (isRecord(params.thumb)) {
    summary.hasThumb = true
    if (
      typeof params.thumb.mime === 'string' &&
      (AUDIT_IMAGE_MIMES as readonly string[]).includes(params.thumb.mime)
    ) {
      summary.thumbMime = params.thumb.mime
    }
    if (typeof params.thumb.dataBase64 === 'string') {
      summary.thumbBase64Length = params.thumb.dataBase64.length
    }
  }

  return summary
}

/** 记录成功调用（info）。 */
export function auditBridgeSuccess(
  requestId: string,
  op: string,
  params: unknown,
  durationMs: number
): void {
  log.info('桥接调用完成', {
    requestId,
    op,
    result: 'ok',
    durationMs: Math.round(durationMs),
    ...summarizeBridgeParams(params)
  })
}

/** 记录被拒绝调用（warn）：固定错误码 + 安全文案，不记录原始异常。 */
export function auditBridgeRejected(
  requestId: string,
  op: string,
  params: unknown,
  durationMs: number,
  code: BridgeErrorCode,
  message?: string,
  details?: AuditParamSummary
): void {
  log.warn('桥接调用失败', {
    requestId,
    op,
    result: code,
    durationMs: Math.round(durationMs),
    ...summarizeBridgeParams(params),
    ...(details ?? {}),
    ...(message !== undefined ? { reason: clipText(message, 200) } : {})
  })
}

/** 记录未预期异常（error）：原始 error 仅落主进程日志，对外只回固定 INTERNAL_ERROR。 */
export function auditBridgeInternalError(
  requestId: string,
  op: string,
  params: unknown,
  durationMs: number,
  error: unknown
): void {
  log.error('桥接调用异常', {
    requestId,
    op,
    result: 'INTERNAL_ERROR',
    durationMs: Math.round(durationMs),
    ...summarizeBridgeParams(params),
    error
  })
}
