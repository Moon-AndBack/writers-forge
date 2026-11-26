import type Database from 'better-sqlite3'
import type { CharacterBirthAnchor } from './worldEntityTypes'

/**
 * 统一设定库 · 角色出生年读写（`world_character_age`）。
 *
 * 每条时间线独立存一个**带符号出生年**：
 * - 口径与剧情场景一致（纪前为负 / 元年 0 / 纪后为正）；
 * - 展示文案由渲染层统一格式化为「纪前 N 年 / 元年 / 纪后 N 年」，数据层只存整数；
 * - 主键 `(entity_id, timeline_id)` 保证同一实体同一条时间线只有一个出生年。
 *
 * 写路径为**全量替换**（先删后插），空数组等价于清除；由调用方事务包裹。
 */
export function loadCharacterBirths(
  db: Database.Database,
  entityId: number
): CharacterBirthAnchor[] {
  const rows = db
    .prepare(
      `SELECT timeline_id AS timelineId, birth_year AS birthYear
       FROM world_character_age WHERE entity_id = ? ORDER BY timeline_id`
    )
    .all(entityId) as CharacterBirthAnchor[]
  return rows
}

/**
 * 批量读角色出生年（`entity_id → CharacterBirthAnchor[]`，一条 IN 查询）。
 *
 * 列表 / 关系摘要等批量路径使用，避免逐角色 N+1；没有出生年的 id 返回空数组，
 * 保证调用方可以直接 `map.get(id) ?? []`。
 */
export function loadCharacterBirthsMap(
  db: Database.Database,
  ids: readonly number[]
): Map<number, CharacterBirthAnchor[]> {
  const result = new Map<number, CharacterBirthAnchor[]>()
  if (ids.length === 0) return result
  const placeholders = ids.map(() => '?').join(', ')
  const rows = db
    .prepare(
      `SELECT entity_id AS entityId, timeline_id AS timelineId, birth_year AS birthYear
       FROM world_character_age WHERE entity_id IN (${placeholders})
       ORDER BY entity_id, timeline_id`
    )
    .all(...ids) as Array<CharacterBirthAnchor & { entityId: number }>
  for (const row of rows) {
    const birth: CharacterBirthAnchor = { timelineId: row.timelineId, birthYear: row.birthYear }
    const list = result.get(row.entityId)
    if (list) list.push(birth)
    else result.set(row.entityId, [birth])
  }
  for (const id of ids) {
    if (!result.has(id)) result.set(id, [])
  }
  return result
}

/** 全量替换某角色的出生年（空数组 = 清除；按 `timeline_id` 去重，后项覆盖前项）。 */
export function replaceCharacterBirths(
  db: Database.Database,
  entityId: number,
  births: readonly CharacterBirthAnchor[]
): void {
  db.prepare('DELETE FROM world_character_age WHERE entity_id = ?').run(entityId)
  if (births.length === 0) return
  const byTimeline = new Map<string, CharacterBirthAnchor>()
  for (const birth of births) byTimeline.set(birth.timelineId, birth)
  const insert = db.prepare(
    `INSERT INTO world_character_age (entity_id, timeline_id, birth_year)
     VALUES (?, ?, ?)`
  )
  for (const birth of byTimeline.values()) {
    insert.run(entityId, birth.timelineId, birth.birthYear)
  }
}
