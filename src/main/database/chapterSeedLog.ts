/**
 * 教学书种子的版本与变更日志（`chapterSeed.ts` 的配套文档模块）。
 *
 * 单独成文件的原因：AGENTS §3 规定单文件 ≤500 行；日志随每批功能增长，
 * 故本文件只保留**当前版本 + 上一版**摘要，历史逐版记录全部放在文档目录：
 * `docs/seed-changelog/`（v3 → v207，按区间分文件，索引见该目录 README）。
 *
 * 追溯旧版本、确认某功能由哪一版引入，请查上述文档；本文件不参与种子重建。
 *
 * **新增版本时**：在下方追加摘要；本文件出现第 3 条时，把最旧一条迁到
 * `docs/seed-changelog/` 对应区间（必要时新建区间文件并在 README 登记）。
 */

/** 当前种子契约版本：`chapterSeed.ts` 的 `MIGRATION_KEY` 由此拼出（升版本 = 老库强制重灌）。 */
export const CHAPTER_SEED_VERSION = 'v209'

/**
 * 最近版本变更日志（v209 / v208；更早版本见 `docs/seed-changelog/`）。
 *
 * `v209`（境界体系子表下线批）：`world_power_system` 整表 DROP（`kind` 为唯一业务列，
 * 旧数据丢弃），`power_system` 实体此后零字段，走现有空态。老库由一次性迁移
 * `worldPowerSystemDropDown.ts`（守卫键 `worldPowerSystem:dropTable:v1`）收敛并重建
 * 触发器（只保留 `world_character` 分支）。演示实体 3 条境界体系去 `kind` 并把
 * 「体系类型为…」写进正文，教学书境界体系章 / 大纲速查同步改为空态口径。有 DROP
 * 迁移在先，升版本重灌教学书并重播演示实体。
 *
 * `v208`（势力改名批）：势力预设子类「散修联盟」改名「联盟」，
 * `preset_key = 'alliance'`、专属子表与配色路由不变；新库直接播新名，老库由
 * 一次性迁移 `worldAllianceRename.ts`（守卫键 `worldFaction:allianceRename:v1`）
 * 按书 UPDATE 存量预设行（不增删行）。演示实体断简盟的子类名与简不孤 /
 * 抄书阁 / 断简盟正文、教学书势力五类文案同步改名。有改名迁移在先，升版本
 * 重灌教学书并重播演示实体。
 *
 * v207 已迁至 `docs/seed-changelog/v207.md`。
 */
