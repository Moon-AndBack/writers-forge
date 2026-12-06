/**
 * 教学书种子的版本与变更日志（`chapterSeed.ts` 的配套文档模块）。
 *
 * 单独成文件的原因：AGENTS §3 规定单文件 ≤500 行；日志随每批功能增长，
 * 故本文件只保留**当前版本 + 上一版**摘要，历史逐版记录全部放在文档目录：
 * `docs/seed-changelog/`（v3 → v215，按区间分文件，索引见该目录 README）。
 *
 * 追溯旧版本、确认某功能由哪一版引入，请查上述文档；本文件不参与种子重建。
 *
 * **新增版本时**：在下方追加摘要；本文件出现第 3 条时，把最旧一条迁到
 * `docs/seed-changelog/` 对应区间（必要时新建区间文件并在 README 登记）。
 */

/** 当前种子契约版本：`chapterSeed.ts` 的 `MIGRATION_KEY` 由此拼出（升版本 = 老库强制重灌）。 */
export const CHAPTER_SEED_VERSION = 'v217'

/**
 * 最近版本变更日志（v217 / v216；更早版本见 `docs/seed-changelog/`）。
 *
 * `v217`（境界体系回退普通版）：删除 B-lite 的 `world_power_structure` /
 * `world_power_realm` 两表与右栏结构编辑，境界体系右栏不再渲染上卡，只保留
 * 富文本正文。三套演示体系（文心九境 / 百艺殊途 / 果位与闰位）删除结构数据，
 * 正文改为纯正文描述。教学书卷五第 9 章与大纲速查同步回退；老库结构表由
 * `worldPowerStructureDropOut.ts` 一次性 DROP（守卫键
 * `worldPower:structureDropOut:v1`）。升版本重灌教学书并重播演示实体。
 *
 * `v216`（教学书文案对齐批）：右栏实体只读详情描述删除已下线的「物品的品阶等
 * 分类字段」，改为「类型与类别、别名、首次与最后登场、全部关系，以及富文本正文」；
 * 断简盟演示正文的联盟专属字段改为「组织形式 / 成员数 / 目标 / 自由度」，与
 * `world_alliance` 列义一致。同批 `world_overview` 仅重建物理列序
 * （`entity_id` / `epoch` / `scale` / `population`），数据保留。无教学书结构变化；
 * 升版本重灌教学书并重播演示实体。
 *
 * v215 已迁至 `docs/seed-changelog/v215.md`；v214 及更早版本见该目录 README。
 */
