import { getDb } from './index'
import {
  isWorldPowerMainType,
  isWorldPowerPlugin,
  isWorldPowerRealmType,
  type WorldPowerPlugin,
  type WorldPowerRealm,
  type WorldPowerStructure
} from '../../shared/powerSystem'

/**
 * 境界体系结构 · 只读路径。
 *
 * 按 `entity_id` 读取 `world_power_structure` + `world_power_realm`：
 * - 实体不存在 / 非 `power_system` / 已软删 → `null`；
 * - 结构行不存在（老库 `power_system` 实体首读、新建未配置）→ `configured: false`，
 *   主类行为空串、境界为空数组，不补写任何行；
 * - 已配置但 JSON 脏数据 → 插件数组降级为空，HTML 渲染仍可打开结构编辑。
 */

interface StructureRow {
  entityId: number
  mainType: string
  pluginsJson: string
  updatedAt: string
}

interface RealmRow {
  id: number
  name: string
  sortOrder: number
  realmType: string
  parentRealmId: number | null
  requirements: string
  cost: string
  uniqueSlot: number
}

/** 解析插件 JSON：只保留已知枚举，重复项去掉；非法串回落空数组。 */
function parsePlugins(raw: string): WorldPowerPlugin[] {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const result: WorldPowerPlugin[] = []
    for (const item of parsed) {
      if (isWorldPowerPlugin(item) && !result.includes(item)) result.push(item)
    }
    return result
  } catch {
    return []
  }
}

/** 数据库行 → 领域行（非法枚举回落默认，避免脏数据击穿类型）。 */
function toRealmRow(row: RealmRow): WorldPowerRealm {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sortOrder,
    realmType: isWorldPowerRealmType(row.realmType) ? row.realmType : 'sequence',
    parentRealmId: row.parentRealmId,
    requirements: row.requirements,
    cost: row.cost,
    uniqueSlot: row.uniqueSlot === 1
  }
}

/**
 * 读取境界体系结构。
 *
 * 未配置返回 `configured: false` 的空结构；实体本身非法时返回 `null`。
 */
export function getWorldPowerStructure(entityId: number): WorldPowerStructure | null {
  const db = getDb()
  const entity = db
    .prepare(
      `SELECT id FROM world_entities
       WHERE id = ? AND entity_type = 'power_system' AND deleted_at IS NULL`
    )
    .get(entityId)
  if (!entity) return null

  const structure = db
    .prepare(
      `SELECT entity_id AS entityId, main_type AS mainType,
              plugins_json AS pluginsJson, updated_at AS updatedAt
       FROM world_power_structure WHERE entity_id = ?`
    )
    .get(entityId) as StructureRow | undefined

  if (!structure) {
    return {
      entityId,
      configured: false,
      mainType: '',
      plugins: [],
      realms: [],
      updatedAt: ''
    }
  }

  const realmRows = db
    .prepare(
      `SELECT id, name, sort_order AS sortOrder, realm_type AS realmType,
              parent_realm_id AS parentRealmId, requirements, cost,
              unique_slot AS uniqueSlot
       FROM world_power_realm
       WHERE entity_id = ?
       ORDER BY sort_order, id`
    )
    .all(entityId) as RealmRow[]

  return {
    entityId,
    configured: true,
    mainType: isWorldPowerMainType(structure.mainType) ? structure.mainType : '',
    plugins: parsePlugins(structure.pluginsJson),
    realms: realmRows.map(toRealmRow),
    updatedAt: structure.updatedAt
  }
}

/** 供写入路径区分「实体不存在」与「类型不匹配」。 */
export function readWorldEntityType(entityId: number): string | null {
  const row = getDb()
    .prepare(
      'SELECT entity_type AS entityType FROM world_entities WHERE id = ? AND deleted_at IS NULL'
    )
    .get(entityId) as { entityType: string } | undefined
  return row?.entityType ?? null
}

export type { WorldPowerPlugin, WorldPowerRealm, WorldPowerStructure }
