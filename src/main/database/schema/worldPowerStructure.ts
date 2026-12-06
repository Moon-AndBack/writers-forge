import type Database from 'better-sqlite3'

/**
 * 境界体系（B-lite）结构 schema：体系配置 + 境界行。
 *
 * 与已下线的 `world_power_system` 不同：新表**不做回填**，老库的 `power_system`
 * 实体首次读取时由数据层返回「未配置」，用户重新配置后才产生行。
 *
 * - `world_power_structure`：一实体一行，存主大类与附加机制 JSON；
 * - `world_power_realm`：一实体多行，存境界名称 / 顺序 / 类型 / 父境界 / 条件 / 消耗 / 名额。
 *
 * 内部关系不建表：父境界 + 顺序 + 类型由 `src/shared/powerSystem.ts` 实时推导；
 * 体系与角色 / 势力等其它实体的关系仍走 `world_refs`。
 *
 * 外键均指向 `world_entities(id)` CASCADE：实体软删不触发（行保留），物理删除
 * （书删除 / 教学书重播）时级联清理。父境界为自引用 `ON DELETE SET NULL`，
 * 避免删除单个境界时连带删除整棵子树；正常写入路径会整体替换并重算父链。
 *
 * 两张表 + 两个索引，`CREATE ... IF NOT EXISTS` 幂等，无 settings 守卫键。
 */

export function createWorldPowerStructureSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS world_power_structure (
      entity_id INTEGER PRIMARY KEY REFERENCES world_entities(id) ON DELETE CASCADE,
      main_type TEXT NOT NULL DEFAULT '',
      plugins_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(plugins_json)),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `)
  db.exec(`
    CREATE TABLE IF NOT EXISTS world_power_realm (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_id INTEGER NOT NULL REFERENCES world_entities(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      realm_type TEXT NOT NULL DEFAULT 'sequence',
      parent_realm_id INTEGER REFERENCES world_power_realm(id) ON DELETE SET NULL,
      requirements TEXT NOT NULL DEFAULT '',
      cost TEXT NOT NULL DEFAULT '',
      unique_slot INTEGER NOT NULL DEFAULT 0 CHECK (unique_slot IN (0, 1))
    )
  `)
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_world_power_realm_entity
      ON world_power_realm(entity_id)
  `)
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_world_power_realm_sort
      ON world_power_realm(entity_id, sort_order)
  `)
}
