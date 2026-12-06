import type Database from 'better-sqlite3'

/**
 * 一次性迁移：下线势力「魔教」（`preset_key = 'demonic'`）。
 *
 * 背景（用户确认，旧数据一律丢弃）：C 批终版势力只剩五类
 * （宗门 / 家族 / 王朝 / 商会 / 联盟），`world_demonic` 整表丢弃；
 * 各书残留的魔教预设分类行按书软删（`deleted_at`），否则分类下拉仍会列出
 * 一个无背表分类（`listWorldSubtypes` 只返回未软删行，软删后自然收敛）。
 *
 * 手法（最小变更）：
 * - `DROP TABLE IF EXISTS world_demonic`（子表主键 FK 指向 `world_entities`，
 *   无反向依赖，删除顺序无关）；
 * - `UPDATE world_subtypes SET deleted_at / updated_at` 按
 *   `entity_type = 'faction' AND preset_key = 'demonic'` 全书软删残留预设行
 *   （已软删行不受影响；自定义分类不动）；
 * - 挂在魔教分类下的旧实体行保留（`subtype_id` 指向已软删分类，读路径按
 *   未分类 / 非法处理，与既有「预设分类被软删」语义一致），仅专属字段随表丢弃。
 *
 * 幂等：settings 键 `worldFaction:demonicDrop:v1` 守卫（只执行一次）。
 * 整体事务包裹，任一步失败即回滚且不置键，下次启动自动重试。
 *
 * 调用位置：`database/index.ts` 的 `getDb()`，在
 * `createWorldFactionSubtypesSchema`（新库不再建 `world_demonic`）之后、
 * 种子 / 教学书之前。`worldChecks` 经 `Object.values(FACTION_SUBTYPE_TABLES)`
 * 自动收敛，无需另改。
 */

/** 一次性迁移守卫键。 */
const DEMONIC_DROP_KEY = 'worldFaction:demonicDrop:v1'

/** 下线的子表 / 预设路由键。 */
const TABLE = 'world_demonic'
const PRESET_KEY = 'demonic'

/** 毫秒精度时间戳（与 `worldSubtypes.ts` 的分类读写口径一致）。 */
const NOW = `strftime('%Y-%m-%d %H:%M:%f', 'now')`

/** 写入迁移守卫键（迁移内直读写，避免重入 `getDb()`）。 */
function markMigrationDone(instance: Database.Database): void {
  instance
    .prepare(
      `INSERT INTO settings (key, value) VALUES (?, '1')
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .run(DEMONIC_DROP_KEY)
}

/** 执行迁移（幂等）。 */
export function migrateWorldDemonicDrop(instance: Database.Database): void {
  const done = instance.prepare('SELECT 1 FROM settings WHERE key = ?').get(DEMONIC_DROP_KEY)
  if (done) return

  instance.transaction(() => {
    // 1) 下线魔教专属子表（历史教义 / 仪式 / 禁忌 / 势力范围按用户确认丢弃）。
    instance.exec(`DROP TABLE IF EXISTS ${TABLE}`)
    // 2) 按书软删残留的魔教预设分类行（分类表缺失时此语句抛错，故先探测）。
    const hasSubtypes = instance
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'world_subtypes'")
      .get()
    if (hasSubtypes) {
      instance
        .prepare(
          `UPDATE world_subtypes
           SET deleted_at = ${NOW}, updated_at = ${NOW}
           WHERE entity_type = 'faction' AND preset_key = ?
             AND deleted_at IS NULL`
        )
        .run(PRESET_KEY)
    }
    // 3) 置迁移键（与删表 / 软删同事务，失败一并回滚）。
    markMigrationDone(instance)
  })()
}
