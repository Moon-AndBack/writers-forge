import type Database from 'better-sqlite3'
import { logger } from '../logger'

/**
 * 预设子类「改名 + 改路由键」的共享实现（角色四条 / 势力联盟各调用一次）。
 *
 * 唯一键 `world_subtypes(book_id, entity_type, name)` 不区分软删行：若某书已存在与
 * 新展示名同名的自定义分类，直接 `UPDATE` 会触发唯一约束并回滚整个迁移。
 * 兜底策略（按书逐条处理，绝不让启动失败）：
 * - 占用行是**自定义分类**：把 `world_entities.subtype_id`（含软删实体）改指目标预设行，
 *   再物理删除该自定义行（软删仍占用唯一键，必须物理删除）；
 * - 占用行是**其它预设分类**：跳过该书改名并 `log.warn`，保留现状等待人工处理。
 *
 * 改名成功后同一事务内同步 `chip_colors.preset_key`（旧键 → 新键），失败由外层事务回滚。
 */

/** 日志 scope（与数据库装配层一致）。 */
const log = logger.scope('db')

/** 毫秒精度时间戳（与 `worldSubtypes.ts` 的分类读写口径一致）。 */
const NOW = `strftime('%Y-%m-%d %H:%M:%f', 'now')`

/** 单次改名规格。 */
export interface WorldSubtypeRenameSpec {
  /** 实体类型（`world_subtypes.entity_type`）。 */
  entityType: 'character' | 'faction'
  /** 旧预设路由键。 */
  oldKey: string
  /** 新预设路由键。 */
  newKey: string
  /** 新展示名。 */
  newName: string
}

/** 是否已建表（老库升级路径上 `chip_colors` 可能晚于本迁移创建）。 */
function tableExists(instance: Database.Database, table: string): boolean {
  return (
    instance.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) !==
    undefined
  )
}

/**
 * 同步胶囊配色路由键（`chip_colors` 不存在时跳过）。
 *
 * `UPDATE OR REPLACE`：若新键行已存在（极端的半迁移库），以旧键行的配色覆盖新键行，
 * 避免唯一约束 `(scope, module, preset_key)` 让迁移失败。旧键与新键相同时为空操作。
 */
function migrateChipColorKeys(
  instance: Database.Database,
  module: 'character' | 'faction',
  oldKey: string,
  newKey: string
): void {
  if (oldKey === newKey || !tableExists(instance, 'chip_colors')) return
  const result = instance
    .prepare(`UPDATE OR REPLACE chip_colors SET preset_key = ? WHERE module = ? AND preset_key = ?`)
    .run(newKey, module, oldKey)
  if (Number(result.changes) > 0) {
    log.info('胶囊配色预设键已迁移', { module, oldKey, newKey, rows: result.changes })
  }
}

/**
 * 执行一次预设子类改名 + 改键（调用方负责事务与守卫键）。
 *
 * 幂等：目标行已改名（旧键查不到）时无事可做；重复调用不会新增 / 重复改名。
 */
export function renameWorldSubtypePreset(
  instance: Database.Database,
  spec: WorldSubtypeRenameSpec
): void {
  const { entityType, oldKey, newKey, newName } = spec

  if (tableExists(instance, 'world_subtypes')) {
    // 每书只取一条旧预设行（正常库唯一；异常重复行留给后续人工处理）。
    const presetRows = instance
      .prepare(
        `SELECT MIN(id) AS id, book_id AS bookId
         FROM world_subtypes
         WHERE entity_type = ? AND preset_key = ?
         GROUP BY book_id`
      )
      .all(entityType, oldKey) as Array<{ id: number; bookId: string }>

    const findConflict = instance.prepare(
      `SELECT id, is_custom AS isCustom FROM world_subtypes
       WHERE book_id = ? AND entity_type = ? AND name = ? AND id <> ?`
    )
    const renamePreset = instance.prepare(
      `UPDATE world_subtypes
       SET name = ?, preset_key = ?, updated_at = ${NOW}
       WHERE id = ?`
    )
    const reassignEntities = instance.prepare(
      'UPDATE world_entities SET subtype_id = ? WHERE subtype_id = ?'
    )
    const deleteConflict = instance.prepare('DELETE FROM world_subtypes WHERE id = ?')

    for (const preset of presetRows) {
      const conflict = findConflict.get(preset.bookId, entityType, newName, preset.id) as
        { id: number; isCustom: number } | undefined

      if (!conflict) {
        renamePreset.run(newName, newKey, preset.id)
        continue
      }

      if (conflict.isCustom !== 1) {
        // 其它预设分类占用了新名：跳过该书，保留旧预设名，启动不失败。
        log.warn('预设子类改名冲突（被其它预设占用），已跳过', {
          entityType,
          oldKey,
          newKey,
          bookId: preset.bookId,
          conflictId: conflict.id
        })
        continue
      }

      // 自定义分类占用新名：实体（含软删行）改指预设行 → 物理删除占用行 → 预设改名。
      reassignEntities.run(preset.id, conflict.id)
      deleteConflict.run(conflict.id)
      renamePreset.run(newName, newKey, preset.id)
      log.warn('预设子类改名冲突，占用自定义分类已合并到预设行', {
        entityType,
        oldKey,
        newKey,
        bookId: preset.bookId,
        conflictId: conflict.id
      })
    }
  }

  migrateChipColorKeys(instance, entityType, oldKey, newKey)
}
