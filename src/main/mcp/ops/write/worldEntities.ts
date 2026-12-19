import { isValidRichTextJson } from '../../../database/richText'
import {
  createWorldEntity,
  deleteWorldEntity,
  getWorldEntity,
  updateWorldEntity
} from '../../../database/worldEntities'
import {
  prepareCreateWorldEntity,
  prepareUpdateWorldEntity
} from '../../../services/worldEntityWriteService'
import { RICH_TEXT_JSON_MAX_CHARS } from '../../../../shared/wordCount'
import type { WorldWriteOp } from '../../../../shared/mcp/ops/world'
import { BridgeOpError } from '../../errors'
import { requireBookExists, requireBookId, requireParams, requirePositiveInt } from '../shared'
import type { OpHandler } from '../types'

/** world 实体子模块写操作名联合。 */
export type WorldEntityWriteOp = Extract<
  WorldWriteOp,
  'create_world_entity' | 'update_world_entity' | 'delete_world_entity'
>

/** 创建 / 更新可透传的可选字段（字段级与子类字段校验由 `prepare*` 完成）。 */
const ENTITY_OPTIONAL_FIELDS = [
  'subtypeId',
  'body',
  'aliases',
  'tags',
  'bodyJson',
  'gender',
  'characterBirths',
  'worldviewFields',
  'itemFields',
  'factionFields',
  'customFields'
] as const

/** MCP 严格校验富文本 JSON：字符串、合法 JSON 且不超过 `RICH_TEXT_JSON_MAX_CHARS`。 */
function assertBodyJson(value: unknown): void {
  if (value === undefined) return
  if (
    typeof value !== 'string' ||
    value.length > RICH_TEXT_JSON_MAX_CHARS ||
    !isValidRichTextJson(value)
  ) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 bodyJson 须为合法 JSON 字符串且不超过 ${RICH_TEXT_JSON_MAX_CHARS} 字符`
    )
  }
}

function opCreateWorldEntity(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  requireBookExists(bookId)
  assertBodyJson(raw.bodyJson)
  const input: Record<string, unknown> = {
    bookId,
    entityType: raw.entityType,
    name: raw.name
  }
  for (const key of ENTITY_OPTIONAL_FIELDS) {
    if (raw[key] !== undefined) input[key] = raw[key]
  }
  const parsed = prepareCreateWorldEntity(input)
  if (!parsed) throw new BridgeOpError('INVALID_PARAMS', '创建设定实体参数非法')
  return createWorldEntity(parsed)
}

function opUpdateWorldEntity(params: unknown): unknown {
  const raw = requireParams(params)
  const id = requirePositiveInt(raw.id, 'id')
  const existing = getWorldEntity(id)
  if (!existing) throw new BridgeOpError('NOT_FOUND', '设定实体不存在')
  const patchInput: Record<string, unknown> = {}
  if (raw.name !== undefined) patchInput.name = raw.name
  for (const key of ENTITY_OPTIONAL_FIELDS) {
    if (raw[key] !== undefined) patchInput[key] = raw[key]
  }
  if (Object.keys(patchInput).length === 0) {
    throw new BridgeOpError('INVALID_PARAMS', '至少提供一项要更新的字段')
  }
  assertBodyJson(raw.bodyJson)
  const parsed = prepareUpdateWorldEntity(id, patchInput)
  if (!parsed) throw new BridgeOpError('INVALID_PARAMS', '更新设定实体参数非法')
  const updated = updateWorldEntity(id, parsed)
  if (!updated) throw new BridgeOpError('NOT_FOUND', '设定实体不存在')
  return updated
}

function opDeleteWorldEntity(params: unknown): unknown {
  const id = requirePositiveInt(requireParams(params).id, 'id')
  const existing = getWorldEntity(id)
  if (!existing) throw new BridgeOpError('NOT_FOUND', '设定实体不存在或已删除')
  const deleted = deleteWorldEntity(id)
  if (!deleted) throw new BridgeOpError('NOT_FOUND', '设定实体不存在或已删除')
  return { ok: true }
}

/** world 实体写操作处理表。 */
export const WORLD_ENTITY_WRITE_HANDLERS: Record<WorldEntityWriteOp, OpHandler> = {
  create_world_entity: opCreateWorldEntity,
  update_world_entity: opUpdateWorldEntity,
  delete_world_entity: opDeleteWorldEntity
}
