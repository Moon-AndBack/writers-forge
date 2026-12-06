import type Database from 'better-sqlite3'

/**
 * 一次性迁移：下线世界观「世界规则」（`preset_key = 'ruleset'`）。
 *
 * 背景（用户确认，旧数据一律丢弃）：世界观预设只剩五类
 * （世界概况 / 地理环境 / 文化背景 / 种族生物 / 经济体系），`world_ruleset` 整表丢弃；
 * 各书残留的 ruleset 预设分类行按书软删（`deleted_at`），否则分类下拉仍会列出
 * 一个无背表分类（`listWorldSubtypes` 只返回未软删行，软删后自然收敛）。
 *
 * 手法（对齐 `worldDemonicDrop.ts`）：
 * - `DROP TABLE IF EXISTS world_ruleset`（子表主键 FK 指向 `world_entities`，
 *   无反向依赖，删除顺序无关）；
 * - `UPDATE world_subtypes SET deleted_at / updated_at` 按
 *   `entity_type = 'worldview' AND preset_key = 'ruleset'` 全书软删残留预设行
 *   （已软删行不受影响；自定义分类不动）；
 * - 挂在 ruleset 分类下的旧实体行保留（`subtype_id` 指向已软删分类，读路径按
 *   未分类 / 非法处理，与既有「预设分类被软删」语义一致），仅专属字段随表丢弃。
 *
 * 幂等：settings 键 `worldview:rulesetDrop:v1` 守卫（只执行一次）。
 * 整体事务包裹，任一步失败即回滚且不置键，下次启动自动重试。
 *
 * 调用位置：`database/index.ts` 的 `getDb()`，在
 * `migrateWorldDemonicDrop`（同类预设下线已跑完）之后、
 * 种子 / 教学书之前。`worldChecks` 的显式表清单与
 * `expectedWorldviewSubtypes` 已去 `world_ruleset`，无需另改。
 */

/** 一次性迁移守卫键。 */
const RULESET_DROP_KEY = 'worldview:rulesetDrop:v1'

/** 下线的子表 / 预设路由键 / 实体类型。 */
const TABLE = 'world_ruleset'
const PRESET_KEY = 'ruleset'
const ENTITY_TYPE = 'worldview'

/** 毫秒精度时间戳（与 `worldSubtypes.ts` 的分类读写口径一致）。 */
const NOW = `strftime('%Y-%m-%d %H:%M:%f', 'now')`

/** 写入迁移守卫键（迁移内直读写，避免重入 `getDb()`）。 */
function markMigrationDone(instance: Database.Database): void {
  instance
    .prepare(
      `INSERT INTO settings (key, value) VALUES (?, '1')
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .run(RULESET_DROP_KEY)
}

/** 执行迁移（幂等）。 */
export function migrateWorldRulesetDrop(instance: Database.Database): void {
  const done = instance.prepare('SELECT 1 FROM settings WHERE key = ?').get(RULESET_DROP_KEY)
  if (done) return

  instance.transaction(() => {
    // 1) 下线世界规则专属子表（物理法则 / 魔法法则 / 禁忌 / 边界按用户确认丢弃）。
    instance.exec(`DROP TABLE IF EXISTS ${TABLE}`)
    // 2) 按书软删残留的 ruleset 预设分类行（分类表缺失时此语句抛错，故先探测）。
    const hasSubtypes = instance
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'world_subtypes'")
      .get()
    if (hasSubtypes) {
      instance
        .prepare(
          `UPDATE world_subtypes
           SET deleted_at = ${NOW}, updated_at = ${NOW}
           WHERE entity_type = ? AND preset_key = ?
             AND deleted_at IS NULL`
        )
        .run(ENTITY_TYPE, PRESET_KEY)
    }
    // 3) 置迁移键（与删表 / 软删同事务，失败一并回滚）。
    markMigrationDone(instance)
  })()
}
