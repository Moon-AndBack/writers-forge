import type Database from 'better-sqlite3'

/**
 * 一次性迁移：`world_character_age` 由「绝对年 + 年龄锚点」收敛为「带符号出生年」。
 *
 * 背景（用户确认，不备份）：角色不再填写年龄，只按时间线填出生年；
 * 老数据按 `birth_year = anchor_year - age` 换算。新表语义：
 * - `birth_year` 为带符号整数，口径与剧情场景一致（纪前为负 / 元年 0 / 纪后为正）；
 * - 主键仍为 `(entity_id, timeline_id)`，每条时间线仅一个出生年。
 *
 * 手法（事务内按列探测逐步收敛）：
 * 1. 旧结构（有 `anchor_year` 且有 `age`）：`UPDATE ... SET anchor_year = anchor_year - age`
 *    → `RENAME COLUMN anchor_year TO birth_year` → `DROP COLUMN age`；
 * 2. 半途状态：缺 `birth_year` 但有 `anchor_year` 时只改名；已有 `birth_year` 时保留新列、
 *    清掉遗留 `age` / `anchor_year`；两列都缺时补 `birth_year INTEGER NOT NULL DEFAULT 0`；
 * 3. 置守卫键。
 *
 * 幂等：settings 键 `worldCharacter:birthYear:v1` 守卫（只执行一次）。新库首启（DDL 已是
 * `birth_year`）只置键；整体事务包裹，任一步失败即回滚且不置键，下次启动自动重试。
 *
 * 调用位置：`database/index.ts` 的 `getDb()`，在 `migrateWorldCharacterProfileColumns` 之后、
 * 种子 / 教学书之前（`createWorldEntitiesSchema` 已保证表存在）。
 */

/** 一次性迁移守卫键。 */
const BIRTH_YEAR_KEY = 'worldCharacter:birthYear:v1'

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
    .run(BIRTH_YEAR_KEY)
}

/** 执行迁移（幂等）。 */
export function migrateWorldCharacterBirthYear(instance: Database.Database): void {
  const done = instance.prepare('SELECT 1 FROM settings WHERE key = ?').get(BIRTH_YEAR_KEY)
  if (done) return

  instance.transaction(() => {
    if (hasTable(instance, 'world_character_age')) {
      const columns = readColumnNames(instance, 'world_character_age')
      const hasAnchor = columns.has('anchor_year')
      const hasBirth = columns.has('birth_year')

      if (hasAnchor && !hasBirth) {
        // 1) 旧结构：先换算出生年，再改名（年龄列随后删除）。
        if (columns.has('age')) {
          instance.prepare('UPDATE world_character_age SET anchor_year = anchor_year - age').run()
        }
        instance.exec('ALTER TABLE world_character_age RENAME COLUMN anchor_year TO birth_year')
      } else if (!hasBirth) {
        // 2) 两列都缺（异常 / 极早期结构）：补新列，保留既有行。
        instance.exec(
          'ALTER TABLE world_character_age ADD COLUMN birth_year INTEGER NOT NULL DEFAULT 0'
        )
      }

      // 3) 清理遗留列：已有 birth_year 时以其为准，直接删 age / anchor_year。
      const next = readColumnNames(instance, 'world_character_age')
      if (next.has('age')) {
        instance.exec('ALTER TABLE world_character_age DROP COLUMN age')
      }
      if (next.has('anchor_year')) {
        instance.exec('ALTER TABLE world_character_age DROP COLUMN anchor_year')
      }
    }

    // 4) 置迁移键（与列变更同事务，失败一并回滚）。
    markMigrationDone(instance)
  })()
}
