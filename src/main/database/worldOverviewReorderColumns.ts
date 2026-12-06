import type Database from 'better-sqlite3'

/**
 * 一次性迁移：重建 `world_overview`，把物理列序收敛为
 * `entity_id` / `epoch` / `scale` / `population`。
 *
 * 背景：该表由旧 DDL 按 `scale` / `population` / `epoch` 建列，与设计清单
 * （`diagnostics/expectedWorldviewSubtypes.ts` 的 `entity_id, epoch, scale, population`）
 * 及文档可读顺序不一致。列集合不变，仅调整 `PRAGMA table_info` 的物理顺序，数据全部保留。
 *
 * 手法（仿 `worldEntitiesDropUnusedColumns.ts` 的整表重建）：
 * - `PRAGMA foreign_keys = OFF` 必须在事务外执行（事务内设置会被忽略）；
 * - 建 `world_overview_new` → 显式列清单 `INSERT ... SELECT` 复制 → `DROP TABLE` 旧表 →
 *   `ALTER TABLE ... RENAME`；
 * - 该表无索引 / 视图 / 触发器依赖，无需清理或重建派生对象；
 * - `PRAGMA foreign_key_check` 放在 COMMIT 前，有违例行即抛错回滚。
 *
 * 幂等：settings 键 `worldOverview:reorderColumns:v1` 守卫（只执行一次）。
 * 探测 `PRAGMA table_info(world_overview)` 的列序：已是目标顺序（新库首启 / 已收敛）
 * 时只置键、不重建；表缺失时同样只置键。
 *
 * 调用位置：`database/index.ts` 的 `getDb()`，在 `migrateWorldOverviewDropEra`
 * （`era` 列已删除）之后、种子 / 教学书之前。
 */

/** 一次性迁移守卫键。 */
const REORDER_COLUMNS_KEY = 'worldOverview:reorderColumns:v1'

/** 目标表与目标物理列序。 */
const TABLE = 'world_overview'
const TARGET_COLUMNS = ['entity_id', 'epoch', 'scale', 'population'] as const

/** 实测某表列名（按 `PRAGMA table_info` 顺序；表不存在时返回空数组）。 */
function readColumnNames(instance: Database.Database, table: string): string[] {
  const rows = instance.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>
  return rows.map((row) => row.name)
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
    .run(REORDER_COLUMNS_KEY)
}

/** 执行迁移（幂等）。 */
export function migrateWorldOverviewReorderColumns(instance: Database.Database): void {
  const done = instance.prepare('SELECT 1 FROM settings WHERE key = ?').get(REORDER_COLUMNS_KEY)
  if (done) return

  // 子表由 `createWorldviewSubtypesSchema` 幂等建表；缺失时无从迁移，直接置键。
  if (!hasTable(instance, TABLE)) {
    instance.transaction(() => markMigrationDone(instance))()
    return
  }

  const columns = readColumnNames(instance, TABLE)
  if (columns.join(',') === TARGET_COLUMNS.join(',')) {
    // 新库首启 / 已收敛：物理列序已正确，只置键。
    instance.transaction(() => markMigrationDone(instance))()
    return
  }

  instance.pragma('foreign_keys = OFF')
  try {
    instance.transaction(() => {
      // 1) 建新表（目标列序）并复制全部数据（显式列清单，避免依赖旧列序）。
      instance.exec('DROP TABLE IF EXISTS world_overview_new')
      instance.exec(`
        CREATE TABLE world_overview_new (
          entity_id INTEGER PRIMARY KEY REFERENCES world_entities(id) ON DELETE CASCADE,
          epoch TEXT NOT NULL DEFAULT '',
          scale TEXT NOT NULL DEFAULT '',
          population TEXT NOT NULL DEFAULT ''
        )
      `)
      instance.exec(`
        INSERT INTO world_overview_new (entity_id, epoch, scale, population)
        SELECT entity_id, epoch, scale, population
        FROM world_overview
      `)

      // 2) 删旧表 → 新表改名（顺序不可交换；见文件头）。
      instance.exec('DROP TABLE world_overview')
      instance.exec('ALTER TABLE world_overview_new RENAME TO world_overview')

      // 3) 提交前外键校验：有任何违例行即抛错回滚。
      const violations = instance.prepare('PRAGMA foreign_key_check').all() as unknown[]
      if (violations.length > 0) {
        throw new Error(`world_overview 列序重建后外键校验失败：${violations.length} 行`)
      }

      markMigrationDone(instance)
    })()
  } finally {
    instance.pragma('foreign_keys = ON')
  }
}
