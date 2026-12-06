# 数据库表分层规范

Writer's Forge 的本地数据全部落在单个 SQLite 文件（`userData/writers-forge.db`），由 better-sqlite3 在 `getDb()` 首次打开时幂等建齐，并在同一次装配中执行一次性结构迁移。本文说明 **53 张表**的分层归属、关键列、子类预设与读写口径。

真源声明：表名 / 列名的唯一真源是 DDL（`src/main/database/index.ts` + `src/main/database/schema/*.ts`，20 个文件），设计侧镜像为 `src/main/database/diagnostics/expected.ts`及其 4 个分片。本文与二者逐字对齐，**任何 DDL 改动须同时改三处**。

## 1. 表来源分布

schema 目录下 20 个文件承载 49 张表；`settings` / `books` / `book_covers` / `book_cover_thumbs` 四张表由 `database/index.ts` 内联建表（`books` 为驼峰列名，与其余域的 snake_case 不同）。

| schema 文件                      | 表                                                                                                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `chapters.ts`                    | `volumes`、`chapters`                                                                                                                                               |
| `paragraphs.ts`                  | `paragraphs`                                                                                                                                                        |
| `outlineItems.ts`                | `outline_items`                                                                                                                                                     |
| `foreshadows.ts`                 | `foreshadows`                                                                                                                                                       |
| `inspirations.ts`                | `inspirations`                                                                                                                                                      |
| `entities.ts`                    | `entities`、`entity_aliases`、`entity_relations`                                                                                                                    |
| `plot.ts`                        | `plot_lines`、`plot_scenes`、`plot_scene_world_entities`                                                                                                            |
| `dailyStats.ts`                  | `daily_stats`                                                                                                                                                       |
| `categories.ts`                  | `categories`                                                                                                                                                        |
| `images.ts`                      | `images`、`image_thumbs`                                                                                                                                            |
| `chipColors.ts`                  | `chip_colors`                                                                                                                                                       |
| `aiChat.ts`                      | `ai_chat_sessions`、`ai_chat_messages`                                                                                                                              |
| `cleanWords.ts`                  | `clean_word_list`                                                                                                                                                   |
| `worldSubtypes.ts`               | `world_subtypes`                                                                                                                                                    |
| `worldEntities.ts`               | `world_entities`、`world_character`、`world_character_age`、`world_texts`、`world_aliases`、`world_tags`、`world_entity_tags`、`world_semantic_codes`、`world_refs` |
| `worldWorldviewSubtypes.ts`      | `world_overview`、`world_geography`、`world_culture`、`world_race`、`world_economy`                                                                                 |
| `worldItemSubtypes.ts`           | `world_weapon`、`world_skill`、`world_pill`、`world_talent`、`world_equipment`、`world_material`                                                                    |
| `worldFactionSubtypes.ts`        | `world_sect`、`world_family`、`world_dynasty`、`world_guild`、`world_alliance`                                                                                      |
| `worldCustom.ts`                 | `world_custom`                                                                                                                                                      |
| `worldPowerStructure.ts`         | `world_power_structure`、`world_power_realm`                                                                                                                        |
| `database/index.ts`（非 schema） | `settings`、`books`、`book_covers`、`book_cover_thumbs`                                                                                                             |

合计：49 + 4 = **53**。注意 `world_entities` 由模板函数 `worldEntitiesTableDdl('world_entities')`（`schema/worldEntities.ts`）生成、`foreshadows` 由 `foreshadowsTableDdl('foreshadows')` 生成，**按 `CREATE TABLE` 字面量做正则会漏表**，统计表数一律以 `EXPECTED_TABLES` 为准。`world_power_system` / `world_demonic` / `world_ruleset` 已整表下线，不在上表。

## 2. 分层总览

| 层              | 表数 | 代表表                                            | 判定依据                                             |
| --------------- | ---- | ------------------------------------------------- | ---------------------------------------------------- |
| L0 基础层       | 16   | `books`、`chapters`、`paragraphs`、`settings`     | 不含统一设定库语义的书稿 / 全局基础数据              |
| L1 主表与附属   | 7    | `world_entities`、`world_subtypes`、`world_texts` | 五类实体共用的身份、分类与通用附属                   |
| L1.5 自定义字段 | 1    | `world_custom`                                    | 用户自建子类的键值行                                 |
| L2 模块子表     | 2    | `world_character`、`world_character_age`          | 模块级扩展表；`world_character_age` 按时间线一对多   |
| L3 子分类表     | 16   | `world_overview` … `world_alliance`               | 按 `preset_key` 路由的一对一强类型子表               |
| L3.5 关系边     | 1    | `world_refs`                                      | 实体间的有向语义边                                   |
| L4 境界专表     | 2    | `world_power_structure`、`world_power_realm`      | 境界体系 B-lite：体系配置 + 境界行，内部关系实时推导 |
| 剧情域          | 3    | `plot_lines`、`plot_scenes`                       | 独立两级结构，不复用卷章                             |
| AI 域           | 2    | `ai_chat_sessions`、`ai_chat_messages`            | 按书归属的对话过程数据                               |
| 旧实体域        | 3    | `entities`、`entity_aliases`、`entity_relations`  | 早期实体 CRUD，仅保留旧链路                          |

分层求和：16 + 7 + 1 + 2 + 16 + 1 + 2 + 3 + 2 + 3 = **53**。

## 3. 各层详细说明

### 3.1 L0 基础层（16 张）

按用途再分四组：全局单例（`settings`、`daily_stats`、`chip_colors`、`clean_word_list`）、书域根（`books`、`book_covers`、`book_cover_thumbs`、`categories`、`images`、`image_thumbs`）、卷章与大纲（`volumes`、`chapters`、`paragraphs`、`outline_items`）、伏笔 / 灵感（`foreshadows`、`inspirations`）。

| 表                  | 关键列                                                                               | 设计意图                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `settings`          | `key`（PK）、`value`、`updated_at`                                                   | 应用级键值配置；语言、迁移守卫键（`*:vN`）均落此表                                           |
| `books`             | `id`（TEXT PK）、`title`、`words`、`chapters`、`progress`、`coverChar`、`coverColor` | 书稿根；**14 列全为驼峰**，无 `author` / `targetWords`                                       |
| `book_covers`       | `bookId`（PK/FK）、`mime`、`data`（BLOB）                                            | 封面二进制独立存表，避免撑大 `books` 行                                                      |
| `book_cover_thumbs` | `book_id`（PK/FK）、`mime`、`bytes`、`data`（BLOB）                                  | 封面缩略图缓存，删书级联删除                                                                 |
| `volumes`           | `kind`（`normal`/`custom`/`group`）、`title`、`sort_order`、`UNIQUE (book_id, id)`   | 卷池三分；复合唯一键供子表做**同书**复合外键                                                 |
| `chapters`          | `volume_id`（NOT NULL）、`kind`、`special_prefix`、`pin`、`status`                   | 每章必属一卷；`pin` 仅特殊章可用（表级 CHECK）；复合外键带上 `book_id` 防跨书挂载            |
| `paragraphs`        | `chapter_id`、`idx`、`text`、`content_json`、`UNIQUE (chapter_id, idx)`              | 正文唯一真源，一段一行；不冗余 `book_id`                                                     |
| `outline_items`     | `kind`（`standalone`/`entry`）、`scope`（`entry`/`volume`）、`text`、`content_json`  | 两层大纲；每卷至多一条卷纲行，由部分唯一索引 `idx_outline_items_volume_scope` 强制           |
| `foreshadows`       | `book_id`、正文 / 大纲 / 回收点三组锚点快照、`status`、`recovery_note`               | 按书隔离；锚点存段落序号 + 原文摘录 + 字符区间，物理删除（`deleted_at` 仅历史兼容）          |
| `inspirations`      | `book_id`、`title`、`content`、`content_json`、`tags`（JSON）、`deleted_at`          | 灵感卡；`content` 为派生纯文本，`content_json` 为块级 Tiptap JSON，`tags` 为 JSON 字符串数组 |
| `daily_stats`       | `date`（PK，本地日历日）、`words`                                                    | 增量流水，`words` 允许为负（跨日删改），展示层 `max(0, …)`                                   |
| `categories`        | `channel`、`parent_id`、`origin_id`、`is_custom`                                     | 官方 + 自定义两级树；`CHECK (channel IS NULL OR channel IN ('male','female','publish'))`     |
| `images`            | `book_id`、`mime`、`bytes`、`data`（BLOB）                                           | 大纲内嵌图片；正文 JSON 只存 id；无软删除                                                    |
| `image_thumbs`      | `image_id`（PK/FK）、`mime`、`bytes`、`width`、`height`、`data`（BLOB）              | 图片缩略图缓存；`width` / `height` 记录原图尺寸，删图级联删除                                |
| `chip_colors`       | `scope`（`preset`/`module`）、`module`、`preset_key`、`bg`、`fg`                     | 胶囊配色真源；`UNIQUE (scope, module, preset_key)` 为隐式索引，不登记命名索引                |
| `clean_word_list`   | `word`（UNIQUE）、`category`、`source`、`enabled`                                    | **全局共享**违禁词表，无 `book_id`；`builtin` 行只能禁用不能删除                             |

### 3.2 L1 主表与附属（7 张）

`world_entities` 是五类实体的统一寻址入口，其余 6 张围绕它做分类、正文、别名、标签与语义码字典。

| 表                     | 关键列                                                                                             | 设计意图                                                                                                                                                                          |
| ---------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `world_entities`       | `uuid`（UNIQUE）、`book_id`、`entity_type`、`subtype_id`、`name`、`revision`、`deleted_at`         | 10 列；`entity_type` CHECK 五类（`worldview`/`character`/`item`/`faction`/`power_system`）；**无 `summary`**、无 `sub_type` 文本列、无 `status`/`source`/`visibility`/`parent_id` |
| `world_subtypes`       | `book_id`、`entity_type`、`name`、`is_custom`、`preset_key`、`UNIQUE (book_id, entity_type, name)` | 子类**唯一真源**；`is_custom = 0` 预设 / `1` 自定义；软删除                                                                                                                       |
| `world_texts`          | `entity_id`（PK）、`body`、`body_json`                                                             | `body` 为派生纯文本（列表 / 搜索 / 字数），`body_json` 为块级 Tiptap JSON；空串 = 未富文本化                                                                                      |
| `world_aliases`        | `entity_id`、`alias`、`kind`、`sort_order`                                                         | `kind` 为自由文本，默认 `other`                                                                                                                                                   |
| `world_tags`           | `book_id`、`name`、`UNIQUE (book_id, name)`                                                        | 按书隔离的标签字典                                                                                                                                                                |
| `world_entity_tags`    | `entity_id`、`tag_id`、`PRIMARY KEY (entity_id, tag_id)`                                           | 多对多连接表                                                                                                                                                                      |
| `world_semantic_codes` | `code`（PK）、`from_type`、`to_type`、`note`                                                       | 关系类型字典；组织 / 通用四码的 `from_type`/`to_type` 为 `NULL`，人物十四码两端均为 `character`（写入校验）；`note` 为未知 / 自定义码的兜底展示名（内置码展示名在渲染层 i18n）    |

### 3.3 L1.5 自定义字段（1 张）

`world_custom`：`PRIMARY KEY (entity_id, field_key)`，其余列为 `field_value`、`sort_order`。键值行式，一实体多行；字段名去空白后 1–64 字符、值 ≤2000 字符、每实体 ≤64 行（主进程校验）。仅 `item` / `faction` 的**自定义**子类写本表，命中预设或未分类都不写。

### 3.4 L2 模块子表（2 张）

与主表一对一（`world_character`，主键 = `world_entities.id`，FK CASCADE）；`world_character_age` 按 `(entity_id, timeline_id)` 一对多记录出生年。第 3 批下线 `world_worldview` / `world_item` / `world_faction`，本批下线 `world_power_system` 后只剩两张：

| 表                    | 关键列                                          | 设计意图                                                                                     |
| --------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `world_character`     | `entity_id`（PK/FK）、`gender`                  | 角色模块级字段：性别（预设 code 或自定义原文）；角色仍有 4 个预设子类，但**无角色专属子表**  |
| `world_character_age` | `entity_id` + `timeline_id`（PK）、`birth_year` | 角色按时间线的出生年（带符号整数：纪前为负 / 元年 0 / 纪后为正）；同一角色可有多条时间线记录 |

`world_character` 的行由触发器保证（见 §8）：只要有 `entity_type='character'` 的主行，就必有对应子行；`world_character_age` 由写入路径按时间线维护。`world_power_system` 已整表下线；`power_system` 实体本身仍无模块子表，其结构落在 L4 两张专表（见 §3.7）。

### 3.5 L3 子分类表（16 张）

一对一强类型子表，按 `world_subtypes.preset_key` 路由；字段除 `entity_id` 外均为 `TEXT NOT NULL DEFAULT ''`。未命中预设时**不写**这些表。

| 组          | 表（关键列）                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 世界观（5） | `world_overview`（`epoch`/`scale`/`population`）、`world_geography`（`climate`/`area`/`terrain`）、`world_culture`（`language`/`customs`/`religion`）、`world_race`（`lifespan`/`body_size`/`reproduction`/`habits`）、`world_economy`（`currency`/`tax_rate`/`trade_routes`/`resources`）                                                                                                                       |
| 物品（6）   | `world_weapon`（`tier`/`attack`/`durability`/`weight`/`material`）、`world_skill`（`tier`/`practice`/`cost`/`requirement`）、`world_pill`（`tier`/`effect`/`side_effect`/`difficulty`/`shelf_life`）、`world_talent`（`tier`/`talent_type`/`awaken_condition`/`growth`/`limitation`）、`world_equipment`（`tier`/`buff`/`slot`/`set_bonus`/`durability`）、`world_material`（`tier`/`usage`/`origin`/`reserve`） |
| 势力（5）   | `world_sect`（`gate`/`disciples`/`heritage`/`precepts`）、`world_family`（`generation`/`family_rules`/`bloodline`/`ancestral_teaching`）、`world_dynasty`（`territory`/`law`/`army`/`capital`）、`world_guild`（`business`/`funds`/`branches`/`reputation`）、`world_alliance`（`form`/`members`/`goal`/`freedom`）                                                                                              |

物品字段：六张子表都只保留各子类清单字段，首列 `tier TEXT`（品阶）；不再有通用品阶 / 档位列（历史下沉迁移写入的两列已由 `worldItemGradeRankDrop` 一次性删除，旧值丢弃）。`world_equipment` 的 `defense` 已由 `buff` 取代。

### 3.6 L3.5 关系边（1 张）

`world_refs`：`from_id`、`to_id`（均 FK `world_entities` CASCADE）、`semantic_code`（FK `world_semantic_codes(code)`）、`role`（补充说明）、`sort_order`、`valid_from`、`valid_to`、`note`、`CHECK (from_id <> to_id)`。三条命名索引分别服务按书、正向（`from_id, semantic_code`）、反向（`to_id, semantic_code`）。写入路径按语义码的 `from_type` / `to_type` 校验端点类型；两端均为角色时另做「同一对人物只允许一条关系」的应用层去重（无库级唯一约束）。

### 3.7 L4 境界专表（2 张）

境界体系 B-lite 结构：`world_power_structure`（一实体一行）+ `world_power_realm`（一实体多行），均为 `CREATE ... IF NOT EXISTS`、无回填。

| 表                      | 关键列                                                                                                                                           | 设计意图                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `world_power_structure` | `entity_id`（PK/FK CASCADE）、`main_type`、`plugins_json`（JSON 数组，`CHECK json_valid`）、`updated_at`                                         | 主大类 6 类 + 附加机制 7 项；`main_type = ''` 表示未配置                                   |
| `world_power_realm`     | `id`、`entity_id`（FK CASCADE）、`name`、`sort_order`、`realm_type`、`parent_realm_id`（自引用 SET NULL）、`requirements`、`cost`、`unique_slot` | 境界行；`realm_type` 为 `sequence` / `branch` / `quota` / `parallel`，`unique_slot` 仅 0/1 |

- **无关系表**：内部父子关系由 `parent_realm_id + sort_order + realm_type` 在 `src/shared/powerSystem.ts` 实时推导，不写 `world_refs`；体系与角色 / 势力等外部实体的关系仍走 `world_refs`。
- **整体替换**：保存时事务内删除该实体全部境界行与结构行，再按提交顺序插入并回填父 id，随后刷新 `world_entities.updated_at` + `revision + 1`。
- **校验**：父环、空名 / 重名、唯一名额冲突、超长文本在数据层拒绝；老库 `power_system` 实体首读返回 `configured = false`，不自动补行。
- **旧表下线**：`world_power_paths` / `world_power_tiers` / `world_power_transitions` / `world_character_powers` 四表在第 6 批 DROP；`world_power_system` 随后整表 DROP，均不在本层计数。

### 3.8 剧情域（3 张）

`plot_lines`（`line_type` 8 型默认 `main`、`line_color` 默认 `purple`、`timeline_id` 默认 `default`、`default_origin`、`deleted_at`）→ `plot_scenes`（`line_id` NOT NULL / FK CASCADE、`time_text`/`time_year`/`time_desc`、`description` 纯文本 + `description_json` 富文本）两级结构；`time_year` 为**带符号整数**（负 = 纪前 / 0 = 元年 / 正 = 纪后，NULL = 未定年），展示层统一格式化为「纪前 N 年 / 元年 / 纪后 N 年」；`plot_scene_world_entities` 为场景 ↔ 设定库实体多对多连接表（`PRIMARY KEY (scene_id, entity_id)`）。剧情域**不复用**卷章与大纲表。

### 3.9 AI 域（2 张）

`ai_chat_sessions`（`book_id`、`provider`、`model`、`title`、`created_at`、`updated_at`）按书归属（与章解耦）；`ai_chat_messages`（`session_id`、`chapter_id` 纯来源标记、`role` CHECK `system`/`user`/`assistant`、`content`、`status`、`action`、`usage_json`、`context_json`）。`context_json` 只存上下文类型 / 字数 / 前段片段，不存全文。无软删除，删除即物理删除并级联。

### 3.10 旧实体域（3 张）

`entities`（`book_id`、`name`、`type`、`description`）、`entity_aliases`、`entity_relations`（`entity_id`、`target_id`、`relation` 为自由文本）。这是统一设定库之前的实体 CRUD 三表，目前仅保留给旧链路；正文实体匹配已改走 `world_entities` + `world_aliases`（见 `database/entities.ts:270-273`），新功能不得再扩这两套并行结构。

## 4. 子类预设清单（21 条）

真源 `database/worldSubtypes.ts` 的 `PRESET_WORLD_SUBTYPES`，由 `ensurePresetSubtypes(bookId)` 按书 `INSERT OR IGNORE` 幂等补齐（每本新书 21 行）。名称为数据常量（不译），`sortOrder` 在各模块内独立从 0 递增。

| 类型         | 名称     | `preset_key`           | 落表                                                       |
| ------------ | -------- | ---------------------- | ---------------------------------------------------------- |
| worldview    | 世界概况 | `overview`             | `world_overview`                                           |
| worldview    | 地理环境 | `geography`            | `world_geography`                                          |
| worldview    | 文化背景 | `culture`              | `world_culture`                                            |
| worldview    | 种族生物 | `race`                 | `world_race`                                               |
| worldview    | 经济体系 | `economy`              | `world_economy`                                            |
| item         | 武器     | `weapon`               | `world_weapon`                                             |
| item         | 功法     | `skill`                | `world_skill`                                              |
| item         | 丹药     | `pill`                 | `world_pill`                                               |
| item         | 天赋     | `talent`               | `world_talent`                                             |
| item         | 装备     | `equipment`            | `world_equipment`                                          |
| item         | 材料     | `material`             | `world_material`                                           |
| faction      | 宗门     | `sect`                 | `world_sect`                                               |
| faction      | 家族     | `family`               | `world_family`                                             |
| faction      | 王朝     | `dynasty`              | `world_dynasty`                                            |
| faction      | 商会     | `guild`                | `world_guild`                                              |
| faction      | 联盟     | `alliance`             | `world_alliance`                                           |
| character    | 核心人物 | `character-core`       | 无专属子表（`world_character`）                            |
| character    | 主要人物 | `character-primary`    | 无专属子表（`world_character`）                            |
| character    | 次要人物 | `character-secondary`  | 无专属子表（`world_character`）                            |
| character    | 背景人物 | `character-background` | 无专属子表（`world_character`）                            |
| power_system | 境界体系 | `power_system`         | `world_power_structure` / `world_power_realm`（L4 结构表） |

5 + 6 + 5 + 4 + 1 = **21**。境界体系不显示分类选择器，写入时由 `resolveDefaultSubtypeId` 自动补该默认分类；该分类不再走 L3 子类字段，体系结构落在 L4 两表。

## 5. 关键设计规则

**5.1 `subtype_id` 是子类唯一真源。** 主表不存文本子类；展示名与路由键均 `JOIN world_subtypes` 取得（`name` / `preset_key`）。外键 `ON DELETE SET NULL`，删分类不会级联删实体。

**5.2 子类三层互斥。** 任一实体只能是三者之一：未分类（`subtype_id IS NULL`）、预设子类（`preset_key` 非空）、自定义子类（`subtype_id` 非空且 `preset_key = ''`）。三者对应的字段落点互不重叠——未分类不写任何子表，预设写 L3 对应表，自定义写 `world_custom`。`worldEntitySubtypeFields.ts` 的 `resolveTarget` 是这条规则的单点实现。

**5.3 模块层表始终有行。** `world_character` 不允许出现「有主行无子行」：由 §8 的触发器在插入与类型变更时补建。注意这只覆盖 L2，**L3 子分类表不预建空行**（预设子类在创建 / 子类变更 / 首次写字段时才 `INSERT OR IGNORE`），`world_custom` 更是只在写入字段时产生行。`world_power_system` 已下线；L4 境界结构同样不预建空行，首次保存才产生结构行与境界行。

**5.4 关系语义码是 18 个：组织四码 + 人物十四码。** 组织 / 通用四码 `superior`（上级）/ `subordinate`（下级）/ `peer`（平级）/ `belongs_to`（属于）的 `from_type` / `to_type` 为 `NULL`，真源 `database/worldSemanticCodes.ts`；人物十四码（`parent_of` / `child_of` / `mentor_of` / `apprentice_of` / `leader_of` / `reports_to` 六个有向码，`sibling_of` / `spouse_of` / `friend_of` / `ally_of` / `fellow_disciple_of` / `enemy_of` / `rival_of` / `lover_of` 八个对称码）的 `from_type = to_type = 'character'`，写入时校验两端必须是角色。人物码顺序 / 分组 / 反向映射真源为 `src/shared/worldRelationCodes.ts`。展示名真源为**渲染层 i18n**（`dossier` ns 的 `detail.relation.typeName.*` / `peerLabel.*`，入口 `pages/writer/dossier/useRelationLabels.ts`），口径是「直接描述对方身份」——`from` 是 `to` 的上级时，`from` 卡片显示「下级 对端名」、`to` 卡片显示「上级 对端名」；`belongs_to` 例外，胶囊不分方向、不分模块一律只显示对端名（无「属于 / 所属」前缀），「属于」只作为类型名出现在新增关系的类型下拉里。`src/shared/worldRelationCodes.ts` 的中文名只写进 `world_semantic_codes.note`，作未知 / 自定义码兜底。组织四码的 `from_type` / `to_type` 保持 `NULL`，某对模块能选哪些码由渲染层 `relationCodesForPair` 计算；人物组合只给十四码且不提供 `belongs_to`。新建引用时 `semanticCode` 必填；两端均为角色时数据层拒绝第二条关系（正 / 反向 / 对称镜像都算同一对）。

**5.5 `preset_key` 是稳定键。** 路由、配色（`chip_colors.preset_key`）、字段白名单（`src/shared/worldSubtypeFields.ts`）全部按 ASCII 键匹配，**不按中文名称**：名称可被改名，键不可变。

## 6. 读写口径差异（`subtype_id` 为 NULL）

历史数据存在「未分类」实体，读侧必须容忍，写侧不再产生。两者口径**必须分开**，不可互相套用：

| 场景          | 规则                                                                                                                    | 依据                                   |
| ------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| 读主表行      | `subtype_id IS NULL` 合法，`subType` / `presetKey` 回显空串，不读任何子表                                               | `worldEntityQueries.ts` 直接 JOIN 回显 |
| 读子类字典    | `deleted_at IS NULL` 过滤；软删分类不返回                                                                               | `listWorldSubtypes`                    |
| 写创建 / 更新 | `subtypeId = null` 视为**非法**，IPC 直接拒绝（境界体系先补默认分类，其余仍拒绝）                                       | `ipc/worldEntities.ts:281-294`         |
| 写子类字段    | 未分类时不接受 `worldviewFields` / `itemFields` / `factionFields` / `customFields`                                      | `ipc/worldSubtypeFields.ts:154-162`    |
| 解析引用      | `resolveEntitySubtype` 对 `null` 返回 `null`（调用方按非法处理）；分类须存在、未软删、且 `book_id` / `entity_type` 一致 | `worldSubtypes.ts:34-56`               |
| 删分类        | 软删分类并同事务把其下实体 `subtype_id` 置 `NULL`（实体回到未分类，不改 `revision`）                                    | `deleteWorldSubtype`                   |

## 7. 归属歧义说明

| 表                                                 | 可能被误判为 | 实际归属     | 理由                                                                        |
| -------------------------------------------------- | ------------ | ------------ | --------------------------------------------------------------------------- |
| `world_semantic_codes`                             | L3.5 关系层  | **L1**       | 它是字典（码 → 展示名），不是边；`world_refs` 通过外键引用它                |
| `world_refs`                                       | L1 附属表    | **L3.5**     | 语义上高于子分类字段、低于主表，且跨模块通用                                |
| `world_custom`                                     | L3 子分类表  | **L1.5**     | 无预设键、无强类型列，是「无表可落」时的兜底，介于主表与子分类之间          |
| `plot_scene_world_entities`                        | L3.5 关系边  | **剧情域**   | 它只服务「场景 ↔ 实体」的手动关联，与 `world_refs` 的实体间语义关系互不影响 |
| `world_tags` / `world_entity_tags`                 | 标签域独立层 | **L1**       | 挂在主表上、按书隔离，属主表的通用附属                                      |
| `chip_colors` / `clean_word_list`                  | 设定库附属   | **L0**       | 二者全局共享、无 `book_id`、无实体外键，不属任何书域                        |
| `entities` / `entity_aliases` / `entity_relations` | L1 的等价物  | **旧实体域** | 与统一设定库并行存在，仅保留旧 CRUD 链路，不参与正文匹配                    |

## 8. 触发器策略

全库**只有 2 个触发器**，都在 `schema/worldEntities.ts`，且每次启动 `DROP` 后重建（触发器定义不随 `CREATE TRIGGER IF NOT EXISTS` 更新）：

| 触发器                              | 时机                                          | 行为                                                        |
| ----------------------------------- | --------------------------------------------- | ----------------------------------------------------------- |
| `trg_world_entities_subtype_insert` | `AFTER INSERT ON world_entities`              | 按 `entity_type` 向 `world_character` `INSERT OR IGNORE`    |
| `trg_world_entities_subtype_update` | `AFTER UPDATE OF entity_type`，且类型确实变化 | 先清 L2 子表，再按新类型补建（`world_power_system` 已下线） |

边界必须写清：触发器**只维护 `world_character` 这张模块子表**；16 张 L3 子分类表、`world_custom`、`world_character_age`、`world_texts` / 别名 / 标签 / `world_refs` 全部由应用层事务保证一致性（`worldEntityWrites.ts` 的 `applyChildFields` 等）。除上述 2 个触发器外，全库再无 `CREATE TRIGGER`（`schema/*.ts` 已逐文件核实），其余表的引用完整性靠外键 `ON DELETE CASCADE` + 应用层事务，不靠触发器。

## 9. 诊断层

`diagnostics/expected.ts` 是**设计一侧的唯一真源**，导出 `EXPECTED_TABLES`（53 项，含逐表列清单）与 `EXPECTED_INDEXES`（48 个命名索引），并聚合 4 个分片：

- `expectedWorldSubtypes.ts`：1 表 + 1 索引；
- `expectedWorldviewSubtypes.ts`：5 表；
- `expectedItemFactionSubtypes.ts`：11 表 + `world_custom` 1 表 + 1 索引；
- `expectedWorldPowers.ts`：2 表 + 2 索引（`world_power_structure` / `world_power_realm`）。

比对是**严格相等**（`diagnostics/structure.ts`）：表 / 列 / 索引缺失与多出**都**报问题（`structure.missingTable` / `extraTable` / `missingColumn` / `extraColumn` / `missingIndex` / `extraIndex`）。只比索引**名**集合，不比定义；`sqlite_%` 自动对象被过滤（`sqlite_sequence`、`sqlite_autoindex_*` 不算问题）。

索引计数：基础清单 42 + 违禁词库 2 = 44，加 `world_subtypes` 1、`world_custom` 1、境界 2 = **48**。

DDL 变更同步清单（缺一即被自检误报）：

1. 改 `schema/*.ts` 或 `database/index.ts` 的建表 / 加列 / 建索引；
2. 同步 `expected.ts`（或对应分片）的表名、列名、索引名（`books` 驼峰列名逐字照抄）；
3. 一次性迁移（`*Drop*.ts`、`*Migration.ts`）删列 / 删表后，**从清单中移除**旧项，否则老库收敛后仍报 `extraColumn` / `extraTable`；
4. 同步本文的层表与 §10 对应表。

## 10. 代码文件对应表

| 层 / 域 | 表                                                                   | schema                      | 读写模块（`src/main/database/`）                                                              |
| ------- | -------------------------------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------- |
| L0      | `settings`                                                           | `index.ts`                  | `settings.ts`                                                                                 |
| L0      | `books`                                                              | `index.ts`                  | `books.ts`、`booksDropColumns.ts`（迁移）                                                     |
| L0      | `book_covers`                                                        | `index.ts`                  | `covers.ts`                                                                                   |
| L0      | `book_cover_thumbs`                                                  | `index.ts`                  | `covers.ts`                                                                                   |
| L0      | `volumes`                                                            | `chapters.ts`               | `volumes.ts`、`chapterGroups.ts`、`chapterOrdering.ts`、`chapterReorder.ts`                   |
| L0      | `chapters`                                                           | `chapters.ts`               | `chapters.ts`、`chapterStatus.ts`、`chapterTrash.ts`、`chapterSearch.ts`、`chapterMappers.ts` |
| L0      | `paragraphs`                                                         | `paragraphs.ts`             | `paragraphs.ts`、`wordCount.ts`                                                               |
| L0      | `outline_items`                                                      | `outlineItems.ts`           | `outline.ts`                                                                                  |
| L0      | `foreshadows`                                                        | `foreshadows.ts`            | `foreshadows.ts`、`foreshadowsAnchor.ts`、`foreshadowsQuery.ts`、`foreshadowsClear.ts`        |
| L0      | `inspirations`                                                       | `inspirations.ts`           | `inspirations.ts`                                                                             |
| L0      | `daily_stats`                                                        | `dailyStats.ts`             | `stats.ts`                                                                                    |
| L0      | `categories`                                                         | `categories.ts`             | `categories.ts`                                                                               |
| L0      | `images`                                                             | `images.ts`                 | `images.ts`                                                                                   |
| L0      | `image_thumbs`                                                       | `images.ts`                 | `images.ts`                                                                                   |
| L0      | `chip_colors`                                                        | `chipColors.ts`             | `chipColors.ts`                                                                               |
| L0      | `clean_word_list`                                                    | `cleanWords.ts`             | `cleanWords.ts`、`cleanWordSeed/`                                                             |
| L1      | `world_entities`                                                     | `worldEntities.ts`          | `worldEntities.ts`、`worldEntityQueries.ts`、`worldEntityWrites.ts`、`worldEntityMeta.ts`     |
| L1      | `world_subtypes`                                                     | `worldSubtypes.ts`          | `worldSubtypes.ts`、`worldSubtypePresetSeed.ts`、`worldSubtypeCharacterSplit.ts`（迁移）      |
| L1      | `world_texts` / `world_aliases` / `world_tags` / `world_entity_tags` | `worldEntities.ts`          | `worldEntityMeta.ts`                                                                          |
| L1      | `world_semantic_codes`                                               | `worldEntities.ts`          | `worldSemanticCodes.ts`、`worldEntitySeed.ts`（播种）                                         |
| L1.5    | `world_custom`                                                       | `worldCustom.ts`            | `worldCustomKeyValue.ts`、`worldEntitySubtypeFields.ts`                                       |
| L2      | `world_character`                                                    | `worldEntities.ts`          | `worldEntityWrites.ts`（`gender`）                                                            |
| L2      | `world_character_age`                                                | `worldEntities.ts`          | `worldCharacterAge.ts`                                                                        |
| L4      | `world_power_structure`                                              | `worldPowerStructure.ts`    | `worldPowerStructureRead.ts`、`worldPowerStructureWrite.ts`                                   |
| L4      | `world_power_realm`                                                  | `worldPowerStructure.ts`    | `worldPowerStructureRead.ts`、`worldPowerStructureWrite.ts`、`shared/powerSystem.ts`（推导）  |
| L3      | 世界观 5 表                                                          | `worldWorldviewSubtypes.ts` | `worldEntityWrites.ts` / `worldEntityQueries.ts`（`WV_SUBTYPE_TABLE`）                        |
| L3      | 物品 6 表                                                            | `worldItemSubtypes.ts`      | `worldEntitySubtypeFields.ts`                                                                 |
| L3      | 势力 5 表                                                            | `worldFactionSubtypes.ts`   | `worldEntitySubtypeFields.ts`                                                                 |
| L3.5    | `world_refs`                                                         | `worldEntities.ts`          | `worldRefs.ts`、`worldRefsHierarchyMigration.ts`、`worldRefsPruneDeletedEndpoints.ts`         |
| 剧情    | `plot_lines` / `plot_scenes`                                         | `plot.ts`                   | `plot.ts`、`plotLines.ts`、`plotScenes.ts`、`plotShared.ts`                                   |
| 剧情    | `plot_scene_world_entities`                                          | `plot.ts`                   | `plotSceneEntities.ts`                                                                        |
| AI      | `ai_chat_sessions` / `ai_chat_messages`                              | `aiChat.ts`                 | `aiChat.ts`                                                                                   |
| 旧实体  | `entities` / `entity_aliases` / `entity_relations`                   | `entities.ts`               | `entities.ts`（仅旧 CRUD）                                                                    |

## 11. 注意事项（易抄错，均以代码为准）

1. **`summary` 两列都已删除。** `world_entities.summary` 属于「五域统一删简介列」，`world_power_system.summary` 同时删除（`worldEntitiesDropSummary.ts`，守卫键 `worldEntities:dropSummary:v1`）；随后 `world_power_system` 整表下线（`worldPowerSystemDropDown.ts`，守卫键 `worldPowerSystem:dropTable:v1`）。`world_entities` 现为 **10 列**。任何写作「主表含 summary」或「`world_power_system` 仍存在」的旧描述都是错的。
2. **子类预设是 21 条。** 5 世界观 + 6 物品 + 5 势力 + **4 角色** + 1 境界。角色在 `worldSubtypeCharacterSplit.ts` 迁移中由单条「角色」拆为主角 / 配角 / 龙套 / 反派，旧键 `character` 已下线；本批四类再由 `worldCharacterSubtypeRename.ts` 改名为核心人物 / 主要人物 / 次要人物 / 背景人物（`preset_key` 同步换成 `character-core` / `character-primary` / `character-secondary` / `character-background`）；魔教与世界规则分别由 `worldDemonicDrop.ts` / `worldRulesetDrop.ts` 下线。
3. **关系语义码是 18 个：组织四码 + 人物十四码。** `superior` / `subordinate` / `peer` / `belongs_to` 保持 `from_type` / `to_type = NULL`；人物十四码两端固定 `character`，同一对人物只允许一条关系。`worldRefs:hierarchy:v1` 迁移已清空当时的全部旧关系；不要据此把本批人物码当成旧枚举复用（同名但约束不同，旧关系行不会恢复）。
4. **`world_character` 只有 `gender` 一列，但角色确有 4 个预设子类。** 准确表述是「角色**无专属子表**」，不是「角色不拆子类」。这 4 条预设只体现在 `world_subtypes` 行与 `chip_colors` 配色上。
5. **`subtype_id` 允许 NULL 是读侧兼容，不是写侧合法。** 读：未分类照常回显空子类名；写：IPC 拒绝 `null`（境界体系自动补默认分类），且未分类不接受任何子类字段。把「可空」直接读成「可以不选分类」是最常见的误解。
6. **`books` 是 14 列且列为驼峰。** 无 `author` / `targetWords`（已由 `booksDropColumns.ts` 一次性 DROP）。粘贴列清单时不要归一化大小写。
7. **统计表数别用正则。** `world_entities` 由 `worldEntitiesTableDdl()`、`foreshadows` 由 `foreshadowsTableDdl()` 模板生成，按 `CREATE TABLE` 字面量扫会漏表；统计一律以 `EXPECTED_TABLES` 为准。
8. **境界结构不是子类字段。** `world_power_structure` / `world_power_realm` 是 L4 专表，不按 `preset_key` 路由，也不在 `world_custom`；旧 `world_power_system` 已 DROP，任何「境界体系走子类字段 / 空态」的旧描述都已过时。

最后核对：2026-12-07
