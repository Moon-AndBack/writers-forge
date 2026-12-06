import type Database from 'better-sqlite3'

/**
 * 一次性迁移：删除 `volumes.has_outline` 废弃列。
 *
 * 背景：`volumes.has_outline` 曾是「卷是否有卷纲」的镜像列，现以卷纲行是否存在为唯一判据；
 * 新库 DDL 已不包含该列，但 `CREATE TABLE IF NOT EXISTS` 对老库既不补列也不删列，
 * 老库会一直残留，结构自检因此报 `structure.extraColumn`。本迁移仅在 `PRAGMA table_info`
 * 探测到该列时执行 `ALTER TABLE ... DROP COLUMN`。
 *
 * 安全性：该列不在主键 / 唯一约束 / 外键 / 索引中，SQLite ≥ 3.35 可直接删除。
 * 幂等：settings 键 `world:dropVolumeHasOutline:v1` 守卫，只执行一次；整体事务包裹，
 * 任一步失败即回滚且不置键，下次启动自动重试。
 *
 * 调用位置：`database/index.ts` 的 `getDb()`，在 `createChapterSchema` 建表之后、
 * 种子与 `runDiagnostics()` 之前。
 */

/** 一次性迁移守卫键。 */
const DROP_VOLUME_HAS_OUTLINE_KEY = 'world:dropVolumeHasOutline:v1'

/** 执行迁移（幂等）。 */
export function migrateWorldDropVolumeHasOutline(instance: Database.Database): void {
  const done = instance
    .prepare('SELECT 1 FROM settings WHERE key = ?')
    .get(DROP_VOLUME_HAS_OUTLINE_KEY)
  if (done) return

  const columns = new Set(
    (instance.prepare('PRAGMA table_info(volumes)').all() as Array<{ name: string }>).map(
      (column) => column.name
    )
  )

  instance.transaction(() => {
    if (columns.has('has_outline')) {
      instance.exec('ALTER TABLE volumes DROP COLUMN has_outline')
    }
    instance
      .prepare(
        `INSERT INTO settings (key, value) VALUES (?, '1')
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
      )
      .run(DROP_VOLUME_HAS_OUTLINE_KEY)
  })()
}
