import { getDb } from '../../../database'
import {
  WORLD_ENTITY_TYPES,
  getWorldEntity,
  listWorldEntities,
  listWorldTags,
  type WorldEntityType
} from '../../../database/worldEntities'
import { listWorldSubtypes } from '../../../database/worldSubtypes'
import {
  listRefsByBook,
  listSemanticCodes,
  listWorldRefs,
  listWorldRefsTo
} from '../../../database/worldRefs'
import { getEntityAppearances } from '../../../match/entityAppearances'
import { isSemanticCode } from '../../../validation/worldRefInput'
import type { BridgeWorldRelationDirection, WorldReadOp } from '../../../../shared/mcp/ops/world'
import { BridgeOpError } from '../../errors'
import {
  optionalPositiveInt,
  requireBookExists,
  requireBookId,
  requireParams,
  requirePositiveInt
} from '../shared'
import type { OpHandler } from '../types'

function optionalEntityType(value: unknown): WorldEntityType | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !WORLD_ENTITY_TYPES.includes(value as WorldEntityType)) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 entityType 须为 ${WORLD_ENTITY_TYPES.join(' / ')} 之一`
    )
  }
  return value as WorldEntityType
}

function opListWorldEntities(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  const entityType = optionalEntityType(raw.entityType)
  const subtypeId = optionalPositiveInt(raw.subtypeId, 'subtypeId')
  return listWorldEntities(bookId, entityType, subtypeId)
}

function opGetWorldEntity(params: unknown): unknown {
  const raw = requireParams(params)
  const id = requirePositiveInt(raw.id, 'id')
  const entity = getWorldEntity(id)
  if (!entity) throw new BridgeOpError('NOT_FOUND', '设定实体不存在')
  return entity
}

function opListWorldSubtypes(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  const entityType = optionalEntityType(raw.entityType)
  return listWorldSubtypes(bookId, entityType)
}

function opListWorldEntityTags(params: unknown): unknown {
  const bookId = requireBookId(requireParams(params))
  requireBookExists(bookId)
  return listWorldTags(bookId)
}

async function opListWorldEntityAppearances(params: unknown): Promise<unknown> {
  const bookId = requireBookId(requireParams(params))
  requireBookExists(bookId)
  return getEntityAppearances(bookId)
}

function optionalRelationDirection(value: unknown): BridgeWorldRelationDirection {
  if (value === undefined) return 'both'
  if (value === 'out' || value === 'in' || value === 'both') return value
  throw new BridgeOpError('INVALID_PARAMS', "参数 direction 须为 'out'、'in' 或 'both'")
}

function optionalSemanticCode(value: unknown): string | undefined {
  if (value === undefined) return undefined
  if (!isSemanticCode(value)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 semanticCode 须为合法关系语义码')
  }
  return value
}

function opListWorldEntityRelations(params: unknown): unknown {
  const raw = requireParams(params)
  const id = requirePositiveInt(raw.id, 'id')
  const direction = optionalRelationDirection(raw.direction)
  const semanticCode = optionalSemanticCode(raw.semanticCode)
  const entity = getWorldEntity(id)
  if (!entity) throw new BridgeOpError('NOT_FOUND', '设定实体不存在或已删除')
  return {
    outgoing: direction === 'in' ? [] : listWorldRefs(id, semanticCode),
    incoming: direction === 'out' ? [] : listWorldRefsTo(id, semanticCode)
  }
}

function optionalRelationCodes(value: unknown): string[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 codes 须为合法关系语义码数组')
  }
  for (const item of value) {
    if (!isSemanticCode(item)) {
      throw new BridgeOpError('INVALID_PARAMS', '参数 codes 项须为合法关系语义码')
    }
  }
  return value as string[]
}

function opListBookRelations(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  const codes = optionalRelationCodes(raw.codes)
  requireBookExists(bookId)
  return listRefsByBook(getDb(), bookId, codes)
}

function opListWorldRelationCodes(params: unknown): unknown {
  requireParams(params)
  return listSemanticCodes()
}

/** world 域只读操作处理表。 */
export const WORLD_READ_HANDLERS: Record<WorldReadOp, OpHandler> = {
  list_world_entities: opListWorldEntities,
  get_world_entity: opGetWorldEntity,
  list_world_subtypes: opListWorldSubtypes,
  list_world_entity_tags: opListWorldEntityTags,
  list_world_entity_appearances: opListWorldEntityAppearances,
  list_world_entity_relations: opListWorldEntityRelations,
  list_book_relations: opListBookRelations,
  list_world_relation_codes: opListWorldRelationCodes
}
