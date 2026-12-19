import { getDb } from './index'
import { WORLD_ENTITY_TYPES } from './worldEntityTypes'
import type { WorldEntityType } from './worldEntityTypes'

/** 旧实体表类型枚举，对应「人物 / 地名 / 武器 / 功法」（仅旧表 CRUD 使用）。 */
export type EntityType = 'character' | 'place' | 'weapon' | 'art'

/** 实体类型可选值，供 IPC 层入参校验。 */
export const ENTITY_TYPES: readonly EntityType[] = ['character', 'place', 'weapon', 'art']

/** 实体列表行：不含别名 / 关系。 */
export interface EntityRow {
  id: number
  bookId: string
  name: string
  type: EntityType
  description: string
  createdAt: string
  updatedAt: string
}

/** 关系行：附带目标实体名，便于详情展示。 */
export interface EntityRelationRow {
  id: number
  entityId: number
  targetId: number
  relation: string
  /** 目标实体名（由 entity_relations JOIN entities 得出）。 */
  targetName: string
  /** 目标实体类型。 */
  targetType: EntityType
}

/** 实体详情：基础行 + 别名 + 关系。 */
export interface EntityDetail extends EntityRow {
  aliases: string[]
  relations: EntityRelationRow[]
}

/** 关系写入入参：源实体由调用上下文决定。 */
export interface EntityRelationInput {
  targetId: number
  relation: string
}

/** 创建实体入参。 */
export interface CreateEntityInput {
  bookId: string
  name: string
  type: EntityType
  description?: string
  aliases?: string[]
  relations?: EntityRelationInput[]
}

/** 更新实体补丁：字段缺省则保持不变；提供 aliases / relations 则整体替换。 */
export interface UpdateEntityPatch {
  name?: string
  type?: EntityType
  description?: string
  aliases?: string[]
  relations?: EntityRelationInput[]
}

/**
 * 匹配入口：一个实体可贡献多条词（name + 别名），同词可被多个实体共用。
 * 数据源为统一设定库主表 `world_entities`，`type` 即 `entity_type` 四大类。
 */
export interface MatchEntry {
  entityId: number
  term: string
  type: WorldEntityType
  /**
   * 子类分类外键（`world_entities.subtype_id`）；`null` = 未分类。
   * 保留字段：下游仍携带，但不再参与配色——胶囊颜色由下方的 `presetKey` 决定。
   */
  subtypeId: number | null
  /**
   * 子类预设路由键（`world_subtypes.preset_key`）；空串 = 自定义分类或未分类。
   * 供胶囊按 21 个预设子类各取独立颜色（自定义分类回落模块色）。
   */
  presetKey: string
}

/**
 * 构建匹配词表：统一设定库主表中每个未软删实体贡献其 name 与全部别名各一条。
 *
 * 匹配链路的数据源为 `world_entities` + `world_aliases`（旧 `entities` /
 * `entity_aliases` 表仅保留给旧 CRUD，不再参与正文匹配）。
 */
export function listMatchEntries(bookId: string): MatchEntry[] {
  const rows = getDb()
    .prepare(
      `SELECT e.id AS entityId, e.entity_type AS type, e.subtype_id AS subtypeId,
              COALESCE(st.preset_key, '') AS presetKey, e.name AS term
       FROM world_entities e
       LEFT JOIN world_subtypes st ON st.id = e.subtype_id
       WHERE e.book_id = ? AND e.deleted_at IS NULL
       UNION ALL
       SELECT e.id AS entityId, e.entity_type AS type, e.subtype_id AS subtypeId,
              COALESCE(st.preset_key, '') AS presetKey, a.alias AS term
       FROM world_aliases a JOIN world_entities e ON e.id = a.entity_id
       LEFT JOIN world_subtypes st ON st.id = e.subtype_id
       WHERE e.book_id = ? AND e.deleted_at IS NULL`
    )
    .all(bookId, bookId) as Array<{
    entityId: number
    type: string
    term: string
    subtypeId: number | null
    presetKey: string
  }>

  return rows
    .filter(
      (row) => row.term.trim() !== '' && WORLD_ENTITY_TYPES.includes(row.type as WorldEntityType)
    )
    .map((row) => ({
      entityId: row.entityId,
      term: row.term,
      type: row.type as WorldEntityType,
      // 分类外键原样透传（别名分支同样取 e.subtype_id，与实体名分支一致）；未分类为 null。
      subtypeId: row.subtypeId,
      // 预设路由键同样按实体所属子类透传；自定义分类 / 未分类为空串。
      presetKey: row.presetKey
    }))
}

/**
 * 书籍实体数据版本号：统一设定库的实体数 / 最大更新时间 / 别名数聚合签名。
 * 任一实体改名、别名替换、软删都会改变签名（写操作统一刷新 `updated_at`），
 * 供匹配器与渲染层段落匹配缓存失效判定。
 */
export function getEntityRevision(bookId: string): string {
  const row = getDb()
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM world_entities
            WHERE book_id = @bookId AND deleted_at IS NULL) AS entityCount,
         (SELECT COALESCE(MAX(updated_at), '') FROM world_entities
            WHERE book_id = @bookId AND deleted_at IS NULL) AS maxUpdated,
         (SELECT COUNT(*) FROM world_aliases a JOIN world_entities e ON e.id = a.entity_id
            WHERE e.book_id = @bookId AND e.deleted_at IS NULL) AS aliasCount`
    )
    .get({ bookId }) as {
    entityCount: number
    maxUpdated: string
    aliasCount: number
  }
  return `${row.entityCount}:${row.maxUpdated}:${row.aliasCount}`
}
