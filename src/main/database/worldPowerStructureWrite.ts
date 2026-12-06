import { getDb } from './index'
import {
  normalizeWorldPowerStructure,
  validateWorldPowerStructure,
  type WorldPowerSaveResult,
  type WorldPowerStructureInput
} from '../../shared/powerSystem'
import { getWorldPowerStructure, readWorldEntityType } from './worldPowerStructureRead'
import { NOW } from './worldEntityShared'

/**
 * 境界体系结构 · 写入路径。
 *
 * 保存语义为**整体替换**：
 * 1. 校验入参（主大类 / 插件 / 名称 / 父环 / 唯一名额）；
 * 2. 事务内删旧结构行与全部境界行；
 * 3. 按提交顺序插入境界，再用「旧下标 → 新 id」回填 `parent_realm_id`；
 * 4. 同步 `world_entities.updated_at` + `revision + 1`，供实体列表 / 匹配缓存失效。
 *
 * 不写 `world_refs`：境界之间的父子关系只属于体系内部，由
 * `shared/powerSystem.ts` 的推导入口按需生成。实体不存在 / 非境界体系返回问题码，
 * 不向渲染层抛异常；数据库异常原样上抛，由 IPC 统一记录。
 */

/** 写入后刷新实体版本：与其它设定库写路径同口径（毫秒更新时间 + revision+1）。 */
function touchWorldEntity(entityId: number): void {
  getDb()
    .prepare(`UPDATE world_entities SET updated_at = ${NOW}, revision = revision + 1 WHERE id = ?`)
    .run(entityId)
}

/**
 * 保存境界体系结构（整体替换）。
 *
 * 失败时返回 `{ ok: false, structure: null, issues }`；成功返回写入后的完整结构。
 */
export function saveWorldPowerStructure(
  entityId: number,
  input: WorldPowerStructureInput
): WorldPowerSaveResult {
  const issues = validateWorldPowerStructure(input)
  if (issues.length > 0) return { ok: false, structure: null, issues }

  const entityType = readWorldEntityType(entityId)
  if (entityType === null) {
    return { ok: false, structure: null, issues: [{ code: 'entityNotFound' }] }
  }
  if (entityType !== 'power_system') {
    return { ok: false, structure: null, issues: [{ code: 'entityTypeMismatch' }] }
  }

  const normalized = normalizeWorldPowerStructure(input)
  const db = getDb()

  db.transaction(() => {
    db.prepare('DELETE FROM world_power_realm WHERE entity_id = ?').run(entityId)
    db.prepare('DELETE FROM world_power_structure WHERE entity_id = ?').run(entityId)
    db.prepare(
      `INSERT INTO world_power_structure (entity_id, main_type, plugins_json, updated_at)
       VALUES (?, ?, ?, ${NOW})`
    ).run(entityId, normalized.mainType, JSON.stringify(normalized.plugins))

    const insertRealm = db.prepare(
      `INSERT INTO world_power_realm
         (entity_id, name, sort_order, realm_type, parent_realm_id, requirements, cost, unique_slot)
       VALUES (?, ?, ?, ?, NULL, ?, ?, ?)`
    )
    const realmIds: number[] = []
    for (const realm of normalized.realms) {
      const result = insertRealm.run(
        entityId,
        realm.name,
        realm.sortOrder,
        realm.realmType,
        realm.requirements,
        realm.cost,
        realm.uniqueSlot ? 1 : 0
      )
      realmIds.push(Number(result.lastInsertRowid))
    }

    const updateParent = db.prepare('UPDATE world_power_realm SET parent_realm_id = ? WHERE id = ?')
    normalized.realms.forEach((realm, index) => {
      if (realm.parentIndex === null) return
      updateParent.run(realmIds[realm.parentIndex], realmIds[index])
    })

    touchWorldEntity(entityId)
  })()

  const structure = getWorldPowerStructure(entityId)
  if (!structure) {
    throw new Error(`境界体系结构写入后读取失败：entityId=${String(entityId)}`)
  }
  return { ok: true, structure, issues: [] }
}
