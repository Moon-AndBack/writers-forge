import { logger } from '../logger'
import {
  BOOK_CHANNELS,
  BOOK_LENGTHS,
  BOOK_STATUSES,
  type BookChannel,
  type BookLength,
  type BookStatus,
  type CreateBookInput,
  type UpdateBookPatch
} from '../database/books'
import { listCategories } from '../database/categories'
import { COVER_COLORS } from '../../shared/coverColors'

/**
 * 书籍域入参校验（自 `ipc/books.ts` 抽取，IPC 与 MCP 写操作共用）。
 *
 * `parseCreateInput` / `parseUpdatePatch` 保持 IPC 既有宽容口径不变（如 `intro` 非字符串忽略、
 * `coverChar` / `coverColor` 只校验为字符串）；MCP 层在其上另做收紧校验。
 * `sanitizeCategories` 需读取分类父子关系做去重与主-子互斥清洗。
 */

/** 书籍域日志 scope（与 ipc/books.ts 对齐）。 */
const log = logger.scope('books')

/** 创建 / 更新补丁中可出现的字段分组。 */
const STRING_KEYS = ['title', 'intro', 'coverChar', 'coverColor'] as const
const NUMERIC_KEYS = ['words', 'chapters', 'progress'] as const

/** 书籍 id 允许字符集与长度上限（兼容 UUID / 旧版 slug，长度与 `ipc/aiValidate.ts` 对齐）。 */
const BOOK_ID_PATTERN = /^[A-Za-z0-9._:-]+$/
export const MAX_BOOK_ID_CHARS = 200

/** 创建入参文本长度上限（字符数）：书名 / 简介超限整包拒绝。 */
export const MAX_TITLE_CHARS = 200
export const MAX_INTRO_CHARS = 5_000

/** 封面字符长度上限（MCP 收紧口径；IPC 仍只要求字符串）。 */
export const MAX_COVER_CHAR_CHARS = 16

/** 判断是否为普通对象（用于校验入参）。 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 是否为非负安全整数（words / chapters / progress 等历史数值字段）。 */
function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

/**
 * 兜底清洗分类 ID 集合：去重 → 主-子互斥（集合含某一级 id 时剔除其全部二级 id）。
 *
 * 父子关系以 `categories.parent_id` 为准，避免「同主混形态」：两处同时出现时保留主分类、
 * 去掉子分类。仅做减法，不新增 id；返回新数组并保持首次出现顺序。
 */
export function sanitizeCategories(ids: number[]): number[] {
  const unique = Array.from(new Set(ids))
  if (unique.length < 2) return unique

  const childrenOf = new Map<number, number[]>()
  for (const row of listCategories()) {
    if (row.parentId === null) continue
    const bucket = childrenOf.get(row.parentId)
    if (bucket) bucket.push(row.id)
    else childrenOf.set(row.parentId, [row.id])
  }
  if (childrenOf.size === 0) return unique

  const dropped = new Set<number>()
  for (const id of unique) {
    for (const child of childrenOf.get(id) ?? []) dropped.add(child)
  }
  return dropped.size === 0 ? unique : unique.filter((id) => !dropped.has(id))
}

/** 校验可选分类 ID 数组：合法返回清洗后的 number[]，非法返回 null，未提供返回 undefined。 */
function readCategories(value: unknown): number[] | null | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) return null
  if (!value.every((item) => Number.isInteger(item) && (item as number) > 0)) return null
  const normalized = sanitizeCategories(value as number[])
  if (normalized.length !== value.length) {
    log.warn('books:categories 入参已兜底清洗', { input: value, normalized })
  }
  return normalized
}

/** 校验状态是否落在六态白名单内（白名单真源 `database/books.ts`）。 */
export function isBookStatus(value: unknown): value is BookStatus {
  return typeof value === 'string' && BOOK_STATUSES.includes(value as BookStatus)
}

/** 校验封面色是否命中 `COVER_COLORS` 8 个预设 key 之一（MCP 收紧口径）。 */
export function isCoverColorKey(value: unknown): value is string {
  return typeof value === 'string' && COVER_COLORS.some((option) => option.key === value)
}

/**
 * 校验可选枚举字段（频道 / 篇幅）：
 * - 未提供 → `{ ok: true, provided: false }`；
 * - 显式 `null`（清空）→ `{ ok: true, provided: true, value: null }`；
 * - 合法枚举值 → `{ ok: true, provided: true, value }`；
 * - 其余（含非字符串 / 不在白名单）→ `{ ok: false }`。
 */
function readEnum<T extends string>(
  value: unknown,
  allowed: readonly T[]
): { ok: boolean; provided: boolean; value: T | null } {
  if (value === undefined) return { ok: true, provided: false, value: null }
  if (value === null) return { ok: true, provided: true, value: null }
  if (typeof value === 'string' && allowed.includes(value as T)) {
    return { ok: true, provided: true, value: value as T }
  }
  return { ok: false, provided: true, value: null }
}

/** 解析创建入参；标题缺失 / 字段类型或取值非法时返回 null。 */
export function parseCreateInput(input: unknown): CreateBookInput | null {
  if (!isRecord(input)) return null
  if (
    typeof input.title !== 'string' ||
    input.title.length > MAX_TITLE_CHARS ||
    input.title.trim() === ''
  ) {
    return null
  }

  const categories = readCategories(input.categories)
  if (categories === null) return null

  const channel = readEnum<BookChannel>(input.channel, BOOK_CHANNELS)
  if (!channel.ok) return null
  const lengthType = readEnum<BookLength>(input.lengthType, BOOK_LENGTHS)
  if (!lengthType.ok) return null

  const patch: CreateBookInput = { title: input.title }
  if (input.id !== undefined) {
    if (
      typeof input.id !== 'string' ||
      input.id.length > MAX_BOOK_ID_CHARS ||
      !BOOK_ID_PATTERN.test(input.id)
    ) {
      return null
    }
    patch.id = input.id
  }
  if (typeof input.intro === 'string') {
    if (input.intro.length > MAX_INTRO_CHARS) return null
    patch.intro = input.intro
  }
  if (categories !== undefined) patch.categories = categories
  if (input.status !== undefined) {
    if (!isBookStatus(input.status)) return null
    patch.status = input.status
  }
  if (channel.provided) patch.channel = channel.value
  if (lengthType.provided) patch.lengthType = lengthType.value
  if (typeof input.coverChar === 'string') patch.coverChar = input.coverChar
  if (typeof input.coverColor === 'string') patch.coverColor = input.coverColor

  for (const key of NUMERIC_KEYS) {
    const value = input[key]
    if (value === undefined) continue
    if (!isNonNegativeInt(value)) return null
    patch[key] = value
  }
  return patch
}

/** 解析更新补丁；字段类型非法时返回 null，无任何可更新字段时返回 null。 */
export function parseUpdatePatch(input: unknown): UpdateBookPatch | null {
  if (!isRecord(input)) return null

  const categories = readCategories(input.categories)
  if (categories === null) return null

  const channel = readEnum<BookChannel>(input.channel, BOOK_CHANNELS)
  if (!channel.ok) return null
  const lengthType = readEnum<BookLength>(input.lengthType, BOOK_LENGTHS)
  if (!lengthType.ok) return null

  const patch: UpdateBookPatch = {}
  for (const key of STRING_KEYS) {
    const value = input[key]
    if (value === undefined) continue
    if (typeof value !== 'string') return null
    patch[key] = value
  }
  if (input.status !== undefined) {
    if (!isBookStatus(input.status)) return null
    patch.status = input.status
  }
  if (channel.provided) patch.channel = channel.value
  if (lengthType.provided) patch.lengthType = lengthType.value
  for (const key of NUMERIC_KEYS) {
    const value = input[key]
    if (value === undefined) continue
    if (typeof value !== 'number' || !Number.isFinite(value)) return null
    patch[key] = value
  }
  if (categories !== undefined) patch.categories = categories

  return Object.keys(patch).length > 0 ? patch : null
}
