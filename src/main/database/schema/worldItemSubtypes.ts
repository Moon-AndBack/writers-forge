import type Database from 'better-sqlite3'

/**
 * 统一设定库 schema · 物品功法六种子类专属子表（批 L1）。
 *
 * 背景：物品功法（`entity_type='item'`）的六种预设子类（武器 / 功法 / 丹药 / 天赋 / 装备 /
 * 材料）各有专属字段，沿用世界观批 K1 的**每类独立子表**范式（强类型列）；子类真源为
 * `world_entities.subtype_id` → `world_subtypes(preset_key)`（第 4 批）。未命中预设子类时
 * 改由 `world_custom` 承载自由字段，**不写**本文件任何子表。
 *
 * 结构：6 张一对一子表，主键 = `world_entities.id`，FK CASCADE 随主行物理删除；
 * 字段均为 TEXT NOT NULL DEFAULT ''。触发器不区分子类，专属子表由数据层按 `preset_key`
 * 手动 INSERT / UPDATE / DELETE（`worldEntitySubtypeFields.ts`）。
 *
 * 字段口径：只有各子类清单字段，全部以 `tier`（品阶）等阶开头；不再有通用
 * `grade`（显示标签）/ `rank`（可比较档位）列。装备 `defense`（防御力）已由
 * `buff`（增益属性）取代，材料 `grade_label`（品级）已下线；老库的 `grade` / `rank`
 * 由 `database/worldItemGradeRankDrop.ts` 一次性删除（历史值丢弃）。
 */

/**
 * 物品功法子类的 **`preset_key`** → 专属子表名（数据层 / 自检共用）。
 *
 * 第 4 批起键为 `world_subtypes.preset_key`（ASCII 稳定键），不再使用中文名称。
 */
export const ITEM_SUBTYPE_TABLES: Readonly<Record<string, string>> = {
  weapon: 'world_weapon',
  skill: 'world_skill',
  pill: 'world_pill',
  talent: 'world_talent',
  equipment: 'world_equipment',
  material: 'world_material'
}

export function createWorldItemSubtypesSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS world_weapon (
      entity_id INTEGER PRIMARY KEY REFERENCES world_entities(id) ON DELETE CASCADE,
      tier TEXT NOT NULL DEFAULT '',
      attack TEXT NOT NULL DEFAULT '',
      durability TEXT NOT NULL DEFAULT '',
      weight TEXT NOT NULL DEFAULT '',
      material TEXT NOT NULL DEFAULT ''
    )
  `)
  db.exec(`
    CREATE TABLE IF NOT EXISTS world_skill (
      entity_id INTEGER PRIMARY KEY REFERENCES world_entities(id) ON DELETE CASCADE,
      tier TEXT NOT NULL DEFAULT '',
      practice TEXT NOT NULL DEFAULT '',
      cost TEXT NOT NULL DEFAULT '',
      requirement TEXT NOT NULL DEFAULT ''
    )
  `)
  db.exec(`
    CREATE TABLE IF NOT EXISTS world_pill (
      entity_id INTEGER PRIMARY KEY REFERENCES world_entities(id) ON DELETE CASCADE,
      tier TEXT NOT NULL DEFAULT '',
      effect TEXT NOT NULL DEFAULT '',
      side_effect TEXT NOT NULL DEFAULT '',
      difficulty TEXT NOT NULL DEFAULT '',
      shelf_life TEXT NOT NULL DEFAULT ''
    )
  `)
  db.exec(`
    CREATE TABLE IF NOT EXISTS world_talent (
      entity_id INTEGER PRIMARY KEY REFERENCES world_entities(id) ON DELETE CASCADE,
      tier TEXT NOT NULL DEFAULT '',
      talent_type TEXT NOT NULL DEFAULT '',
      awaken_condition TEXT NOT NULL DEFAULT '',
      growth TEXT NOT NULL DEFAULT '',
      limitation TEXT NOT NULL DEFAULT ''
    )
  `)
  db.exec(`
    CREATE TABLE IF NOT EXISTS world_equipment (
      entity_id INTEGER PRIMARY KEY REFERENCES world_entities(id) ON DELETE CASCADE,
      tier TEXT NOT NULL DEFAULT '',
      buff TEXT NOT NULL DEFAULT '',
      slot TEXT NOT NULL DEFAULT '',
      set_bonus TEXT NOT NULL DEFAULT '',
      durability TEXT NOT NULL DEFAULT ''
    )
  `)
  db.exec(`
    CREATE TABLE IF NOT EXISTS world_material (
      entity_id INTEGER PRIMARY KEY REFERENCES world_entities(id) ON DELETE CASCADE,
      tier TEXT NOT NULL DEFAULT '',
      usage TEXT NOT NULL DEFAULT '',
      origin TEXT NOT NULL DEFAULT '',
      reserve TEXT NOT NULL DEFAULT ''
    )
  `)
}
