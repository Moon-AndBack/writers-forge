import { WORLD_ENTITY_TYPES } from '../database/worldEntityTypes'
import type { WorldEntityType } from '../database/worldEntityTypes'
import type { CreateWorldSubtypeInput, UpdateWorldSubtypePatch } from '../database/worldSubtypes'

/**
 * 设定库子类分类入参解析（自 `ipc/worldSubtypes.ts` 抽取，IPC 与 MCP 写操作共用）。
 *
 * 保持 IPC 既有口径不变：创建强制 `isCustom = 1` / `presetKey = ''`；
 * 更新只接受 `name`（trim 后非空）与 `sortOrder`（非负整数），传入 `presetKey` 一律拒绝。
 */

/** 判断是否为普通对象（用于校验入参）。 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 正整数（子类 id）。 */
export function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

/** 非负整数（排序）。 */
export function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

/** 实体类型白名单（五类）。 */
export function isWorldEntityType(value: unknown): value is WorldEntityType {
  return typeof value === 'string' && WORLD_ENTITY_TYPES.includes(value as WorldEntityType)
}

/** 解析创建入参；必填缺失或字段非法返回 null。用户创建强制为自定义分类（不信任调用方）。 */
export function parseCreateInput(input: unknown): CreateWorldSubtypeInput | null {
  if (!isRecord(input)) return null
  if (typeof input.bookId !== 'string' || input.bookId.trim() === '') return null
  if (!isWorldEntityType(input.entityType)) return null
  if (typeof input.name !== 'string' || input.name.trim() === '') return null

  const parsed: CreateWorldSubtypeInput = {
    bookId: input.bookId,
    entityType: input.entityType,
    name: input.name.trim(),
    isCustom: 1,
    presetKey: ''
  }
  if (input.sortOrder !== undefined) {
    if (!isNonNegativeInt(input.sortOrder)) return null
    parsed.sortOrder = input.sortOrder
  }
  return parsed
}

/** 解析更新补丁；字段非法、尝试修改路由键或补丁为空返回 null。 */
export function parseUpdatePatch(input: unknown): UpdateWorldSubtypePatch | null {
  if (!isRecord(input)) return null
  const patch: UpdateWorldSubtypePatch = {}

  if (input.name !== undefined) {
    if (typeof input.name !== 'string' || input.name.trim() === '') return null
    patch.name = input.name.trim()
  }
  if (input.sortOrder !== undefined) {
    if (!isNonNegativeInt(input.sortOrder)) return null
    patch.sortOrder = input.sortOrder
  }
  if (input.presetKey !== undefined) return null

  return Object.keys(patch).length > 0 ? patch : null
}
