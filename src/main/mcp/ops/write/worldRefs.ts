import {
  addWorldRef,
  getWorldEntity,
  getWorldRef,
  removeWorldRef,
  updateWorldRef,
  type WorldRefRow
} from '../../../database/worldEntities'
import { isSemanticCode, parseRefInput, parseRefPatch } from '../../../validation/worldRefInput'
import { isCharacterRelationCode } from '../../../../shared/worldRelationCodes'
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

/** world 关系子模块写操作名联合。 */
export type WorldRelationWriteOp = Extract<
  WorldWriteOp,
  'add_world_relation' | 'update_world_relation' | 'remove_world_relation'
>

const ADD_RELATION_FIELDS = ['role', 'note', 'sortOrder', 'validFrom', 'validTo'] as const
const UPDATE_RELATION_FIELDS = [
  'semanticCode',
  'role',
  'note',
  'sortOrder',
  'validFrom',
  'validTo'
] as const

function assertKnownSemanticCode(value: unknown): asserts value is string {
  if (!isSemanticCode(value)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 semanticCode 须为合法关系语义码')
  }
}

function opAddWorldRelation(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  assertKnownSemanticCode(raw.semanticCode)
  const candidate: Record<string, unknown> = {
    bookId,
    fromId: raw.fromId,
    toId: raw.toId,
    semanticCode: raw.semanticCode
  }
  for (const key of ADD_RELATION_FIELDS) {
    if (raw[key] !== undefined) candidate[key] = raw[key]
  }
  const parsed = parseRefInput(candidate)
  if (!parsed) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      '新增关系参数非法（两端须为正整数且不能相同；role ≤200、note ≤2000、有效期 ≤100 字符或 null、sortOrder 为非负整数）'
    )
  }
  requireBookExists(bookId)
  const from = getWorldEntity(parsed.fromId)
  if (!from) throw new BridgeOpError('NOT_FOUND', '起点设定实体不存在或已删除')
  const to = getWorldEntity(parsed.toId)
  if (!to) throw new BridgeOpError('NOT_FOUND', '终点设定实体不存在或已删除')
  if (from.bookId !== bookId || to.bookId !== bookId) {
    throw new BridgeOpError('INVALID_PARAMS', '两端设定实体须属于指定书籍')
  }
  if (
    isCharacterRelationCode(parsed.semanticCode) &&
    (from.entityType !== 'character' || to.entityType !== 'character')
  ) {
    throw new BridgeOpError('CONFLICT', '人物关系语义码仅适用于角色之间的关联')
  }
  let created: WorldRefRow | null
  try {
    created = addWorldRef(parsed)
  } catch (error) {
    if (isSqliteConstraintError(error)) {
      throw new BridgeOpError(
        'CONFLICT',
        '关系创建冲突：同一对人物已存在关系或端点不满足语义码约束'
      )
    }
    throw error
  }
  if (!created) {
    throw new BridgeOpError(
      'CONFLICT',
      '关系创建失败：语义码与端点类型不匹配、同一对人物已存在关系或实体状态冲突'
    )
  }
  return created
}

function opUpdateWorldRelation(params: unknown): unknown {
  const raw = requireParams(params)
  const relationId = requirePositiveInt(raw.relationId, 'relationId')
  if (raw.semanticCode !== undefined) assertKnownSemanticCode(raw.semanticCode)
  const candidate: Record<string, unknown> = {}
  for (const key of UPDATE_RELATION_FIELDS) {
    if (raw[key] !== undefined) candidate[key] = raw[key]
  }
  if (Object.keys(candidate).length === 0) {
    throw new BridgeOpError('INVALID_PARAMS', '至少提供一项要更新的字段')
  }
  const parsed = parseRefPatch(candidate)
  if (!parsed) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      '更新关系参数非法（role ≤200、note ≤2000、有效期 ≤100 字符或 null、sortOrder 为非负整数）'
    )
  }
  const existing = getWorldRef(relationId)
  if (!existing) throw new BridgeOpError('NOT_FOUND', '设定关系不存在')
  if (parsed.semanticCode !== undefined && isCharacterRelationCode(parsed.semanticCode)) {
    const from = getWorldEntity(existing.fromId)
    const to = getWorldEntity(existing.toId)
    if (!from || !to) throw new BridgeOpError('CONFLICT', '关系端点实体不存在或已删除')
    if (from.entityType !== 'character' || to.entityType !== 'character') {
      throw new BridgeOpError('CONFLICT', '人物关系语义码仅适用于角色之间的关联')
    }
  }
  let updated: WorldRefRow | null
  try {
    updated = updateWorldRef(relationId, parsed)
  } catch (error) {
    if (isSqliteConstraintError(error)) {
      throw new BridgeOpError(
        'CONFLICT',
        '关系更新冲突：同一对人物已存在关系或端点不满足语义码约束'
      )
    }
    throw error
  }
  if (!updated) {
    if (!getWorldRef(relationId)) throw new BridgeOpError('NOT_FOUND', '设定关系不存在')
    throw new BridgeOpError(
      'CONFLICT',
      '关系更新失败：语义码与端点类型不匹配、同一对人物已存在关系或实体状态冲突'
    )
  }
  return updated
}

function opRemoveWorldRelation(params: unknown): unknown {
  const relationId = requirePositiveInt(requireParams(params).relationId, 'relationId')
  const removed = removeWorldRef(relationId)
  if (!removed) throw new BridgeOpError('NOT_FOUND', '设定关系不存在')
  return { ok: true }
}

/** world 关系写操作处理表。 */
export const WORLD_RELATION_WRITE_HANDLERS: Record<WorldRelationWriteOp, OpHandler> = {
  add_world_relation: opAddWorldRelation,
  update_world_relation: opUpdateWorldRelation,
  remove_world_relation: opRemoveWorldRelation
}
