import type { UpdateWorldRefPatch, WorldRefInput } from '../database/worldEntities'
import { HIERARCHY_SEMANTIC_CODE_NAMES } from '../database/worldSemanticCodes'
import { isRecord } from '../ipc/worldSubtypeFields'

/**
 * 设定库通用引用（关系）入参解析（自 `ipc/worldRefs.ts` 抽取，IPC 与 MCP 写操作共用）。
 *
 * IPC 保持既有宽容口径不变（非法一律返回 null / undefined / `[]`）；
 * 语义码是否存在、两端是否同书 / 未软删 / 非自指由数据层复核，
 * MCP handler 在其上另做严格校验与错误码映射。
 */

/** 关系补充说明（role）字符数上限（超限整包拒绝）。 */
export const MAX_REF_ROLE_CHARS = 200

/** 关系备注（note）字符数上限（超限整包拒绝）。 */
export const MAX_REF_NOTE_CHARS = 2_000

/** 关系有效期端点（validFrom / validTo）字符数上限（超限整包拒绝）。 */
export const MAX_REF_VALIDITY_CHARS = 100

/** 合法关系语义码集合（组织 / 通用四码 + 人物关系十四码，真源 `shared/worldRelationCodes.ts`）。 */
export const SEMANTIC_CODE_NAMES: readonly string[] = HIERARCHY_SEMANTIC_CODE_NAMES

/** 是否为合法关系语义码（精确匹配已知集合，不接受空白裁剪后的变体）。 */
export function isSemanticCode(value: unknown): value is string {
  return typeof value === 'string' && SEMANTIC_CODE_NAMES.includes(value)
}

/** 正整数（实体 id / 引用 id）。 */
export function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

/** 非负整数（排序）。 */
export function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

/** 可选非空字符串（语义码）：未提供 → undefined；空串 / 非字符串 → null（非法）。 */
function readSemanticCode(value: unknown): string | null | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.trim() === '') return null
  return value.trim()
}

/** 可选字符串字段：未提供 → undefined；非字符串或超长 → null（非法）。 */
function readOptionalString(value: unknown, maxChars: number): string | null | undefined {
  if (value === undefined) return undefined
  return typeof value === 'string' && value.length <= maxChars ? value : null
}

/** 可选可空字符串（有效期）：未提供 → { ok: true }；`null` / 长度内字符串合法；其余 → { ok: false }。 */
function readOptionalNullableString(
  value: unknown,
  maxChars: number
): { ok: boolean; value?: string | null } {
  if (value === undefined) return { ok: true }
  if (value === null) return { ok: true, value: null }
  if (typeof value === 'string' && value.length <= maxChars) return { ok: true, value }
  return { ok: false }
}

/** 解析新增引用入参；两端 / 书 / 语义码非法返回 null。 */
export function parseRefInput(input: unknown): WorldRefInput | null {
  if (!isRecord(input)) return null
  if (typeof input.bookId !== 'string' || input.bookId.trim() === '') return null
  if (!isPositiveInt(input.fromId) || !isPositiveInt(input.toId)) return null
  if (input.fromId === input.toId) return null

  const semanticCode = readSemanticCode(input.semanticCode)
  if (typeof semanticCode !== 'string') return null

  const parsed: WorldRefInput = {
    bookId: input.bookId,
    fromId: input.fromId,
    toId: input.toId,
    semanticCode
  }
  const role = readOptionalString(input.role, MAX_REF_ROLE_CHARS)
  if (role === null) return null
  if (role !== undefined) parsed.role = role
  const note = readOptionalString(input.note, MAX_REF_NOTE_CHARS)
  if (note === null) return null
  if (note !== undefined) parsed.note = note
  if (input.sortOrder !== undefined) {
    if (!isNonNegativeInt(input.sortOrder)) return null
    parsed.sortOrder = input.sortOrder
  }
  const validFrom = readOptionalNullableString(input.validFrom, MAX_REF_VALIDITY_CHARS)
  if (!validFrom.ok) return null
  if (validFrom.value !== undefined) parsed.validFrom = validFrom.value
  const validTo = readOptionalNullableString(input.validTo, MAX_REF_VALIDITY_CHARS)
  if (!validTo.ok) return null
  if (validTo.value !== undefined) parsed.validTo = validTo.value

  return parsed
}

/** 解析更新补丁；字段非法或补丁为空返回 null。 */
export function parseRefPatch(input: unknown): UpdateWorldRefPatch | null {
  if (!isRecord(input)) return null
  const patch: UpdateWorldRefPatch = {}

  const semanticCode = readSemanticCode(input.semanticCode)
  if (semanticCode === null) return null
  if (semanticCode !== undefined) patch.semanticCode = semanticCode

  const role = readOptionalString(input.role, MAX_REF_ROLE_CHARS)
  if (role === null) return null
  if (role !== undefined) patch.role = role

  const note = readOptionalString(input.note, MAX_REF_NOTE_CHARS)
  if (note === null) return null
  if (note !== undefined) patch.note = note

  if (input.sortOrder !== undefined) {
    if (!isNonNegativeInt(input.sortOrder)) return null
    patch.sortOrder = input.sortOrder
  }

  const validFrom = readOptionalNullableString(input.validFrom, MAX_REF_VALIDITY_CHARS)
  if (!validFrom.ok) return null
  if (validFrom.value !== undefined) patch.validFrom = validFrom.value

  const validTo = readOptionalNullableString(input.validTo, MAX_REF_VALIDITY_CHARS)
  if (!validTo.ok) return null
  if (validTo.value !== undefined) patch.validTo = validTo.value

  return Object.keys(patch).length > 0 ? patch : null
}

/** 可选语义码筛选项：未提供 / 非法 → undefined（不筛选），合法 → 码。 */
export function readFilterCode(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

/** 可选语义码数组筛选项：未提供 → undefined；含非字符串 → null（非法）；空项被丢弃。 */
export function readFilterCodes(value: unknown): string[] | null | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) return null
  const codes: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') return null
    const code = item.trim()
    if (code !== '') codes.push(code)
  }
  return codes
}
