import type Database from 'better-sqlite3'
import { createWorldEntitiesSchema } from './schema/worldEntities'

/**
 * 一次性迁移：下线境界体系子表 `world_power_system`（整表 DROP）。
 *
 * 背景：右栏「体系类型」（`world_power_system.kind`）为该表唯一业务列，
 * 用户确认旧数据直接丢弃，`power_system` 实体由 B-lite 结构表接管，右栏为结构摘要。
 * `CREATE TABLE IF NOT EXISTS` 不会删表，老库残留会导致
 * `diagnostics/expected.ts` 严格相等比对报 `structure.extraTable`，
 * 故一次性物理删除。
 *
 * 手法与 `worldTablesDropDown.ts` 一致（幂等、守卫键、事务、失败回滚，
 * 仅删固定白名单表名）+ 与 `worldEntitiesDropSummary.ts` 一致的触发器重建：
 * - `DROP TABLE IF EXISTS world_power_system`（历史 `kind` / `summary` 数据随表丢弃）；
 * - `createWorldEntitiesSchema` 重建触发器（新 DDL 只保留 `world_character` 分支，
 *   保证老库触发器不再写已下线表；均为派生对象，不涉数据）。
 *
 * 幂等：settings 键 `worldPowerSystem:dropTable:v1` 守卫（只执行一次）。
 * 调用位置：`database/index.ts` 的 `getDb()`，在
 * `migrateWorldEntityPowerSystemType` 之后、种子之前。
 * 必须排在 power_system 类型迁移之后：那份迁移负责把 `境界体系` 行改成
 * `power_system` 类型；本迁移只删子表，不动主表类型与分类。
 */

const WORLD_POWER_SYSTEM_DROP_KEY = 'worldPowerSystem:dropTable:v1'

/** 写入迁移守卫键（迁移内直读写，避免重入 `getDb()`）。 */
function markMigrationDone(instance: Database.Database): void {
  instance
    .prepare(
      `INSERT INTO settings (key, value) VALUES (?, '1')
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .run(WORLD_POWER_SYSTEM_DROP_KEY)
}

/** 执行下线（幂等）。 */
export function migrateWorldPowerSystemDropDown(instance: Database.Database): void {
  const done = instance
    .prepare('SELECT 1 FROM settings WHERE key = ?')
    .get(WORLD_POWER_SYSTEM_DROP_KEY)
  if (done) return

  instance.transaction(() => {
    instance.exec('DROP TABLE IF EXISTS world_power_system')
    // 重建触发器：去掉 `power_system` 分支，老库定义同步（新库 DDL 同源）。
    createWorldEntitiesSchema(instance)
    markMigrationDone(instance)
  })()
}
