import type Database from 'better-sqlite3'

/**
 * 一次性迁移：势力预设子类「散修联盟」改名「联盟」。
 *
 * 背景（用户确认，仅改名）：势力 C 批终版五类为 宗门 / 家族 / 王朝 / 商会 /
 * 联盟，其中第五类的预设展示名由「散修联盟」简化为「联盟」；路由键
 * `preset_key = 'alliance'`、专属子表 `world_alliance`、字段白名单与配色路由
 * 一律按 `preset_key`，均不受影响；实体挂载（`subtype_id` 外键）也不动。
 *
 * 手法（最小变更）：
 * - `UPDATE world_subtypes SET name / updated_at` 按
 *   `entity_type = 'faction' AND preset_key = 'alliance'` 全书改名存量预设行
 *   （含已软删行：复活仍由 `ensurePresetSubtypes` 的 `INSERT OR IGNORE` 口径决定，
 *   本迁移不碰 `deleted_at`；自定义分类 `preset_key = ''` 不在匹配内，不动）；
 * - 唯一键为 `(book_id, entity_type, name)`，改名后仍满足「一书一类型一名一行」，
 *   不新增、不删除任何行。
 *
 * 幂等：settings 键 `worldFaction:allianceRename:v1` 守卫（只执行一次）。
 * 整体事务包裹，任一步失败即回滚且不置键，下次启动自动重试。
 *
 * 调用位置：`database/index.ts` 的 `getDb()`，在 `migrateWorldDemonicDrop`
 * （势力分类行已收敛）之后、种子 / 教学书之前。新库由 `PRESET_WORLD_SUBTYPES`
 * 直接播新名，本迁移仅收敛老库。
 */

/** 一次性迁移守卫键。 */
const ALLIANCE_RENAME_KEY = 'worldFaction:allianceRename:v1'

/** 改名的实体类型 / 预设路由键 / 新展示名。 */
const ENTITY_TYPE = 'faction'
const PRESET_KEY = 'alliance'
const NEW_NAME = '联盟'

/** 毫秒精度时间戳（与 `worldSubtypes.ts` 的分类读写口径一致）。 */
const NOW = `strftime('%Y-%m-%d %H:%M:%f', 'now')`

/** 写入迁移守卫键（迁移内直读写，避免重入 `getDb()`）。 */
function markMigrationDone(instance: Database.Database): void {
  instance
    .prepare(
      `INSERT INTO settings (key, value) VALUES (?, '1')
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .run(ALLIANCE_RENAME_KEY)
}

/** 执行迁移（幂等）。 */
export function migrateWorldAllianceRename(instance: Database.Database): void {
  const done = instance.prepare('SELECT 1 FROM settings WHERE key = ?').get(ALLIANCE_RENAME_KEY)
  if (done) return

  instance.transaction(() => {
    // 分类表缺失时此语句抛错，故先探测（与 `migrateWorldDemonicDrop` 同口径）。
    const hasSubtypes = instance
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'world_subtypes'")
      .get()
    if (hasSubtypes) {
      instance
        .prepare(
          `UPDATE world_subtypes
           SET name = ?, updated_at = ${NOW}
           WHERE entity_type = ? AND preset_key = ?`
        )
        .run(NEW_NAME, ENTITY_TYPE, PRESET_KEY)
    }
    // 置迁移键（与改名同事务，失败一并回滚）。
    markMigrationDone(instance)
  })()
}
