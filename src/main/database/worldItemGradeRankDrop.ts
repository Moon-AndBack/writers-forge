import type Database from 'better-sqlite3'

/**
 * 一次性迁移：物品 5 张预设子表删除通用品阶列 `grade` / `rank`。
 *
 * 背景（用户确认，旧数据一律丢弃）：实体字段严格以各子类清单为准，
 * 物品只保留 `tier`（品阶）等子类专属字段，不再有跨子类的通用「品阶 / 档位」。
 * 历史 `worldItemGradeRankDown.ts`（下沉迁移）保留为历史快照，本迁移在其后把
 * 下沉落地的 `grade` / `rank` 两列一并删除。
 *
 * 手法：`PRAGMA table_info` 逐表探测，列存在才 `ALTER TABLE … DROP COLUMN`；
 * 两列无索引 / CHECK / 视图 / 触发器依赖，SQLite 3.35+ 原生支持
 * （better-sqlite3 13 内置 3.53）。新库 DDL 已无这两列，逐表跳过。
 *
 * 幂等：settings 键 `worldItem:gradeRankDrop:v1` 守卫（只执行一次）。
 * 整体事务包裹，任一步失败即回滚且不置键，下次启动自动重试。
 *
 * 调用位置：`database/index.ts` 的 `getDb()`，在 `createWorldItemSubtypesSchema`
 * （六张子表已建）与历史迁移 `migrateWorldItemGradeRankDown` /
 * `migrateWorldItemAddTierBuff` 之后、种子 / 教学书之前。
 */

/** 一次性迁移守卫键。 */
const GRADE_RANK_DROP_KEY = 'worldItem:gradeRankDrop:v1'

/** 携带历史 `grade` / `rank` 列的物品预设子表（材料本就没有）。 */
const GRADE_RANK_TABLES: readonly string[] = [
  'world_weapon',
  'world_skill',
  'world_pill',
  'world_talent',
  'world_equipment'
]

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
    .run(GRADE_RANK_DROP_KEY)
}

/** 执行迁移（幂等）。 */
export function migrateWorldItemGradeRankDrop(instance: Database.Database): void {
  const done = instance.prepare('SELECT 1 FROM settings WHERE key = ?').get(GRADE_RANK_DROP_KEY)
  if (done) return

  instance.transaction(() => {
    for (const table of GRADE_RANK_TABLES) {
      if (!hasTable(instance, table)) continue
      const columns = readColumnNames(instance, table)
      if (columns.has('grade')) {
        instance.exec(`ALTER TABLE ${table} DROP COLUMN grade`)
      }
      if (columns.has('rank')) {
        instance.exec(`ALTER TABLE ${table} DROP COLUMN rank`)
      }
    }
    markMigrationDone(instance)
  })()
}
