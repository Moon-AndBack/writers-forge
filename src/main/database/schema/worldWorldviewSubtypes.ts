import type Database from 'better-sqlite3'

/**
 * 统一设定库 schema · 世界观五种子类专属子表（批 K1）。
 *
 * 背景：世界观（`entity_type='worldview'`）的五种预设子类（世界概况 / 地理环境 / 文化背景 /
 * 种族生物 / 经济体系）各有专属字段，采用**每类独立子表**（强类型列）；
 * 用户自定义子类仅保留主表通用字段（`world_worldview` 空壳表已于第 3 批下线）。
 * 第 4 批起路由键为 `world_subtypes.preset_key`（overview / geography / culture /
 * race / economy）。
 *
 * 结构：5 张一对一子表，主键 = `world_entities.id`，FK CASCADE 随主行物理删除；
 * 字段均为 TEXT NOT NULL DEFAULT ''。触发器不区分子类，专属子表由数据层按 `preset_key`
 * 手动 INSERT / UPDATE / DELETE（`worldEntities.ts`）。
 */
export function createWorldviewSubtypesSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS world_overview (
      entity_id INTEGER PRIMARY KEY REFERENCES world_entities(id) ON DELETE CASCADE,
      scale TEXT NOT NULL DEFAULT '',
      population TEXT NOT NULL DEFAULT '',
      epoch TEXT NOT NULL DEFAULT ''
    )
  `)
  db.exec(`
    CREATE TABLE IF NOT EXISTS world_geography (
      entity_id INTEGER PRIMARY KEY REFERENCES world_entities(id) ON DELETE CASCADE,
      climate TEXT NOT NULL DEFAULT '',
      area TEXT NOT NULL DEFAULT '',
      terrain TEXT NOT NULL DEFAULT ''
    )
  `)
  db.exec(`
    CREATE TABLE IF NOT EXISTS world_culture (
      entity_id INTEGER PRIMARY KEY REFERENCES world_entities(id) ON DELETE CASCADE,
      language TEXT NOT NULL DEFAULT '',
      customs TEXT NOT NULL DEFAULT '',
      religion TEXT NOT NULL DEFAULT ''
    )
  `)
  db.exec(`
    CREATE TABLE IF NOT EXISTS world_race (
      entity_id INTEGER PRIMARY KEY REFERENCES world_entities(id) ON DELETE CASCADE,
      lifespan TEXT NOT NULL DEFAULT '',
      body_size TEXT NOT NULL DEFAULT '',
      reproduction TEXT NOT NULL DEFAULT '',
      habits TEXT NOT NULL DEFAULT ''
    )
  `)
  db.exec(`
    CREATE TABLE IF NOT EXISTS world_economy (
      entity_id INTEGER PRIMARY KEY REFERENCES world_entities(id) ON DELETE CASCADE,
      currency TEXT NOT NULL DEFAULT '',
      tax_rate TEXT NOT NULL DEFAULT '',
      trade_routes TEXT NOT NULL DEFAULT '',
      resources TEXT NOT NULL DEFAULT ''
    )
  `)
}
