import type Database from 'better-sqlite3'

/**
 * 一次性迁移：物品五表加 `tier`（品阶）、装备加 `buff`（增益属性），
 * 并下线装备 `defense`（防御力）与材料 `grade_label`（品级）。
 *
 * 背景（用户确认，旧数据一律丢弃）：B 批终版白名单口径 —
 * - 武器 / 丹药 / 天赋 / 装备 / 材料新增首列 `tier`（功法 `skill` 的 `tier` 已随旧 DDL 建好）；
 * - 装备 `defense` 由 `buff` 取代；
 * - 材料 `grade_label` 下线，品阶改由 `tier` 表达；
 * - 通用 `grade` / `rank` 列由后续 `worldItemGradeRankDrop.ts` 一并删除。
 *
 * 手法（最小变更，不重建表）：
 * - 缺列时 `ALTER TABLE … ADD COLUMN … TEXT NOT NULL DEFAULT ''`（SQLite 追尾加列，
 *   自检为集合比对，列序不敏感；新库首启列已由 DDL 建好，此处直接跳过）；
 * - 残留列（`defense` / `grade_label`）`ALTER TABLE … DROP COLUMN`：两列无索引 /
 *   CHECK / 视图 / 触发器依赖，SQLite 3.35+ 原生支持（better-sqlite3 13 内置 3.53）；
 * - 历史值按用户确认丢弃。
 *
 * 幂等：settings 键 `worldItem:addTierBuff:v1` 守卫（只执行一次）。
 * 探测列为准；整体事务包裹，任一步失败即回滚且不置键，下次启动自动重试。
 *
 * 调用位置：`database/index.ts` 的 `getDb()`，在
 * `createWorldItemSubtypesSchema`（6 张子表已幂等建表）之后、种子 / 教学书之前。
 */

/** 一次性迁移守卫键。 */
const ADD_TIER_BUFF_KEY = 'worldItem:addTierBuff:v1'

/** 需补 `tier` 列的子表（B 批口径；`skill` 列已随旧 DDL 建好，不在此列）。 */
const TIER_TABLES: readonly string[] = [
  'world_weapon',
  'world_pill',
  'world_talent',
  'world_equipment',
  'world_material'
]

/** 装备表：补 `buff`、删 `defense`。 */
const EQUIPMENT_TABLE = 'world_equipment'

/** 材料表：删 `grade_label`。 */
const MATERIAL_TABLE = 'world_material'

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
    .run(ADD_TIER_BUFF_KEY)
}

/** 执行迁移（幂等）。 */
export function migrateWorldItemAddTierBuff(instance: Database.Database): void {
  const done = instance.prepare('SELECT 1 FROM settings WHERE key = ?').get(ADD_TIER_BUFF_KEY)
  if (done) return

  instance.transaction(() => {
    // 1) 五表补 `tier`（新库首启列已就绪，此处逐表探测、缺列才加）。
    for (const table of TIER_TABLES) {
      if (!hasTable(instance, table)) continue
      if (readColumnNames(instance, table).has('tier')) continue
      instance.exec(`ALTER TABLE ${table} ADD COLUMN tier TEXT NOT NULL DEFAULT ''`)
    }
    // 2) 装备补 `buff`、删 `defense`（历史防御值按用户确认丢弃）。
    if (hasTable(instance, EQUIPMENT_TABLE)) {
      const columns = readColumnNames(instance, EQUIPMENT_TABLE)
      if (!columns.has('buff')) {
        instance.exec(`ALTER TABLE ${EQUIPMENT_TABLE} ADD COLUMN buff TEXT NOT NULL DEFAULT ''`)
      }
      if (columns.has('defense')) {
        instance.exec(`ALTER TABLE ${EQUIPMENT_TABLE} DROP COLUMN defense`)
      }
    }
    // 3) 材料删 `grade_label`（历史品级值按用户确认丢弃）。
    if (
      hasTable(instance, MATERIAL_TABLE) &&
      readColumnNames(instance, MATERIAL_TABLE).has('grade_label')
    ) {
      instance.exec(`ALTER TABLE ${MATERIAL_TABLE} DROP COLUMN grade_label`)
    }
    // 4) 置迁移键（与列变更同事务，失败一并回滚）。
    markMigrationDone(instance)
  })()
}
