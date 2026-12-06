import type Database from 'better-sqlite3'

/**
 * 一次性迁移：角色四条预设子类改名并同步改路由键。
 *
 * 背景（用户确认，仅改名 / 改键）：
 * - 主角 → 核心人物（`character-lead` → `character-core`）
 * - 配角 → 主要人物（`character-support` → `character-primary`）
 * - 龙套 → 次要人物（`character-extra` → `character-secondary`）
 * - 反派 → 背景人物（`character-villain` → `character-background`）
 *
 * `sortOrder` 0–3、配色色值与 21 条预设总数均不变；配色 / 字段路由都按
 * `preset_key` 匹配，故键与展示名必须在同一事务内一起改。实体挂载
 * （`subtype_id` 外键）不动。
 *
 * 手法（最小变更）：
 * - 按 `entity_type = 'character' AND preset_key = 旧键` 全书 UPDATE 存量预设行
 *   （含已软删行：复活仍由 `ensurePresetSubtypes` 的 `INSERT OR IGNORE` 口径决定，
 *   本迁移不碰 `deleted_at`；自定义分类 `preset_key = ''` 不在匹配内，不动）；
 * - 不新增、不删除任何行，也不改 `subtype_id`。
 *
 * 唯一键为 `(book_id, entity_type, name)`：若某书已存在与新展示名同名的自定义分类，
 * 直接 UPDATE 会触发唯一约束并回滚整个事务。按用户要求**不做**交换 / 跳过兜底，
 * 冲突库需人工处理后再启动。
 *
 * 幂等：settings 键 `worldCharacter:subtypeRename:v1` 守卫（只执行一次）。
 * 整体事务包裹，任一步失败即回滚且不置键，下次启动自动重试。
 *
 * 调用位置：`database/index.ts` 的 `getDb()`，在
 * `migrateWorldSubtypeCharacterSplit`（四条预设已存在、旧单条「角色」已下线）之后、
 * `resetChapterDataOnce` 与种子之前。新库由 `PRESET_WORLD_SUBTYPES` 直接播新名，
 * 本迁移只收敛老库。
 */

/** 一次性迁移守卫键。 */
const CHARACTER_SUBTYPE_RENAME_KEY = 'worldCharacter:subtypeRename:v1'

/** 旧键 → 新键 / 新展示名（顺序即 `sortOrder`）。 */
const CHARACTER_RENAMES = [
  { oldKey: 'character-lead', newKey: 'character-core', newName: '核心人物' },
  { oldKey: 'character-support', newKey: 'character-primary', newName: '主要人物' },
  { oldKey: 'character-extra', newKey: 'character-secondary', newName: '次要人物' },
  { oldKey: 'character-villain', newKey: 'character-background', newName: '背景人物' }
] as const

/** 毫秒精度时间戳（与 `worldSubtypes.ts` 的分类读写口径一致）。 */
const NOW = `strftime('%Y-%m-%d %H:%M:%f', 'now')`

/** 写入迁移守卫键（迁移内直读写，避免重入 `getDb()`）。 */
function markMigrationDone(instance: Database.Database): void {
  instance
    .prepare(
      `INSERT INTO settings (key, value) VALUES (?, '1')
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .run(CHARACTER_SUBTYPE_RENAME_KEY)
}

/** 执行迁移（幂等）。 */
export function migrateWorldCharacterSubtypeRename(instance: Database.Database): void {
  const done = instance
    .prepare('SELECT 1 FROM settings WHERE key = ?')
    .get(CHARACTER_SUBTYPE_RENAME_KEY)
  if (done) return

  instance.transaction(() => {
    // 分类表缺失时此语句抛错，故先探测（与 `migrateWorldAllianceRename` 同口径）。
    const hasSubtypes = instance
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'world_subtypes'")
      .get()
    if (hasSubtypes) {
      const rename = instance.prepare(
        `UPDATE world_subtypes
         SET name = ?, preset_key = ?, updated_at = ${NOW}
         WHERE entity_type = 'character' AND preset_key = ?`
      )
      for (const { oldKey, newKey, newName } of CHARACTER_RENAMES) {
        rename.run(newName, newKey, oldKey)
      }
    }
    // 置迁移键（与改名同事务，失败一并回滚）。
    markMigrationDone(instance)
  })()
}
