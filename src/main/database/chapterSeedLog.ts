/**
 * 教学书种子的版本与变更日志（`chapterSeed.ts` 的配套文档模块）。
 *
 * 单独成文件的原因：AGENTS §3 规定单文件 ≤500 行；日志随每批功能增长，
 * 故本文件只保留**当前版本 + 上一版**摘要，历史逐版记录全部放在文档目录：
 * `docs/seed-changelog/`（v3 → v210，按区间分文件，索引见该目录 README）。
 *
 * 追溯旧版本、确认某功能由哪一版引入，请查上述文档；本文件不参与种子重建。
 *
 * **新增版本时**：在下方追加摘要；本文件出现第 3 条时，把最旧一条迁到
 * `docs/seed-changelog/` 对应区间（必要时新建区间文件并在 README 登记）。
 */

/** 当前种子契约版本：`chapterSeed.ts` 的 `MIGRATION_KEY` 由此拼出（升版本 = 老库强制重灌）。 */
export const CHAPTER_SEED_VERSION = 'v212'

/**
 * 最近版本变更日志（v212 / v211；更早版本见 `docs/seed-changelog/`）。
 *
 * `v212`（角色右栏出生年标题下线批）：角色右栏出生年块去掉单独区块标题「出生年」
 * （`dossier-detail__label` 行），时间线 / 出生年字段 label 与状态行保留；i18n 成对
 * 删除 `detail.characterAge.title`（zh-CN / en）。纯 UI 文案调整，无数据结构变化；
 * 教学书角色出生年章 / 大纲速查同步改为「区块不再单列标题」，升版本重灌教学书，
 * 演示实体不变。
 *
 * `v211`（角色子类改名批）：角色四条预设由 主角 / 配角 / 龙套 / 反派 改为
 * 核心人物 / 主要人物 / 次要人物 / 背景人物（`sortOrder` 0–3 不变），`preset_key`
 * 同步改为 `character-core` / `character-primary` / `character-secondary` /
 * `character-background`；配色仍按 `preset_key` 路由、色值不变，预设总数仍 21。
 * 老库由一次性迁移 `worldCharacterSubtypeRename.ts`（守卫键
 * `worldCharacter:subtypeRename:v1`）按 `entity_type = 'character' AND
 * preset_key = 旧键` 全书 UPDATE 展示名与路由键（含软删行，不增删行、不动
 * `subtype_id`）；同名自定义分类冲突未做兜底。演示实体子类名与正文类别文案、
 * 教学书子类章 / 大纲速查同步改为新名。升版本重灌教学书并重播演示实体。
 *
 * v210 已迁至 `docs/seed-changelog/v210.md`。
 */
