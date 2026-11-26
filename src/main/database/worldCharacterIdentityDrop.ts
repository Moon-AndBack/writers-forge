import type Database from 'better-sqlite3'

/**
 * 一次性迁移：删除角色子表 `world_character.identity`（身份 / 职业）。
 *
 * 背景（用户确认，不备份）：角色不再记录身份 / 职业，历史数据直接丢弃；
 * 角色基本信息只保留 `gender`（性别）。
 *
 * 手法（最小变更，不重建表）：
 * - `ALTER TABLE world_character DROP COLUMN identity`：该列无索引 / CHECK / 视图 /
 *   触发器依赖，SQLite 3.35+ 原生支持（better-sqlite3 13 内置 3.53）；
 * - 列不存在（新库首启 / 已收敛）时只置键，不做任何表变更。
 *
 * 幂等：settings 键 `worldCharacter:dropIdentity:v1` 守卫（只执行一次）。
 * 探测列为准；整体事务包裹，任一步失败即回滚且不置键，下次启动自动重试。
 *
 * 调用位置：`database/index.ts` 的 `getDb()`，在 `migrateWorldCharacterProfileColumns` /
 * `migrateWorldCharacterBirthYear` 之后、种子 / 教学书之前（子表已由
 * `createWorldEntitiesSchema` 幂等建表）。
 */

/** 一次性迁移守卫键。 */
const DROP_IDENTITY_KEY = 'worldCharacter:dropIdentity:v1'

/** 目标表 / 待删除列。 */
const TABLE = 'world_character'
const COLUMN = 'identity'

/** 实测某表列名集合（表不存在时返回空集）。 */
function readColumnNames(instance: Database.Database, table: string): Set<string> {
  const rows = instance.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>
  return new Set(rows.map((row) => row.name))
}

/** 表是否存在。 */
function hasTable(instance: Database.Database, table: string): boolean {
  const row = instance
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(table)
  return Boolean(row)
}

/** 写入迁移守卫键（迁移内直读写，避免重入 `getDb()`）。 */
function markMigrationDone(instance: Database.Database): void {
  instance
    .prepare(
      `INSERT INTO settings (key, value) VALUES (?, '1')
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .run(DROP_IDENTITY_KEY)
}

/** 执行迁移（幂等）。 */
export function migrateWorldCharacterDropIdentity(instance: Database.Database): void {
  const done = instance.prepare('SELECT 1 FROM settings WHERE key = ?').get(DROP_IDENTITY_KEY)
  if (done) return

  // 子表由 `createWorldEntitiesSchema` 幂等建表；缺失时无从迁移，直接置键。
  if (!hasTable(instance, TABLE)) {
    instance.transaction(() => markMigrationDone(instance))()
    return
  }

  if (!readColumnNames(instance, TABLE).has(COLUMN)) {
    // 新库首启 / 已收敛：只置键。
    instance.transaction(() => markMigrationDone(instance))()
    return
  }

  instance.transaction(() => {
    // 历史身份 / 职业数据按用户确认丢弃。
    instance.exec(`ALTER TABLE ${TABLE} DROP COLUMN ${COLUMN}`)
    // 置迁移键（与列变更同事务，失败一并回滚）。
    markMigrationDone(instance)
  })()
}
