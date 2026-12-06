import type Database from 'better-sqlite3'

/**
 * 一次性迁移：下线境界体系 B-lite 结构表
 * `world_power_structure` / `world_power_realm`。
 *
 * 背景（用户确认）：境界体系改回普通版，只有正文描述，不再拆主大类 / 附加机制 /
 * 境界列表；右栏也不再渲染结构上卡。两张结构表连同历史数据一次性丢弃。
 *
 * 手法：
 * - 先用 `PRAGMA table_info` 探测两表是否存在（新库从未建过，探测为空）；
 * - 存在则 `DROP TABLE IF EXISTS world_power_realm` →
 *   `DROP TABLE IF EXISTS world_power_structure`（先删多行从表，再删配置表）；
 * - 与 `database/worldPowerSystemDropDown.ts` 同口径：幂等、settings 守卫键、整体事务、
 *   任一步失败即回滚且不置键，下次启动自动重试。
 *
 * 两张表没有触发器或其它模块引用，无需重建 schema；删表后
 * `diagnostics/expectedWorldPowers.ts` 的空清单与实测严格相等。
 *
 * 幂等：settings 键 `worldPower:structureDropOut:v1` 守卫（只执行一次）。
 * 调用位置：`database/index.ts` 的 `getDb()`，紧随
 * `migrateWorldPowerSystemDropDown`（旧 `world_power_system` 已下线）之后、
 * `migrateWorldEntitiesDropUnusedColumns`（主表重建）与种子之前。
 */

/** 一次性迁移守卫键。 */
const WORLD_POWER_STRUCTURE_DROP_KEY = 'worldPower:structureDropOut:v1'

/** 写入迁移守卫键（迁移内直读写，避免重入 `getDb()`）。 */
function markMigrationDone(instance: Database.Database): void {
  instance
    .prepare(
      `INSERT INTO settings (key, value) VALUES (?, '1')
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .run(WORLD_POWER_STRUCTURE_DROP_KEY)
}

/** 用 PRAGMA 探测表是否存在（B-lite 两表只可能出现在本批之前的老库）。 */
function tableExists(instance: Database.Database, table: string): boolean {
  const columns = instance.pragma(`table_info('${table}')`) as unknown[]
  return columns.length > 0
}

/** 执行下线（幂等）。 */
export function migrateWorldPowerStructureDropOut(instance: Database.Database): void {
  const done = instance
    .prepare('SELECT 1 FROM settings WHERE key = ?')
    .get(WORLD_POWER_STRUCTURE_DROP_KEY)
  if (done) return

  instance.transaction(() => {
    const hasRealm = tableExists(instance, 'world_power_realm')
    const hasStructure = tableExists(instance, 'world_power_structure')
    if (hasRealm) instance.exec('DROP TABLE IF EXISTS world_power_realm')
    if (hasStructure) instance.exec('DROP TABLE IF EXISTS world_power_structure')
    markMigrationDone(instance)
  })()
}
