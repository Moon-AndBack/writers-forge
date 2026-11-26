import type Database from 'better-sqlite3'

/**
 * 一次性迁移：角色子表 `world_character` 收口为「性别」。
 *
 * 背景（用户确认）：`role` 列全库零消费（角色分类真源为 `world_subtypes`），
 * 删除其历史数据；新增：
 * - `gender`：预设 code `male` / `female`，允许自定义原文，空串 = 未设定。
 *
 * 手法（最小变更，不重建表）：
 * - `ALTER TABLE world_character DROP COLUMN role`：该列无索引 / CHECK / 视图 / 触发器依赖，
 *   SQLite 3.35+ 原生支持（better-sqlite3 13 内置 3.53）；
 * - 逐列探测后 `ADD COLUMN ... NOT NULL DEFAULT ''`（幂等补齐，保留既有角色主行）。
 *
 * 幂等：settings 键 `worldCharacter:profileColumns:v1` 守卫（只执行一次）。
 * 探测列为准：新库首启（DDL 已无 `role` 且 `gender` 齐全）直接置键跳过；
 * 中途失败由事务回滚，下次启动按缺失列继续收敛。
 *
 * 调用位置：`database/index.ts` 的 `getDb()`，在 `createWorldEntitiesSchema` 与
 * 其余主表重建迁移之后、种子之前（子表不被主表重建影响，放后段避免与旧迁移交叉）。
 */

/** 一次性迁移守卫键。 */
const PROFILE_COLUMNS_KEY = 'worldCharacter:profileColumns:v1'

/** 待删除的遗留列。 */
const LEGACY_COLUMN = 'role'

/** 新增列（顺序与 schema 表定义一致）。 */
const PROFILE_COLUMNS: ReadonlyArray<{ name: string; definition: string }> = [
  { name: 'gender', definition: "TEXT NOT NULL DEFAULT ''" }
]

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
    .run(PROFILE_COLUMNS_KEY)
}

/** 执行迁移（幂等）。 */
export function migrateWorldCharacterProfileColumns(instance: Database.Database): void {
  const done = instance.prepare('SELECT 1 FROM settings WHERE key = ?').get(PROFILE_COLUMNS_KEY)
  if (done) return

  // 子表由 `createWorldEntitiesSchema` 幂等建表；缺失时无从迁移，直接置键。
  if (!hasTable(instance, 'world_character')) {
    instance.transaction(() => markMigrationDone(instance))()
    return
  }

  const columns = readColumnNames(instance, 'world_character')
  const missing = PROFILE_COLUMNS.filter((column) => !columns.has(column.name))
  if (!columns.has(LEGACY_COLUMN) && missing.length === 0) {
    // 新库首启 / 已收敛：只置键。
    instance.transaction(() => markMigrationDone(instance))()
    return
  }

  instance.transaction(() => {
    // 1) 删遗留列（历史数据按用户确认丢弃）。
    if (columns.has(LEGACY_COLUMN)) {
      instance.exec(`ALTER TABLE world_character DROP COLUMN ${LEGACY_COLUMN}`)
    }
    // 2) 补新增列（半途中断的库只补缺失项；已有行取默认空串）。
    for (const column of missing) {
      instance.exec(`ALTER TABLE world_character ADD COLUMN ${column.name} ${column.definition}`)
    }

    // 3) 置迁移键（与列变更同事务，失败一并回滚）。
    // 纯增删列不改外键关系，故不做 `foreign_key_check`，避免历史孤儿子行阻断启动。
    markMigrationDone(instance)
  })()
}
