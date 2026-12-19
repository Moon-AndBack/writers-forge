import {
  createWorldSubtype,
  deleteWorldSubtype,
  ensurePresetSubtypes,
  getWorldSubtype,
  updateWorldSubtype
} from '../../../database/worldSubtypes'
import { parseCreateInput, parseUpdatePatch } from '../../../validation/worldSubtypeInput'
import type { WorldWriteOp } from '../../../../shared/mcp/ops/world'
import { BridgeOpError } from '../../errors'
import {
  isSqliteConstraintError,
  requireBookExists,
  requireBookId,
  requireParams,
  requirePositiveInt
} from '../shared'
import type { OpHandler } from '../types'

/** world 子类分类子模块写操作名联合。 */
export type WorldSubtypeWriteOp = Extract<
  WorldWriteOp,
  'create_world_subtype' | 'update_world_subtype' | 'delete_world_subtype' | 'ensure_world_subtypes'
>

function opCreateWorldSubtype(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  const candidate: Record<string, unknown> = {
    bookId,
    entityType: raw.entityType,
    name: raw.name
  }
  if (raw.sortOrder !== undefined) candidate.sortOrder = raw.sortOrder
  const parsed = parseCreateInput(candidate)
  if (!parsed) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      '创建子类分类参数非法（entityType 须为五类之一、name 去空白后非空、sortOrder 非负整数）'
    )
  }
  requireBookExists(bookId)
  try {
    return createWorldSubtype(parsed)
  } catch (error) {
    if (isSqliteConstraintError(error)) {
      throw new BridgeOpError('CONFLICT', '同书同类型下已存在同名子类分类')
    }
    throw error
  }
}

function opUpdateWorldSubtype(params: unknown): unknown {
  const raw = requireParams(params)
  const id = requirePositiveInt(raw.id, 'id')
  if (raw.presetKey !== undefined) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 presetKey 不可修改')
  }
  const candidate: Record<string, unknown> = {}
  if (raw.name !== undefined) candidate.name = raw.name
  if (raw.sortOrder !== undefined) candidate.sortOrder = raw.sortOrder
  if (Object.keys(candidate).length === 0) {
    throw new BridgeOpError('INVALID_PARAMS', '至少提供一项要更新的字段')
  }
  const parsed = parseUpdatePatch(candidate)
  if (!parsed) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      '更新子类分类参数非法（name 去空白后非空、sortOrder 非负整数）'
    )
  }
  const existing = getWorldSubtype(id)
  if (!existing) throw new BridgeOpError('NOT_FOUND', '子类分类不存在')
  if (existing.isCustom !== 1) {
    throw new BridgeOpError('CONFLICT', '预设子类分类不可修改')
  }
  try {
    const updated = updateWorldSubtype(id, parsed)
    if (!updated) {
      if (!getWorldSubtype(id)) throw new BridgeOpError('NOT_FOUND', '子类分类不存在')
      throw new BridgeOpError('CONFLICT', '子类分类更新失败')
    }
    return updated
  } catch (error) {
    if (error instanceof BridgeOpError) throw error
    if (isSqliteConstraintError(error)) {
      throw new BridgeOpError('CONFLICT', '同书同类型下已存在同名子类分类')
    }
    throw error
  }
}

function opDeleteWorldSubtype(params: unknown): unknown {
  const id = requirePositiveInt(requireParams(params).id, 'id')
  const result = deleteWorldSubtype(id)
  if (result.ok) return { ok: true }
  if (result.reason === 'notFound') {
    throw new BridgeOpError('NOT_FOUND', '子类分类不存在')
  }
  if (result.reason === 'notCustom') {
    throw new BridgeOpError('CONFLICT', '预设子类分类不可删除')
  }
  throw new BridgeOpError('CONFLICT', `子类分类被 ${result.usageCount} 个实体占用，无法删除`)
}

function opEnsureWorldSubtypes(params: unknown): unknown {
  const bookId = requireBookId(requireParams(params))
  requireBookExists(bookId)
  const created = ensurePresetSubtypes(bookId)
  return { created }
}

/** world 子类分类写操作处理表。 */
export const WORLD_SUBTYPE_WRITE_HANDLERS: Record<WorldSubtypeWriteOp, OpHandler> = {
  create_world_subtype: opCreateWorldSubtype,
  update_world_subtype: opUpdateWorldSubtype,
  delete_world_subtype: opDeleteWorldSubtype,
  ensure_world_subtypes: opEnsureWorldSubtypes
}
