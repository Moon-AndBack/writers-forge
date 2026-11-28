import { ipcMain } from 'electron'
import { logger } from '../logger'
import {
  FACTION_SUBTYPE_FIELDS,
  ITEM_SUBTYPE_FIELDS,
  WORLD_ENTITY_TYPES,
  createWorldEntity,
  deleteWorldEntity,
  getWorldEntity,
  getWorldText,
  listPowerSystems,
  listWorldAliases,
  listWorldEntities,
  listWorldTags,
  saveWorldText,
  setWorldAliases,
  setWorldTags,
  updateWorldEntity
} from '../database/worldEntities'
import type {
  CharacterBirthAnchor,
  CreateWorldEntityInput,
  UpdateWorldEntityPatch,
  WorldEntitySubtypeRef,
  WorldEntityType
} from '../database/worldEntities'
import { resolveDefaultSubtypeId, resolveEntitySubtype } from '../database/worldSubtypes'
import { getEntityAppearances } from '../match/entityAppearances'
import { registerWorldPowersIpc } from './worldPowers'
import { registerWorldRefsIpc } from './worldRefs'
import {
  allFieldKeys,
  isRecord,
  readCustomFields,
  readSubtypeFields,
  readWorldviewFields,
  validateSubtypeFields
} from './worldSubtypeFields'

/** 统一设定库日志 scope。 */
const log = logger.scope('worldEntities')

/** 正文 / 富文本 JSON 单字段长度上限（2 MB 字符数）：超限一律视为非法入参。 */
const MAX_TEXT_LENGTH = 2 * 1024 * 1024

/** 角色性别长度上限：预设 code（`male` / `female`）或自定义原文。 */
const MAX_CHARACTER_GENDER_LENGTH = 64

/** 正文文本字段校验：字符串且不超过长度上限。 */
function isTextWithinLimit(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_TEXT_LENGTH
}

/** 写操作包装：统一记录成功（debug）/ 失败（error），失败原样抛出。 */
function runWrite<T>(channel: string, context: Record<string, unknown>, fn: () => T): T {
  try {
    const result = fn()
    log.debug(`${channel} 完成`, context)
    return result
  } catch (error) {
    log.error(`${channel} 失败`, { ...context, error })
    throw error
  }
}

/** 正整数（实体 id / 父级 id）。 */
function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

/** 非负整数（等级档位 / 排序）。 */
function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isEntityType(value: unknown): value is WorldEntityType {
  return typeof value === 'string' && WORLD_ENTITY_TYPES.includes(value as WorldEntityType)
}

/** 解析可选字符串数组：未提供返回 undefined，非法返回 null。 */
function readStringArray(value: unknown): string[] | null | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) return null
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
function parseCreateInput(input: unknown): CreateWorldEntityInput | null {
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
  const grade = readOptionalString(input.grade)
  if (grade === null) return null
  if (grade !== undefined) parsed.grade = grade
  const body = readOptionalString(input.body)
  if (body === null || (body !== undefined && body.length > MAX_TEXT_LENGTH)) return null
  if (body !== undefined) parsed.body = body
  const bodyJson = readOptionalString(input.bodyJson)
  if (bodyJson === null || (bodyJson !== undefined && bodyJson.length > MAX_TEXT_LENGTH))
    return null
  if (bodyJson !== undefined) parsed.bodyJson = bodyJson

  if (input.rank !== undefined) {
    if (!isNonNegativeInt(input.rank)) return null
    parsed.rank = input.rank
  }

  const subtype = readOptionalId(input.subtypeId)
  if (!subtype.ok) return null
  if (subtype.value !== undefined) parsed.subtypeId = subtype.value

  const aliases = readStringArray(input.aliases)
  if (aliases === null) return null
  if (aliases !== undefined) parsed.aliases = aliases
  const tags = readStringArray(input.tags)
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
function parseUpdatePatch(input: unknown): UpdateWorldEntityPatch | null {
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
  // `kind` 已废弃：IPC 不再解析，入参中即使出现也被忽略。
  if (input.powerKind !== undefined) {
    if (typeof input.powerKind !== 'string') return null
    patch.powerKind = input.powerKind
  }
  if (input.grade !== undefined) {
    if (typeof input.grade !== 'string') return null
    patch.grade = input.grade
  }
  if (input.rank !== undefined) {
    if (!isNonNegativeInt(input.rank)) return null
    patch.rank = input.rank
  }
  if (input.body !== undefined) {
    if (!isTextWithinLimit(input.body)) return null
    patch.body = input.body
  }
  if (input.bodyJson !== undefined) {
    if (!isTextWithinLimit(input.bodyJson)) return null
    patch.bodyJson = input.bodyJson
  }

  const aliases = readStringArray(input.aliases)
  if (aliases === null) return null
  if (aliases !== undefined) patch.aliases = aliases
  const tags = readStringArray(input.tags)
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

/**
 * 统一设定库 IPC：通道前缀 `worldEntity:`。
 *
 * 主表：
 * - worldEntity:list              (bookId, type?, subtypeId?) → WorldEntityRow[]
 * - worldEntity:get               (id)                     → WorldEntityDetail | null
 * - worldEntity:create            (input)                  → WorldEntityDetail | null
 * - worldEntity:update            (id, patch)              → WorldEntityDetail | null
 * - worldEntity:delete            (id)                     → boolean（软删）
 * 附属：
 * - worldEntity:listAliases       (id)                     → WorldAliasRow[]
 * - worldEntity:setAliases        (id, aliases)            → boolean
 * - worldEntity:getText           (id)                     → WorldTextContent
 * - worldEntity:saveText          (id, body, bodyJson?)    → boolean
 * - worldEntity:listTags          (bookId)                 → WorldTagRow[]
 * - worldEntity:setTags           (id, names)              → string[] | null
 * 通用引用（第 7 批拆至 `ipc/worldRefs.ts`；关系类型取语义码字典）：
 * - worldEntity:listRefs          (id, semanticCode?)       → WorldRefRow[]（出边）
 * - worldEntity:listIncomingRefs  (id, semanticCode?)       → WorldRefRow[]（入边）
 * - worldEntity:listSemanticCodes ()                        → WorldSemanticCodeRow[]
 * - worldEntity:addRef            (input)                   → WorldRefRow | null
 * - worldEntity:updateRef         (id, patch)               → WorldRefRow | null
 * - worldEntity:removeRef         (id)                      → boolean
 * 境界体系（只读列表 + 写通道见 `worldPowers.ts`）：
 * - worldEntity:listPowerSystems  (bookId)                 → WorldPowerSystemRow[]
 * 登场位置（实体卡关联展示，数据层见 `match/entityAppearances.ts`）：
 * - worldEntity:appearances       (bookId)                 → EntityAppearances（首次 + 最后）
 */
export function registerWorldEntitiesIpc(): void {
  ipcMain.handle(
    'worldEntity:list',
    (_event, bookId: unknown, type: unknown, subtypeId: unknown) => {
      if (typeof bookId !== 'string') return []
      if (type !== undefined && !isEntityType(type)) return []
      if (subtypeId !== undefined && !isPositiveInt(subtypeId)) return []
      return listWorldEntities(bookId, type, subtypeId)
    }
  )

  ipcMain.handle('worldEntity:get', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return null
    return getWorldEntity(id)
  })

  ipcMain.handle('worldEntity:create', (_event, input: unknown) => {
    const parsed = parseCreateInput(input)
    if (!parsed) {
      log.warn('worldEntity:create 入参非法')
      return null
    }
    // 类别必填：世界观 / 角色 / 物品 / 势力必须由界面显式选择；境界体系不显示选择器，
    // 缺省时自动补默认预设分类（"境界体系"），任何类型都不接受 null。
    if (parsed.subtypeId === undefined || parsed.subtypeId === null) {
      const fallbackId = resolveDefaultSubtypeId(parsed.bookId, parsed.entityType)
      if (fallbackId !== null) parsed.subtypeId = fallbackId
    }
    // 子类校验：分类必须存在、未软删，且 book_id / entity_type 与实体一致（不满足返回 null）。
    const subtype = resolveEntitySubtype(parsed.bookId, parsed.entityType, parsed.subtypeId ?? null)
    if (!subtype) {
      log.warn('worldEntity:create 子类非法', {
        bookId: parsed.bookId,
        entityType: parsed.entityType,
        subtypeId: parsed.subtypeId
      })
      return null
    }
    if (!validateSubtypeFields(parsed.entityType, subtype, parsed)) {
      log.warn('worldEntity:create 子类字段非法', { bookId: parsed.bookId })
      return null
    }
    return runWrite('worldEntity:create', { bookId: parsed.bookId }, () =>
      createWorldEntity(parsed)
    )
  })

  ipcMain.handle('worldEntity:update', (_event, id: unknown, patch: unknown) => {
    if (!isPositiveInt(id)) return null
    const parsed = parseUpdatePatch(patch)
    if (!parsed) {
      log.warn('worldEntity:update 入参非法', { id })
      return null
    }
    // 子类字段需按「实体类型 + 生效子类（补丁新子类优先）」复核白名单：
    // 世界观六类 / 物品功法六类 / 势力六类 / 自定义（world_custom 动态键值）。
    const hasSubtypeFields =
      parsed.worldviewFields !== undefined ||
      parsed.itemFields !== undefined ||
      parsed.factionFields !== undefined ||
      parsed.customFields !== undefined
    const existing = getWorldEntity(id)
    if (!existing) {
      log.warn('worldEntity:update 入参非法', { id })
      return null
    }
    let effectiveSubtype: WorldEntitySubtypeRef = {
      subtypeId: existing.subtypeId,
      presetKey: existing.presetKey
    }
    if (parsed.subtypeId !== undefined) {
      // 显式传 null（清空类别）一律非法；指定分类时必须存在、未软删且归属本书 / 本类型。
      const resolved = resolveEntitySubtype(existing.bookId, existing.entityType, parsed.subtypeId)
      if (!resolved) {
        log.warn('worldEntity:update 子类非法', { id, subtypeId: parsed.subtypeId })
        return null
      }
      effectiveSubtype = resolved
    } else if (existing.subtypeId === null) {
      // 历史未分类数据：境界体系在任意更新时自动补默认预设分类；
      // 其他类型保持原样（历史数据仍可编辑，界面要求用户显式选择类别）。
      const fallbackId = resolveDefaultSubtypeId(existing.bookId, existing.entityType)
      const resolved =
        fallbackId === null
          ? null
          : resolveEntitySubtype(existing.bookId, existing.entityType, fallbackId)
      if (fallbackId !== null && resolved) {
        parsed.subtypeId = fallbackId
        effectiveSubtype = resolved
      }
    }
    if (hasSubtypeFields && !validateSubtypeFields(existing.entityType, effectiveSubtype, parsed)) {
      log.warn('worldEntity:update 子类字段非法', { id })
      return null
    }
    return runWrite('worldEntity:update', { id }, () => updateWorldEntity(id, parsed))
  })

  ipcMain.handle('worldEntity:delete', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('worldEntity:delete', { id }, () => deleteWorldEntity(id))
  })

  ipcMain.handle('worldEntity:listAliases', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return []
    return listWorldAliases(id)
  })

  ipcMain.handle('worldEntity:setAliases', (_event, id: unknown, aliases: unknown) => {
    if (!isPositiveInt(id)) return false
    const parsed = readStringArray(aliases)
    if (parsed === undefined || parsed === null) return false
    return runWrite('worldEntity:setAliases', { id }, () => setWorldAliases(id, parsed))
  })

  ipcMain.handle('worldEntity:getText', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return { body: '', bodyJson: '' }
    return getWorldText(id)
  })

  ipcMain.handle(
    'worldEntity:saveText',
    (_event, id: unknown, body: unknown, bodyJson: unknown) => {
      if (!isPositiveInt(id) || !isTextWithinLimit(body)) return false
      if (bodyJson !== undefined && !isTextWithinLimit(bodyJson)) return false
      // 未传 `bodyJson` 时交由数据层由 `body` 派生，不再默认写空串清空富文本真源。
      return runWrite('worldEntity:saveText', { id }, () =>
        saveWorldText(id, body, bodyJson as string | undefined)
      )
    }
  )

  ipcMain.handle('worldEntity:listTags', (_event, bookId: unknown) => {
    if (typeof bookId !== 'string') return []
    return listWorldTags(bookId)
  })

  ipcMain.handle('worldEntity:setTags', (_event, id: unknown, names: unknown) => {
    if (!isPositiveInt(id)) return null
    const parsed = readStringArray(names)
    if (parsed === undefined || parsed === null) return null
    return runWrite('worldEntity:setTags', { id }, () => setWorldTags(id, parsed))
  })

  ipcMain.handle('worldEntity:listPowerSystems', (_event, bookId: unknown) => {
    if (typeof bookId !== 'string') return []
    return listPowerSystems(bookId)
  })

  // 实体登场位置：按阅读序扫描章节正文（只读、按书缓存），一次返回首次 + 最后；
  // 失败不抛给渲染层，回空对象（渲染层归一化为空映射）。
  ipcMain.handle('worldEntity:appearances', async (_event, bookId: unknown) => {
    if (typeof bookId !== 'string' || bookId === '') return {}
    try {
      return await getEntityAppearances(bookId)
    } catch (error) {
      log.error('worldEntity:appearances 失败', { bookId, error })
      return {}
    }
  })

  // 通用引用通道（出 / 入边、语义码字典、增 / 改 / 删）独立成文件，避免本文件超过 500 行。
  registerWorldRefsIpc()
  // 境界体系写通道（体系信息）独立成文件，避免本文件超过 500 行。
  registerWorldPowersIpc()
}
