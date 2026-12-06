import type Database from 'better-sqlite3'

/**
 * 一次性迁移：家族子表 `world_family` 以 `generation`（字辈）取代 `patriarch`（家主）。
 *
 * 背景（用户确认，旧数据一律丢弃）：C 批终版白名单口径 —
 * `family: ['generation', 'family_rules', 'bloodline', 'ancestral_teaching']`，
 * `generation` 为首列（TEXT NOT NULL DEFAULT ''），历史家主值直接丢弃。
 *
 * 手法（最小变更，不重建表）：
 * - 有 `patriarch` 列时 `ALTER TABLE … DROP COLUMN`（该列无索引 / CHECK / 视图 /
 *   触发器依赖，SQLite 3.35+ 原生支持）；
 * - 缺 `generation` 列时 `ALTER TABLE … ADD COLUMN … TEXT NOT NULL DEFAULT ''`
 *   （SQLite 追尾加列；新库首启列已由 DDL 建在首位，此处直接跳过。
 *   迁移后老库列序与新库 DDL 不一致，但自检为集合比对，列序不敏感）；
 * - 两列均已收敛（新库首启）的库只置键，不做任何表变更。
 *
 * 幂等：settings 键 `worldFamily:patriarchToGeneration:v1` 守卫（只执行一次）。
 * 探测列为准；整体事务包裹，任一步失败即回滚且不置键，下次启动自动重试。
 *
 * 调用位置：`database/index.ts` 的 `getDb()`，在
 * `createWorldFactionSubtypesSchema`（`world_family` 表已幂等建表）之后、
 * 种子 / 教学书之前。
 */

/** 一次性迁移守卫键。 */
const PATRIARCH_TO_GENERATION_KEY = 'worldFamily:patriarchToGeneration:v1'

/** 目标表 / 待删除列 / 新增列。 */
const TABLE = 'world_family'
const DROP_COLUMN = 'patriarch'
const ADD_COLUMN = 'generation'

/** 表是否存在（老库 / 新库兼容探测）。 */
function hasTable(instance: Database.Database, table: string): boolean {
  const row = instance
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(table)
  return Boolean(row)
}

/** 实测某表列名集合（表不存在时返回空集）。 */
function readColumnNames(instance: Database.Database, table: string): Set<string> {
  const rows = instance.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>
  return new Set(rows.map((row) => row.name))
}

/** 写入迁移守卫键（迁移内直读写，避免重入 `getDb()`）。 */
function markMigrationDone(instance: Database.Database): void {
  instance
    .prepare(
      `INSERT INTO settings (key, value) VALUES (?, '1')
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .run(PATRIARCH_TO_GENERATION_KEY)
}

/** 执行迁移（幂等）。 */
export function migrateWorldFamilyPatriarchToGeneration(instance: Database.Database): void {
  const done = instance
    .prepare('SELECT 1 FROM settings WHERE key = ?')
    .get(PATRIARCH_TO_GENERATION_KEY)
  if (done) return

  // 子表由 `createWorldFactionSubtypesSchema` 幂等建表；缺失时无从迁移，直接置键。
  if (!hasTable(instance, TABLE)) {
    instance.transaction(() => markMigrationDone(instance))()
    return
  }

  const columns = readColumnNames(instance, TABLE)
  if (!columns.has(DROP_COLUMN) && columns.has(ADD_COLUMN)) {
    // 新库首启 / 已收敛：只置键。
    instance.transaction(() => markMigrationDone(instance))()
    return
  }

  instance.transaction(() => {
    // 历史家主值按用户确认丢弃。
    if (readColumnNames(instance, TABLE).has(DROP_COLUMN)) {
      instance.exec(`ALTER TABLE ${TABLE} DROP COLUMN ${DROP_COLUMN}`)
    }
    if (!readColumnNames(instance, TABLE).has(ADD_COLUMN)) {
      instance.exec(`ALTER TABLE ${TABLE} ADD COLUMN ${ADD_COLUMN} TEXT NOT NULL DEFAULT ''`)
    }
    // 置迁移键（与列变更同事务，失败一并回滚）。
    markMigrationDone(instance)
  })()
}
