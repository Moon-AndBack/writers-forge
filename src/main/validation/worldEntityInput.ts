import {
  FACTION_SUBTYPE_FIELDS,
  ITEM_SUBTYPE_FIELDS,
  WORLD_ENTITY_TYPES,
  type CharacterBirthAnchor,
  type CreateWorldEntityInput,
  type UpdateWorldEntityPatch,
  type WorldEntityType
} from '../database/worldEntities'
import { isValidRichTextJson } from '../database/richText'
import {
  allFieldKeys,
  isRecord,
  readCustomFields,
  readSubtypeFields,
  readWorldviewFields
} from '../ipc/worldSubtypeFields'

/**
 * 统一设定库入参解析（自 `ipc/worldEntities.ts` 抽取，IPC 与 MCP 写操作共用）。
 *
 * 本文件只做字段级初筛（类型 / 长度 / 白名单并集），不访问数据库；
 * 生效子类的归属与字段白名单复核由 `services/worldEntityWriteService.ts` 完成。
 */

/** 正文 / 富文本 JSON 单字段长度上限（2 MB 字符数）：超限一律视为非法入参。 */
export const MAX_TEXT_LENGTH = 2 * 1024 * 1024

/** 角色性别长度上限：预设 code（`male` / `female`）或自定义原文。 */
const MAX_CHARACTER_GENDER_LENGTH = 64

/** 单实体别名条数 / 单条字符数上限（超限整包拒绝）。 */
export const MAX_ALIAS_COUNT = 50
export const MAX_ALIAS_CHARS = 200

/** 单实体标签条数 / 单条字符数上限（与灵感标签上限对齐；超限整包拒绝）。 */
export const MAX_TAG_COUNT = 20
export const MAX_TAG_CHARS = 40

/** 正整数（实体 id / 父级 id）。 */
export function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

/** 校验实体类型枚举。 */
export function isEntityType(value: unknown): value is WorldEntityType {
  return typeof value === 'string' && WORLD_ENTITY_TYPES.includes(value as WorldEntityType)
}

/** 正文文本字段校验：字符串且不超过长度上限。 */
export function isTextWithinLimit(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_TEXT_LENGTH
}

/** 可选富文本 JSON 字段：未提供 → undefined；非字符串 / 超长 / 非法 JSON → null。 */
function readOptionalRichTextJson(value: unknown): string | null | undefined {
  if (value === undefined) return undefined
  if (!isTextWithinLimit(value)) return null
  return isValidRichTextJson(value) ? value : null
}

/** 解析可选字符串数组（项数 / 单项字符数上限）：未提供返回 undefined，非法返回 null。 */
export function readStringArray(
  value: unknown,
  maxCount: number,
  maxChars: number
): string[] | null | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > maxCount) return null
  if (!value.every((item) => typeof item === 'string' && item.length <= maxChars)) return null
  return value as string[]
}

/** 可选字符串字段：未提供 → undefined；非字符串 → null（非法）。 */
function readOptionalString(value: unknown): string | null | undefined {
  if (value === undefined) return undefined
  return typeof value === 'string' ? value : null
}

/**
 * 角色性别：未提供 → undefined；非字符串或超过 64 字符 → null（非法）。
 *
 * 允许空串（未设定）、预设 code `male` / `female` 或自定义原文；
 * 自定义按用户输入原样存储，不做枚举 CHECK。
 */
function readCharacterGender(value: unknown): string | null | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.length > MAX_CHARACTER_GENDER_LENGTH) return null
  return value
}

/**
 * 解析角色出生年数组：未提供 → undefined；非法 → null（整项拒绝）。
 *
 * 与既有 parse 风格一致：任一项非法（非对象 / timelineId 空或重复 / birthYear 非整数）
 * 即拒绝整个入参，不做「丢弃坏项后部分写入」——避免用户以为已保存。
 * birthYear 为带符号整数：负 = 纪前 / 0 = 元年 / 正 = 纪后。
 */
function readCharacterBirths(value: unknown): CharacterBirthAnchor[] | null | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) return null
  const result: CharacterBirthAnchor[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (!isRecord(item)) return null
    if (typeof item.timelineId !== 'string') return null
    const timelineId = item.timelineId.trim()
    if (timelineId === '' || seen.has(timelineId)) return null
    if (typeof item.birthYear !== 'number' || !Number.isInteger(item.birthYear)) return null
    seen.add(timelineId)
    result.push({ timelineId, birthYear: item.birthYear })
  }
  return result
}

/** 可选 id 字段（子类分类 id）：未提供 → { ok: true }；显式 null → value null；非法 → { ok: false }。 */
function readOptionalId(value: unknown): { ok: boolean; value?: number | null } {
  if (value === undefined) return { ok: true }
  if (value === null) return { ok: true, value: null }
  if (isPositiveInt(value)) return { ok: true, value }
  return { ok: false }
}

/** 解析创建入参；必填缺失或字段非法时返回 null。 */
export function parseCreateInput(input: unknown): CreateWorldEntityInput | null {
  if (!isRecord(input)) return null
  if (typeof input.bookId !== 'string' || input.bookId.trim() === '') return null
  if (typeof input.name !== 'string' || input.name.trim() === '') return null
  if (!isEntityType(input.entityType)) return null

  const parsed: CreateWorldEntityInput = {
    bookId: input.bookId,
    entityType: input.entityType,
    name: input.name
  }

  const gender = readCharacterGender(input.gender)
  if (gender === null) return null
  if (gender !== undefined) parsed.gender = gender
  const characterBirths = readCharacterBirths(input.characterBirths)
  if (characterBirths === null) return null
  if (characterBirths !== undefined) parsed.characterBirths = characterBirths
  // `kind` 已废弃：IPC 不再解析，入参中即使出现也被忽略。
  const body = readOptionalString(input.body)
  if (body === null || (body !== undefined && body.length > MAX_TEXT_LENGTH)) return null
  if (body !== undefined) parsed.body = body
  const bodyJson = readOptionalRichTextJson(input.bodyJson)
  if (bodyJson === null) return null
  if (bodyJson !== undefined) parsed.bodyJson = bodyJson

  const subtype = readOptionalId(input.subtypeId)
  if (!subtype.ok) return null
  if (subtype.value !== undefined) parsed.subtypeId = subtype.value

  const aliases = readStringArray(input.aliases, MAX_ALIAS_COUNT, MAX_ALIAS_CHARS)
  if (aliases === null) return null
  if (aliases !== undefined) parsed.aliases = aliases
  const tags = readStringArray(input.tags, MAX_TAG_COUNT, MAX_TAG_CHARS)
  if (tags === null) return null
  if (tags !== undefined) parsed.tags = tags

  // 子类专属字段：解析期只做「该类型全部预设子类并集」初筛，
  // 生效子类（`preset_key`）由 create handler 解析 `subtypeId` 后做最终校验。
  const worldviewFields = readWorldviewFields(input.worldviewFields, undefined)
  if (worldviewFields === null) return null
  if (worldviewFields !== undefined) parsed.worldviewFields = worldviewFields

  const itemFields = readSubtypeFields(input.itemFields, allFieldKeys(ITEM_SUBTYPE_FIELDS))
  if (itemFields === null) return null
  if (itemFields !== undefined) parsed.itemFields = itemFields

  const factionFields = readSubtypeFields(input.factionFields, allFieldKeys(FACTION_SUBTYPE_FIELDS))
  if (factionFields === null) return null
  if (factionFields !== undefined) parsed.factionFields = factionFields

  // 用户自定义类型字段（第 5 批）：动态键值数组，边界由 `readCustomFields` 校验；
  // 实体必须是 item / faction 的自定义子类，由生效期 `validateSubtypeFields` 复核。
  const customFields = readCustomFields(input.customFields)
  if (customFields === null) return null
  if (customFields !== undefined) parsed.customFields = customFields

  return parsed
}

/** 解析更新补丁；字段非法或补丁为空返回 null。 */
export function parseUpdatePatch(input: unknown): UpdateWorldEntityPatch | null {
  if (!isRecord(input)) return null
  const patch: UpdateWorldEntityPatch = {}

  if (input.name !== undefined) {
    if (typeof input.name !== 'string' || input.name.trim() === '') return null
    patch.name = input.name
  }
  if (input.subtypeId !== undefined) {
    const subtype = readOptionalId(input.subtypeId)
    if (!subtype.ok) return null
    if (subtype.value !== undefined) patch.subtypeId = subtype.value
  }
  const gender = readCharacterGender(input.gender)
  if (gender === null) return null
  if (gender !== undefined) patch.gender = gender
  const characterBirths = readCharacterBirths(input.characterBirths)
  if (characterBirths === null) return null
  if (characterBirths !== undefined) patch.characterBirths = characterBirths
  // `kind` 已废弃：IPC 不再解析，入参中即使出现也被忽略（体系子表已下线）。
  if (input.body !== undefined) {
    if (!isTextWithinLimit(input.body)) return null
    patch.body = input.body
  }
  const bodyJson = readOptionalRichTextJson(input.bodyJson)
  if (bodyJson === null) return null
  if (bodyJson !== undefined) patch.bodyJson = bodyJson

  const aliases = readStringArray(input.aliases, MAX_ALIAS_COUNT, MAX_ALIAS_CHARS)
  if (aliases === null) return null
  if (aliases !== undefined) patch.aliases = aliases
  const tags = readStringArray(input.tags, MAX_TAG_COUNT, MAX_TAG_CHARS)
  if (tags === null) return null
  if (tags !== undefined) patch.tags = tags

  if (input.worldviewFields !== undefined) {
    const wvf = readWorldviewFields(input.worldviewFields, undefined)
    if (wvf === null) return null
    if (wvf !== undefined) patch.worldviewFields = wvf
  }

  // 物品功法 / 势力 / 自定义字段：按并集初筛，生效子类由更新 handler 复核。
  const itemFields = readSubtypeFields(input.itemFields, allFieldKeys(ITEM_SUBTYPE_FIELDS))
  if (itemFields === null) return null
  if (itemFields !== undefined) patch.itemFields = itemFields

  const factionFields = readSubtypeFields(input.factionFields, allFieldKeys(FACTION_SUBTYPE_FIELDS))
  if (factionFields === null) return null
  if (factionFields !== undefined) patch.factionFields = factionFields

  const customFields = readCustomFields(input.customFields)
  if (customFields === null) return null
  if (customFields !== undefined) patch.customFields = customFields

  return Object.keys(patch).length > 0 ? patch : null
}
