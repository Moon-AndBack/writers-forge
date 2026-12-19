import { getWorldEntity, getWorldRef } from '../../database/worldEntities'
import { getWorldSubtype } from '../../database/worldSubtypes'
import type { WorldWriteOp } from '../../../shared/mcp/ops/world'
import {
  clipText,
  formatCount,
  formatLength,
  formatNumber,
  isRecord,
  type ConfirmDetailBuilder
} from './shared'

/** 读取实体名称 / 类型用于删除确认提示；入参非法或查询失败返回 null（降级为仅 id）。 */
function queryEntity(id: unknown): { name: string; entityType: string } | null {
  if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) return null
  try {
    const entity = getWorldEntity(id)
    return entity ? { name: entity.name, entityType: entity.entityType } : null
  } catch {
    return null
  }
}

/** 读取子类名称 / 类型用于删除确认提示；入参非法或查询失败返回 null。 */
function querySubtype(id: unknown): { name: string; entityType: string } | null {
  if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) return null
  try {
    const subtype = getWorldSubtype(id)
    return subtype ? { name: subtype.name, entityType: subtype.entityType } : null
  } catch {
    return null
  }
}

/** 读取关系端点 / 语义码用于删除确认提示；入参非法或查询失败返回 null。 */
function queryRelation(
  id: unknown
): { fromId: number; toId: number; semanticCode: string | null } | null {
  if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) return null
  try {
    const relation = getWorldRef(id)
    return relation
      ? {
          fromId: relation.fromId,
          toId: relation.toId,
          semanticCode: relation.semanticCode
        }
      : null
  } catch {
    return null
  }
}

/** 字段记录只展示键数量，绝不展示字段值。 */
function formatFieldKeys(value: unknown): string {
  return isRecord(value) ? `${Object.keys(value).length} 键` : '—'
}

/** 长度摘要：字符串显示字符数，未提供显示 —，不展示原文。 */
function formatTextLength(value: unknown): string {
  return typeof value === 'string' ? `${value.length} 字符` : '—'
}

const buildCreateWorldEntity: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    `类型：${clipText(raw.entityType, 32)}`,
    `名称：${clipText(raw.name, 80)}`,
    `正文：${formatLength(raw.body)}`,
    `别名 / 标签：${formatCount(raw.aliases)} / ${formatCount(raw.tags)}`,
    `富文本 JSON：${formatTextLength(raw.bodyJson)}`,
    `性别：${formatTextLength(raw.gender)}`,
    `角色出生年：${formatCount(raw.characterBirths)}`,
    `子类字段：世界观 ${formatFieldKeys(raw.worldviewFields)} / 物品 ${formatFieldKeys(
      raw.itemFields
    )} / 势力 ${formatFieldKeys(raw.factionFields)} / 自定义 ${formatCount(raw.customFields)}`
  )
}

const buildUpdateWorldEntity: ConfirmDetailBuilder = (raw, lines) => {
  const changed: string[] = []
  if (raw.name !== undefined) changed.push(`名称（${clipText(raw.name, 60)}）`)
  if (raw.subtypeId !== undefined) changed.push(`子类（${formatNumber(raw.subtypeId)}）`)
  if (typeof raw.body === 'string') changed.push(`正文（${raw.body.length} 字符）`)
  if (Array.isArray(raw.aliases)) changed.push(`别名（${raw.aliases.length} 条）`)
  if (Array.isArray(raw.tags)) changed.push(`标签（${raw.tags.length} 条）`)
  if (raw.bodyJson !== undefined) changed.push(`富文本 JSON（${formatTextLength(raw.bodyJson)}）`)
  if (raw.gender !== undefined) changed.push(`性别（${formatTextLength(raw.gender)}）`)
  if (raw.characterBirths !== undefined) {
    changed.push(`角色出生年（${formatCount(raw.characterBirths)}）`)
  }
  if (raw.worldviewFields !== undefined) {
    changed.push(`世界观字段（${formatFieldKeys(raw.worldviewFields)}）`)
  }
  if (raw.itemFields !== undefined) changed.push(`物品字段（${formatFieldKeys(raw.itemFields)}）`)
  if (raw.factionFields !== undefined) {
    changed.push(`势力字段（${formatFieldKeys(raw.factionFields)}）`)
  }
  if (raw.customFields !== undefined) {
    changed.push(`自定义字段（${formatCount(raw.customFields)}）`)
  }
  lines.push(
    `实体 id：${formatNumber(raw.id)}`,
    `更新字段：${changed.length > 0 ? changed.join('、') : '—'}`
  )
}

const buildDeleteWorldEntity: ConfirmDetailBuilder = (raw, lines) => {
  const entity = queryEntity(raw.id)
  lines.push(`实体 id：${formatNumber(raw.id)}`)
  if (entity) {
    lines.push(`名称：${clipText(entity.name, 80)}`, `类型：${clipText(entity.entityType, 32)}`)
  } else {
    lines.push('名称 / 类型：—（未查询到实体或查询失败）')
  }
  lines.push('操作：软删设定实体并清理全部关系，当前无回收站/恢复，不可恢复')
}

const buildCreateWorldSubtype: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    `类型：${clipText(raw.entityType, 32)}`,
    `名称：${clipText(raw.name, 80)}`,
    `排序：${raw.sortOrder === undefined ? '默认（0）' : formatNumber(raw.sortOrder)}`,
    '说明：创建用户自定义子类分类（isCustom=1，presetKey 为空串；同名已软删分类会复活）'
  )
}

const buildUpdateWorldSubtype: ConfirmDetailBuilder = (raw, lines) => {
  const changed: string[] = []
  if (raw.name !== undefined) changed.push(`名称（${clipText(raw.name, 60)}）`)
  if (raw.sortOrder !== undefined) changed.push(`排序（${formatNumber(raw.sortOrder)}）`)
  lines.push(
    `子类 id：${formatNumber(raw.id)}`,
    `更新字段：${changed.length > 0 ? changed.join('、') : '—'}`
  )
}

const buildDeleteWorldSubtype: ConfirmDetailBuilder = (raw, lines) => {
  const subtype = querySubtype(raw.id)
  lines.push(`子类 id：${formatNumber(raw.id)}`)
  if (subtype) {
    lines.push(`名称：${clipText(subtype.name, 80)}`, `类型：${clipText(subtype.entityType, 32)}`)
  } else {
    lines.push('名称 / 类型：—（未查询到子类或查询失败）')
  }
  lines.push('操作：软删子类分类（仅自定义且未被实体占用时允许，否则拒绝）')
}

const buildEnsureWorldSubtypes: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    '操作：幂等补齐预设子类分类（已存在的预设不重复创建）'
  )
}

const buildAddWorldRelation: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    `起点实体 id：${formatNumber(raw.fromId)}`,
    `终点实体 id：${formatNumber(raw.toId)}`,
    `语义码：${clipText(raw.semanticCode, 40)}`,
    `补充说明：${formatTextLength(raw.role)}`,
    `备注：${formatTextLength(raw.note)}`,
    `排序：${raw.sortOrder === undefined ? '默认（0）' : formatNumber(raw.sortOrder)}`,
    `有效期：起 ${raw.validFrom === null ? '清空' : formatTextLength(raw.validFrom)} / 止 ${
      raw.validTo === null ? '清空' : formatTextLength(raw.validTo)
    }`
  )
}

const buildUpdateWorldRelation: ConfirmDetailBuilder = (raw, lines) => {
  const changed: string[] = []
  if (raw.semanticCode !== undefined) changed.push(`语义码（${clipText(raw.semanticCode, 40)}）`)
  if (raw.role !== undefined) changed.push(`补充说明（${formatTextLength(raw.role)}）`)
  if (raw.note !== undefined) changed.push(`备注（${formatTextLength(raw.note)}）`)
  if (raw.sortOrder !== undefined) changed.push(`排序（${formatNumber(raw.sortOrder)}）`)
  if (raw.validFrom !== undefined) {
    changed.push(`有效期起（${raw.validFrom === null ? '清空' : formatTextLength(raw.validFrom)}）`)
  }
  if (raw.validTo !== undefined) {
    changed.push(`有效期止（${raw.validTo === null ? '清空' : formatTextLength(raw.validTo)}）`)
  }
  lines.push(
    `关系 id：${formatNumber(raw.relationId)}`,
    `更新字段：${changed.length > 0 ? changed.join('、') : '—'}`
  )
}

const buildRemoveWorldRelation: ConfirmDetailBuilder = (raw, lines) => {
  const relation = queryRelation(raw.relationId)
  lines.push(`关系 id：${formatNumber(raw.relationId)}`)
  if (relation) {
    const code = relation.semanticCode ?? ''
    lines.push(
      `关系：实体 ${relation.fromId} → 实体 ${relation.toId}（语义码：${clipText(code, 40)}）`
    )
  }
  lines.push('操作：永久删除关系，不可恢复')
}

/** world 域写操作确认摘要构建表。 */
export const WORLD_CONFIRM_DETAIL_BUILDERS: Record<WorldWriteOp, ConfirmDetailBuilder> = {
  create_world_entity: buildCreateWorldEntity,
  update_world_entity: buildUpdateWorldEntity,
  delete_world_entity: buildDeleteWorldEntity,
  create_world_subtype: buildCreateWorldSubtype,
  update_world_subtype: buildUpdateWorldSubtype,
  delete_world_subtype: buildDeleteWorldSubtype,
  ensure_world_subtypes: buildEnsureWorldSubtypes,
  add_world_relation: buildAddWorldRelation,
  update_world_relation: buildUpdateWorldRelation,
  remove_world_relation: buildRemoveWorldRelation
}
