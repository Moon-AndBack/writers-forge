# 统一设定库（世界库）规范

Writer's Forge 的「世界观 / 角色 / 物品功法 / 势力 / 境界体系」五类设定，共用一张主表 `world_entities` 与一套子类、附属、关系体系，本文统称**统一设定库**。本文说明其领域模型、表结构、子类与字段白名单、关系语义、正文双列、胶囊配色链路、读写路径与界面落点。

真源声明：结构以 `src/main/database/schema/worldEntities.ts`（模板 DDL）+ `schema/world{Worldview,Item,Faction}Subtypes.ts` / `schema/worldCustom.ts` / `schema/worldPowerStructure.ts` 为准；类型与枚举以 `src/main/database/worldEntityTypes.ts` 与 `src/shared/powerSystem.ts` 为准；子类预设以 `worldSubtypes.ts` 的 `PRESET_WORLD_SUBTYPES` 为准；字段白名单以 `src/shared/worldSubtypeFields.ts` 为准；语义码列表与字典 `note` 兜底名以 `src/shared/worldRelationCodes.ts` 为准（展示名见 §5，由渲染层 i18n 提供）。文档只做解释，冲突一律以代码为准。

## 1. 领域模型总览

```
                    ┌───────────────────────────────────────────┐
                    │        world_entities（统一主表）         │
                    │  id · uuid · book_id · entity_type        │
                    │  subtype_id · name · revision             │
                    │  created_at · updated_at · deleted_at     │
                    └───────┬───────────────┬───────────────────┘
                            │ 1:1 附属      │ N:1 分类
              ┌─────────────┴──────┐   ┌────┴─────────────────────────┐
              │ world_texts        │   │ world_subtypes               │
              │  body / body_json  │   │  21 预设 + 用户自定义（软删）│
              ├────────────────────┤   └────┬─────────────────────────┘
              │ world_aliases      │        │ preset_key 路由
              │ world_tags         │   ┌────┴─────────────────────────┐
              │ world_entity_tags  │   │ L3 子分类表（16 张，一对一） │
              └────────────────────┘   │ world_overview … economy     │
                                       │ world_weapon … material      │
              ┌────────────────────┐   │ world_sect … alliance        │
              │ world_refs（有向） │   └────┬─────────────────────────┘
              │  from_id · to_id   │        │ 未命中预设
              │  semantic_code     │   ┌────┴─────────────────────────┐
              │  role / note / 序  │   │ world_custom（键值行，仅     │
              └─────────┬──────────┘   │ item / faction 自定义子类）  │
                        │              └──────────────────────────────┘
              ┌─────────┴──────────┐
              │ world_semantic_codes│  18 码字典（组织 4 码 + 人物 14 码）
              │  code / type / note │  from_type / to_type 约束人物码两端
              └────────────────────┘
```

模块级子表只剩 1 张：`world_character`（仅 `gender`）。世界观 / 物品 / 势力的模块子表已在第 3 批下线；旧境界体系子表 `world_power_system`（仅 `kind`）已下线，其结构改由 L4 的 `world_power_structure` + `world_power_realm` 承载（B-lite，不走 L3 子类字段）。

**为什么是单表 + subtype，而不是五张表**

- 「统一寻址」：`id` 全局唯一，`world_refs` 两端、`world_texts` / `world_aliases` / `world_tags` 外键、正文实体高亮、悬停卡取详情都能只认一个 id，不必按类型分叉查询。
- 跨模块关系天然成立：角色属于势力、物品属于角色、势力与世界观互为上下级，只需一条 `(from_id, to_id, semantic_code)` 边，无需 N 张关系表或多态列。
- 类型只在**写入时**判别（`entity_type` CHECK 五值），读路径统一 `LEFT JOIN world_subtypes`；新增模块只扩枚举与子表，不改主表结构。
- 代价：类型专属字段不能放主表，必须靠子类表 / 模块子表承载（见 §4），行内只有身份与元信息。

## 2. 主表 `world_entities`

DDL 由 `worldEntitiesTableDdl('world_entities')` 生成，新库建表与两处老库重建迁移共用同一个模板函数，保证列定义逐字一致。

| 列            | 类型 / 约束                                                | 含义                                                                             |
| ------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `id`          | `INTEGER PRIMARY KEY AUTOINCREMENT`                        | 全库统一实体 id（关系、附属表、界面均以此寻址）                                  |
| `uuid`        | `TEXT NOT NULL UNIQUE`                                     | 稳定外部标识，创建时 `randomUUID()` 生成                                         |
| `book_id`     | `TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE`     | 归属书；删书级联删实体                                                           |
| `entity_type` | `TEXT NOT NULL CHECK (...)`                                | 类型判别列，五值 `worldview` / `character` / `item` / `faction` / `power_system` |
| `subtype_id`  | `INTEGER REFERENCES world_subtypes(id) ON DELETE SET NULL` | 子类外键；`NULL` 仅用于历史数据读取兼容（见 §10）                                |
| `name`        | `TEXT NOT NULL`                                            | 名称；**不设库级唯一约束**，同书允许重名实体                                     |
| `revision`    | `INTEGER NOT NULL DEFAULT 1`                               | 版本号；任何字段变更（含仅改别名 / 标签 / 正文）`+1`，供匹配缓存失效             |
| `created_at`  | `TEXT NOT NULL DEFAULT (datetime('now'))`                  | 创建时间                                                                         |
| `updated_at`  | `TEXT NOT NULL DEFAULT (datetime('now'))`                  | 更新时间；写路径用毫秒精度 `strftime('%Y-%m-%d %H:%M:%f','now')`                 |
| `deleted_at`  | `TEXT`                                                     | 非空 = 已软删；所有读路径过滤 `deleted_at IS NULL`                               |

合计 **10 列**（自增主键 `id` + 9 条业务列）；`summary`、`sub_type` 文本列、`status` / `source` / `visibility` / `parent_id` 均已从 DDL 删除。

- **软删除**：删除即终态，不提供回收站。`deleteWorldEntity` 在同一事务内置 `deleted_at`、`revision+1` 并**物理删除**该实体全部 `world_refs` 行（出边 + 入边），避免对端留下悬空关系；别名 / 标签 / 正文 / 子表字段随主行保留，由各自过滤条件保证不可见。
- **类型判别**：仅 `entity_type` 一列。数据库触发器 `trg_world_entities_subtype_insert` 在插入主行时按类型自动补建 `world_character` 行（`INSERT OR IGNORE`）；`trg_world_entities_subtype_update` 在 `entity_type` 变更时先清子表再按新类型补建（`world_power_system` 已下线，不再维护）。触发器每次启动 `DROP + CREATE`，保证老库定义同步。
- **索引**：`idx_world_entities_book_type (book_id, entity_type)`、`idx_world_entities_name (name)`、`idx_world_entities_subtype (subtype_id)`；旧 `..._book_type_status` / `..._parent` 随列下线并在启动时幂等清理。

## 3. 子类分类

子类**唯一真源**是 `world_subtypes` 表（`world_entities.subtype_id` → 本表），`name` 是展示名、`preset_key` 是稳定路由键。表约束 `UNIQUE (book_id, entity_type, name)`，删除为软删（仅置 `deleted_at`），读接口一律过滤 `deleted_at IS NULL`。

**21 条预设子类**（`PRESET_WORLD_SUBTYPES`，`is_custom = 0`，`sort_order` 各模块内独立从 0 递增）：

| 模块     | 名称     | `preset_key`           | 序  |
| -------- | -------- | ---------------------- | --- |
| 世界观   | 世界概况 | `overview`             | 0   |
| 世界观   | 地理环境 | `geography`            | 1   |
| 世界观   | 文化背景 | `culture`              | 2   |
| 世界观   | 种族生物 | `race`                 | 3   |
| 世界观   | 经济体系 | `economy`              | 4   |
| 物品     | 武器     | `weapon`               | 0   |
| 物品     | 功法     | `skill`                | 1   |
| 物品     | 丹药     | `pill`                 | 2   |
| 物品     | 天赋     | `talent`               | 3   |
| 物品     | 装备     | `equipment`            | 4   |
| 物品     | 材料     | `material`             | 5   |
| 势力     | 宗门     | `sect`                 | 0   |
| 势力     | 家族     | `family`               | 1   |
| 势力     | 王朝     | `dynasty`              | 2   |
| 势力     | 商会     | `guild`                | 3   |
| 势力     | 联盟     | `alliance`             | 4   |
| 角色     | 核心人物 | `character-core`       | 0   |
| 角色     | 主要人物 | `character-primary`    | 1   |
| 角色     | 次要人物 | `character-secondary`  | 2   |
| 角色     | 背景人物 | `character-background` | 3   |
| 境界体系 | 境界体系 | `power_system`         | 0   |

- **`preset_key` 稳定键**：名称为数据常量（中文原文、不译），但**路由与配色一律按 `preset_key`**，用户改名不影响字段落表与配色；字段白名单、L3 子表选择、`.chip-p-*` 类名全部以它为准。
- **自定义子类**：`is_custom = 1`、`preset_key = ''`，由用户在界面新增（`worldSubtype:create`）。名称为空或同书同类型重名时被拒（唯一约束，IPC 收敛为 `null`）；同名分类若已软删则直接复活该行。
- **预设播种**：`ensurePresetSubtypes(bookId)` 为 `INSERT OR IGNORE` 语义，新建书即时播种，老库由 `worldSubtypes:presets:v1` 守卫一次性补播；不会复活用户已软删的预设行。
- **删除子类**：软删分类并在同一事务把其下实体的 `subtype_id` 置 `NULL`（归为未分类），不改实体 `updated_at` / `revision`（非内容变更）。
- **境界体系默认分类**：该模块不显示分类选择器，创建 / 更新缺省时由 `resolveDefaultSubtypeId` 自动补 `power_system` 预设分类；缺失则幂等补播一次，仍缺失按非法处理。
- **角色拆分**：原单条「角色」（`preset_key = 'character'`）已由一次性迁移 `worldSubtypeCharacterSplit.ts` 下线并重映射到上述四类。

## 4. 子类字段

字段白名单真源为 `src/shared/worldSubtypeFields.ts`（纯数据常量，主进程与渲染层共用，经 `worldEntityTypes.ts` 再导出）。路由规则：`subtype_id = null` → 不读写任何子表；`preset_key` 非空且命中预设 → 只读写对应 L3 子表；`preset_key = ''` → 只读写 `world_custom`，两者互斥。

| 模块   | `preset_key` | 允许的字段（3–5 个）                                                  |
| ------ | ------------ | --------------------------------------------------------------------- |
| 世界观 | `overview`   | `epoch` · `scale` · `population`                                      |
| 世界观 | `geography`  | `climate` · `area` · `terrain`                                        |
| 世界观 | `culture`    | `language` · `customs` · `religion`                                   |
| 世界观 | `race`       | `lifespan` · `body_size` · `reproduction` · `habits`                  |
| 世界观 | `economy`    | `currency` · `tax_rate` · `trade_routes` · `resources`                |
| 物品   | `weapon`     | `tier` · `attack` · `durability` · `weight` · `material`              |
| 物品   | `skill`      | `tier` · `practice` · `cost` · `requirement`                          |
| 物品   | `pill`       | `tier` · `effect` · `side_effect` · `difficulty` · `shelf_life`       |
| 物品   | `talent`     | `tier` · `talent_type` · `awaken_condition` · `growth` · `limitation` |
| 物品   | `equipment`  | `tier` · `buff` · `slot` · `set_bonus` · `durability`                 |
| 物品   | `material`   | `tier` · `usage` · `origin` · `reserve`                               |
| 势力   | `sect`       | `gate` · `disciples` · `heritage` · `precepts`                        |
| 势力   | `family`     | `generation` · `family_rules` · `bloodline` · `ancestral_teaching`    |
| 势力   | `dynasty`    | `territory` · `law` · `army` · `capital`                              |
| 势力   | `guild`      | `business` · `funds` · `branches` · `reputation`                      |
| 势力   | `alliance`   | `form` · `members` · `goal` · `freedom`                               |

五类的其余专属字段：

| 模块                  | 落表                                          | 字段                                                           |
| --------------------- | --------------------------------------------- | -------------------------------------------------------------- |
| 角色                  | `world_character`（模块子表）                 | `gender`（预设 `male` / `female` 或自定义原文）                |
| 境界体系              | `world_power_structure` + `world_power_realm` | 主大类（6 类）+ 附加机制（7 项）+ 境界行；不占用子类字段列     |
| 物品预设 6 类         | 对应 L3 子表                                  | 各子类清单字段，均以 `tier`（品阶）开头；无通用品阶 / 档位字段 |
| 物品 / 势力自定义子类 | `world_custom`（键值行）                      | 字段名与值均由用户填写                                         |
| 世界观自定义子类      | 无                                            | 无专属字段存储，只可写正文 / 别名 / 标签 / 关系                |

**境界体系结构（B-lite）**：`world_power_structure` 一实体一行，存 `main_type`（`linear` / `qualitative` / `branch` / `quota` / `trigger` / `multitrack`）与 `plugins_json`（7 项附加机制）；`world_power_realm` 一实体多行，存 `name` / `sort_order` / `realm_type`（`sequence` / `branch` / `quota` / `parallel`）/ `parent_realm_id` / `requirements` / `cost` / `unique_slot`。内部关系由父境界 + 顺序 + 类型实时推导，不建关系表、不写 `world_refs`；保存为整体替换并刷新主表 `revision`。老库 `power_system` 实体首读为未配置（`configured = false`），不自动回填。

**自定义字段边界**（`CUSTOM_FIELD_LIMITS`）：单实体最多 **64** 行；字段名去首尾空白后 1–64 字符（`keyMaxLength = 64`）；字段值 ≤2000 字符（`valueMaxLength = 2000`）。写入语义为**整体替换**（先删后插），空数组即清空；空白键 / 重复键跳过，按 `sort_order, field_key` 读取。

**校验位置（三层）**：

1. 渲染层：`CustomKeyValueEditor` 提前收敛空键 / 重复键，`SubtypeFieldsPanel` 按 `presetKey` 取字段组，只渲染该子类的字段。
2. IPC 层：`ipc/worldEntities.ts` 解析入参时按「该类型全部预设子类字段并集」初筛；`ipc/worldSubtypeFields.ts` 的 `validateSubtypeFields` 再按**生效子类**复核白名单 / 键值边界，不通过整单拒绝（返回 `null`）。
3. 数据层：`worldEntitySubtypeFields.ts` 写入前再按白名单过滤一次（非法键静默丢弃），子表行按需 `INSERT OR IGNORE` / `DELETE`；子类迁移时删旧行 / 建新行，字段值不搬运。

## 5. 关系模型

关系存于 `world_refs`，一条行 = 一条**有向**边：`from_id → to_id`，附 `semantic_code`（必填）、`role`、`note`、`sort_order`、`valid_from` / `valid_to`。约束 `CHECK (from_id <> to_id)`；两端须同书、未软删。端点类型由语义码的 `from_type` / `to_type` 约束：人物码两端必须是角色，组织 / 通用四码不限制（世界观同样可作起点 / 终点）。

**18 个语义码**分两组（码表 `HIERARCHY_SEMANTIC_CODES`，真源 `src/main/database/worldSemanticCodes.ts`；人物码顺序与分组真源 `src/shared/worldRelationCodes.ts` 的 `CHARACTER_RELATION_CODES`）。展示名真源在**渲染层 i18n**（`dossier` ns 的 `detail.relation.typeName.*` 类型名、`detail.relation.peerLabel.out|in.*` 对端身份标签，入口 `pages/writer/dossier/useRelationLabels.ts`）；`RELATION_SEMANTIC_LABELS` 仅供主进程写 `world_semantic_codes.note`，作未知 / 自定义码兜底。

**组织 / 通用四码**（`from_type` / `to_type` 全为 `NULL`，字典不按模块收窄）：

| 码            | 类型名 | 方向语义              | 出边胶囊（当前条目是 `from`） | 入边胶囊（当前条目是 `to`） | 可选组合（渲染层过滤）              |
| ------------- | ------ | --------------------- | ----------------------------- | --------------------------- | ----------------------------------- |
| `superior`    | 上级   | `from` 是 `to` 的上级 | 下级 对端名                   | 上级 对端名                 | 世界观 / 势力 → 世界观 / 势力       |
| `subordinate` | 下级   | `from` 是 `to` 的下级 | 上级 对端名                   | 下级 对端名                 | 同上                                |
| `peer`        | 平级   | 两端互不统属          | 只显示对端名                  | 只显示对端名                | 同上                                |
| `belongs_to`  | 属于   | `from` 属于 `to`      | 只显示对端名                  | 只显示对端名                | 其余模块组合（人物 / 双世界层除外） |

**人物关系十四码**（`from_type = to_type = 'character'`，仅角色 ↔ 角色；渲染层按亲缘 → 师承 → 上下级 → 友好 → 敌对排序）：

| 分组   | 码                   | 类型名   | 方向语义              | 出边胶囊        | 入边胶囊        |
| ------ | -------------------- | -------- | --------------------- | --------------- | --------------- |
| 亲缘   | `parent_of`          | 父母     | `from` 是 `to` 的父母 | 子女 对端名     | 父母 对端名     |
| 亲缘   | `child_of`           | 子女     | `from` 是 `to` 的子女 | 父母 对端名     | 子女 对端名     |
| 亲缘   | `sibling_of`         | 兄弟姐妹 | 对称（无方向）        | 兄弟姐妹 对端名 | 兄弟姐妹 对端名 |
| 亲缘   | `spouse_of`          | 配偶     | 对称（无方向）        | 配偶 对端名     | 配偶 对端名     |
| 师承   | `mentor_of`          | 师父     | `from` 是 `to` 的师父 | 徒弟 对端名     | 师父 对端名     |
| 师承   | `apprentice_of`      | 徒弟     | `from` 是 `to` 的徒弟 | 师父 对端名     | 徒弟 对端名     |
| 师承   | `fellow_disciple_of` | 同门     | 对称（无方向）        | 同门 对端名     | 同门 对端名     |
| 上下级 | `leader_of`          | 上司     | `from` 是 `to` 的上司 | 下属 对端名     | 上司 对端名     |
| 上下级 | `reports_to`         | 下属     | `from` 是 `to` 的下属 | 上司 对端名     | 下属 对端名     |
| 友好   | `friend_of`          | 朋友     | 对称（无方向）        | 朋友 对端名     | 朋友 对端名     |
| 友好   | `ally_of`            | 盟友     | 对称（无方向）        | 盟友 对端名     | 盟友 对端名     |
| 友好   | `lover_of`           | 恋人     | 对称（无方向）        | 恋人 对端名     | 恋人 对端名     |
| 敌对   | `enemy_of`           | 敌人     | 对称（无方向）        | 敌人 对端名     | 敌人 对端名     |
| 敌对   | `rival_of`           | 对手     | 对称（无方向）        | 对手 对端名     | 对手 对端名     |

有向码一条 `from → to` 即完整关系：`parent_of` / `child_of` 是同一逻辑对的两个方向，界面按「当前条目 + 目标」选其中一码，不要求双向各存一条；对称码只存一条，出 / 入边显示同一标签，同样不双向各存一条。人物上下级用 `leader_of` / `reports_to`，**不复用**组织 `superior` / `subordinate`；人物关系也不进入势力架构图（`orgChart.ts` 只消费组织四码）。

展示口径为**直接描述对方身份**，不以「我」为中心：`from=1, to=2, code='superior'` 表示「1 是 2 的上级」，1 的卡片显示「下级 2」、2 的卡片显示「上级 1」。人物亲缘码进一步细化称谓：`parent_of` / `child_of` 按**对端性别**显示父亲 / 母亲、儿子 / 女儿（性别未设定或自定义原文回退「父母 / 子女」）；`sibling_of` 按**双方共同时间线的出生年**推断哥哥 / 弟弟 / 姐姐 / 妹妹（出生年更小 = 年长；所有共同线结论一致才采用，无共同线 / 出生年缺失 / 结论冲突回退兄弟 / 姐妹 / 兄弟姐妹）。其余人物码与组织码仍读类别名（如「朋友 2」）。未知 / 空码只显示对端名；卡片与弹窗一致：`belongs_to` 的胶囊**一律只显示对端名**（不分方向、不分模块，如物品「锻笔剑」属于角色「砚秋」时两端胶囊各显示「砚秋」「锻笔剑」），「属于」只作为关系类型名出现在新增关系的类型下拉里。

关系图边标签中，**有向亲缘码只写起点身份**：`parent_of` 读作起点（父母侧）的性别词「父亲」/「母亲」，`child_of` 读作起点（子女侧）的「儿子」/「女儿」，箭头恒为 `from → to` 指向对端；起点性别未设定时回退关系类型名「父母」/「子女」。`sibling_of` **存储仍是对称一条**，但画布显示时若双方共同时间线的出生年能判断长幼，则按 `from → to` 画单向箭头、标签只写起点称谓（`to` 年长 → `from` 是弟 / 妹；`to` 年幼 → `from` 是兄 / 姐）；无法判断时不画箭头，标签按起点性别写「兄弟」/「姐妹」，无性别写「兄弟姐妹」。卡片 / 胶囊仍按对端称谓显示，不随画布箭头改变。非亲缘码回退关系类型名。称谓纯函数集中在 `pages/writer/dossier/relationKin.ts`（`siblingOrder` / `hasKnownSiblingOrder`），卡片 / 悬停卡 / 右栏 / 关系弹窗 / 关系图共用，文案 key 在 `dossier` ns 的 `detail.relation.kin.*`。

- **双向查询**：`listWorldRefs(entityId, code?)` 取出边（`from_id`），`listWorldRefsTo(...)` 取入边（`to_id`），各按 `sort_order, id` 排序，均可按语义码筛选。卡片摘要由 `loadRelationSummaryMap` 批量补齐（两条 IN 查询，出边在前、入边在后，避免逐卡 N+1），摘要自带对端 `peerEntityType` / `peerSubType` / `peerPresetKey` 供上色，并补 `peerGender`（对端角色性别）与 `peerBirths`（对端角色出生年，批量 IN 读取）供亲缘称谓；非角色或未填写时分别为空串 / 空数组。
- **反向存储**：角色 → 物品固定记为「物品属于角色」（`from = 物品`、`to = 角色`），不出现「角色属于物品」；`isReverseRelation` 判定，写库时交换两端。
- **类型约束**：语义码的 `from_type` / `to_type` 非 `NULL` 时，写入路径校验两端实体类型必须匹配（人物码仅角色 ↔ 角色）；不匹配时 `addWorldRef` / `updateWorldRef` 返回 `null`。
- **`role` 与 `note`**：`role` 原为关系名，第 7 批起降级为补充说明（界面上已移除该输入，写库固定空串，存量值不再展示）；`note` 为备注，可空。
- **去重规则**：数据层**没有** `(from_id, to_id, semantic_code)` 唯一约束；但两端均为角色时，`addWorldRef` 拒绝第二条关系——正向、反向、对称镜像都算同一对（改码时排除当前行自身）。交互层候选保留已关联对端，但显示为置灰的「已关联」项、不可选（出边全排除；人物入边里的角色对端也排除），因此同一对人物不会出现第二条关系。其余组合仍只靠交互层置灰规避。新增关系的「具体项目」组合框按名称 + 别名做包含匹配，大小写不敏感。
- **删除**：`removeWorldRef` 物理删除单行；实体软删时 `deleteWorldRefsForEntity` 清空其全部出入边。

## 6. 别名 / 标签 / 正文

- **别名**（`world_aliases`）：一条实体多行，`alias` + `kind`（自由文本，默认 `other`）+ `sort_order`。写入为**整体替换**（先清后插），去首尾空白、去空串、按首次出现去重；列表按 `sort_order, id`。别名同时是实体高亮匹配的词表来源（`entities:match`）。
- **标签**（`world_tags` + `world_entity_tags`）：标签是**按书隔离的字典**，`UNIQUE (book_id, name)`；实体与标签多对多，写入先 upsert 字典再重建关联。`listWorldTags` 返回每标签的 `usageCount`（`COUNT(entity_id)`）。
- **正文**（`world_texts`，与实体一对一）：

| 列          | 角色                                     | 可见性                                      |
| ----------- | ---------------------------------------- | ------------------------------------------- |
| `body_json` | **真源**：整条块级 Tiptap JSON           | 仅详情（`worldEntity:get` / `getText`）返回 |
| `body`      | **派生**纯文本摘要，块级之间以 `\n` 分隔 | 列表与详情都返回，供卡片截断 / 搜索         |

写入为 upsert 且**两列整体替换**：`writeWorldText(entityId, body, bodyJson)` 未提供的列按空串落库，故调用方必须成对传参（`DossierUpdatePatch.body` 与 `bodyJson` 成对提交），否则摘要与真源失步。

两条一次性迁移（`settings` 键守卫，均事务包裹、失败回滚不置键）：

1. `world_texts:bodyJson:v1`（`worldTextsBodyJsonBackfill.ts`）：`body → body_json`，仅处理 `body_json = '' AND body <> ''` 的行，按行拆 `paragraph` 生成块级 JSON。
2. `world_texts:bodyBlocks:v1`（`derivedTextBlocksBackfill.ts`）：`body_json → body`，按现行「块间插 `\n`」口径重算派生列，派生为空或与原值相同则跳过。

## 7. 胶囊配色

配色真源是 `chip_colors` 表，共 **26 行** = `scope = 'preset'` 的 **21 行**（对齐 21 条预设子类）+ `scope = 'module'` 的 **5 行**（五模块自定义分类兜底色）。每行即一个「`bg` 实色底 + `fg` 配对文字色」色对，`CHECK` 限定 `scope` / `module`，`UNIQUE (scope, module, preset_key)`；种子 `CHIP_COLOR_SEEDS` 用 `INSERT OR IGNORE` 幂等补齐，**不覆盖**用户改过的颜色，故无需 settings 守卫键。

| scope    | 行数 | 键                          | 用途                                                |
| -------- | ---- | --------------------------- | --------------------------------------------------- |
| `preset` | 21   | `preset_key`（如 `weapon`） | 预设子类独立色（`.chip-p-<presetKey>`）             |
| `module` | 5    | `preset_key = ''`           | 自定义分类 / 未分类兜底色（`.chip-m-<entityType>`） |

**类名查表优先级**（`presetChipColors.ts` / `relationChip.ts`）：

1. `presetKey` 命中 21 预设 → 挂 `.chip-m-<type> .chip-p-<presetKey>`，**预设色生效**；
2. 未命中（自定义子类 / 未分类 / 空串）→ 只挂 `.chip-m-<type>`，回落模块兜底色；
3. 都未命中 → `chip-pill-tokens.css` 的 `:root` 默认 `--chip-mix` 兜底，保证始终有色可辨。

`presetKey` 判定用 `hasOwnProperty`，避免 `toString` 等原型链键被误判。

**注入链路**：`ChipColorProvider`（挂在应用根部）启动时经 `window.api.chipColors.list()` 读一次全表 → `applyChipColors(rows)`（`theme/chipColorInject.ts`）→ 生成 `.chip-p-*` / `.chip-m-*` 类规则写入 `<style id="chip-color-overrides">` 追加到 `document.head` 末尾。之所以必须注入**类规则**而非改 `:root` 变量：`--chip-*` 在各胶囊类规则内被重新赋值，根节点值会被就地覆盖。注入时**模块规则在前、预设规则在后**，同特异性（0,1,0）下预设色胜出；选择器经 `^[a-z_-]+$` 白名单、色值经 `#rrggbb` 校验，非法行跳过并回落静态 CSS。

`styles/chip-preset-colors.css` 是**首帧副本**（21 条 `.chip-p-*` + 5 条模块色的静态值），仅用于避免「启动旧色 → 注入新色」跳变；改数据库配色时必须同步该文件与 `chip-pill-tokens.css`。

## 8. 读写路径与 IPC 摘要

数据层按职责拆分，`worldEntities.ts` 只做再导出（`worldEntityTypes` / `worldEntityMeta` / `worldRefs` / `worldEntityQueries` / `worldEntityWrites` / `worldSubtypeFields`）。读：`listWorldEntities(bookId, type?, subtypeId?)`、`getWorldEntity(id)`；写：`createWorldEntity` / `updateWorldEntity` / `deleteWorldEntity`，均包事务，子表行由触发器保证存在。境界体系结构单独走 `worldPowerStructureRead.ts`（`getWorldPowerStructure`）与 `worldPowerStructureWrite.ts`（`saveWorldPowerStructure`，整体替换 + 父环 / 唯一名额校验 + `updated_at` / `revision` 刷新）。

IPC 共 **21 个** `worldEntity:*` 通道，按用途分五组：

| 组        | 通道                                                                                                            | 说明                                                                                    |
| --------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 主表 CRUD | `list` / `get` / `create` / `update` / `delete`                                                                 | `delete` 为软删；`create` 缺分类时自动补境界体系默认分类，其余类型缺分类直接返回 `null` |
| 附属      | `listAliases` / `setAliases` / `getText` / `saveText` / `listTags` / `setTags`                                  | 别名 / 标签 / 正文整体替换；正文单字段上限 2 MB 字符                                    |
| 关系      | `listRefs` / `listIncomingRefs` / `listSemanticCodes` / `listRefsByBook` / `addRef` / `updateRef` / `removeRef` | 出边 / 入边 / 字典 / 全书 refs-only 关系 / 增改删                                       |
| 登场位置  | `appearances`                                                                                                   | 按阅读序扫描章节正文，一次返回首次 + 最后（未登场为 `null`）                            |

另有独立前缀：`worldSubtype:list|create|update|delete|ensurePresets`（5 个）、`worldPower:getStructure|saveStructure`（2 个，境界体系结构整体替换）与 `chipColors:list`（1 个）。入参校验口径统一：非法一律返回 `[]` / `null` / `false` / `{ ok: false, issues }`，不向渲染层抛异常；写失败记 error 日志后按通道语义回落。

实体匹配不在本前缀：`entities:match(bookId, text)` 与 `entities:revision(bookId)` 的词表已切到 `world_entities` + `world_aliases`，通道名保留以兼容既有调用方。

## 9. 渲染层落点

主目录 `src/renderer/src/pages/writer/dossier/`，五域共用同一套组件，按 `DossierModule`（`worldview` / `characters` / `factions` / `power_system` / `items`）参数化，`MODULE_ENTITY_TYPE` 映射到 `entity_type`。

| 文件                                                                         | 职责                                                                                                                                                                                                                                                                                                |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DossierView.tsx`                                                            | 中栏装配：新建入口 + 卡片网格 + 编辑 / 关系 / 删除三个弹窗；两层悬停卡（关系胶囊 → 对端详情，「+N」浮窗内胶囊 → 第二层详情）的浮层状态机                                                                                                                                                            |
| `DossierCard.tsx`                                                            | 单卡：名称 / 别名 / 正文摘要 / 首次与最后登场位置 / 关系行；关系行按容器实测宽度做「+N」折叠                                                                                                                                                                                                        |
| `dossierCardRelations.ts` / `relationChip.ts`                                | 关系胶囊文案与配色类名（纯函数，卡片 / 悬停卡 / 浮窗三处共用）                                                                                                                                                                                                                                      |
| `DossierCreateDialog.tsx` / `DossierEditDialog.tsx` / `SubTypeSelect.tsx`    | 名称、类别（子类）、别名、标签编辑；类别下拉含新增 / 删除自定义子类                                                                                                                                                                                                                                 |
| `DossierDetail.tsx`                                                          | 右栏上下两张卡 + 底部保存条：上卡子类字段，下卡富文本正文；集中持草稿、比对脏态、点保存才提交「仅变更字段」补丁                                                                                                                                                                                     |
| `SubtypeFieldsPanel.tsx` / `CustomKeyValueEditor.tsx`                        | 子类专属字段面板（按 `presetKey` 路由）、自定义子类键值编辑器；受控组件，不直接写库                                                                                                                                                                                                                 |
| `DossierBodyEditor.tsx`                                                      | 正文富文本编辑器，`EntityHighlight` 按书匹配（`entities:match`），与章节 / 剧情正文同一高亮口径；正文两列成对提交                                                                                                                                                                                   |
| `DossierRelationsDialog.tsx` / `RelationList.tsx`                            | 关联关系弹窗：出边 / 入边同表渲染、就地改类型与备注；新增区按「当前模块 × 目标模块」过滤可选语义码（人物组合给人物的十四码）                                                                                                                                                                        |
| `useDossierWorkspace.ts` / `useDossierBundle.ts` / `useDossierMutations.ts`  | 列表 / 详情 / 别名 / 标签 / 关系装配与写入链串行化（写后重拉缓存失效）                                                                                                                                                                                                                              |
| `useRelationDraft.ts` / `useRelationTargets.ts` / `useRelationCategories.ts` | 新增关系草稿：跨模块候选、已关联目标置灰「已关联」（含人物正 / 反向对端）、名称 + 别名搜索、反向存储判定、类别下拉数据                                                                                                                                                                              |
| `orgChart.ts` / `orgChart/`                                                  | 势力组织架构：只画势力与角色成员，纯函数推导层级 / 环 / 方向 / 多父冲突（`buildOrgChart`），CanvasGraph 分层适配（`orgChartCanvas`，`layoutMode='layered'`）、图例与左下冲突条；旧 `OrgChart` / `OrgChartNode` / `OrgChartMemberCard` / `useOrgChartLines` 遗留未引用                               |
| `characterGraph.ts` / `characterGraphLayout.ts`                              | 人物关系图纯函数：按无序对去重边、分组与孤立角色归集（`buildCharacterGraph`）；`characterGraphLayout.ts` 为旧布局文件，遗留未引用                                                                                                                                                                   |
| `characterGraph/`                                                            | 人物关系图 CanvasGraph 适配（`characterGraphCanvas`）与分组图例；旧 `CharacterGraphCanvas` / `CharacterGraphNode` / `CharacterGraphEdge` 与旧未连线区组件均遗留未引用                                                                                                                               |
| `worldGraph.ts` / `worldMapFilterModel.ts`                                   | 全书关系大图纯函数：四类实体与关系码归组、层级 / 归属 / 人物去重与跳过计数（`buildWorldGraph`）；节点 / 边可见性与名称 + 别名 + 子类搜索                                                                                                                                                            |
| `worldGraphLayout.ts` / `worldGraphClusters.ts` / `worldGraphHierarchy.ts`   | 全书关系大图旧 DOM 布局文件：已不在渲染路径，仅 `worldMapLabels` 保留类型引用，遗留未引用                                                                                                                                                                                                           |
| `worldMap/`                                                                  | 全书关系大图页面层（`pages/writer/worldMap/`）：写作页三栏原位渲染（portal 分发到栏内插槽）、CanvasGraph 力导向画布适配（`worldMapCanvas`，四类形状 / 四组边 / 折叠）、左栏筛选搜索图例、只读分区 / 字段块详情与对端定位                                                                            |
| `graph-canvas/`                                                              | 共享 Canvas 2D 关系图引擎：模型 / 可见集 / 折叠、`force` 力导向与 `layered` 确定性分层布局（`canvasGraphLayeredLayout`）、模拟 / 渲染 / 相机 / 键盘 / 主题与材质探针；三张关系图共用（`CanvasGraph` / `canvasGraphModel` / `canvasGraphSimulation` / `canvasGraphRender` / `useCanvasGraphCamera`） |

正文高亮与悬停卡：`pages/writer/entities/entityHighlight.ts` 的 `EntityHighlight` 扩展按段落缓存匹配结果（键 = 书 + 词表版本 + 段落文本），装饰类名复用 `entityChipClass(type, presetKey)`；`pages/writer/entities/HoverCard.tsx` 按 `peerId` 走 `worldEntity:get` 取详情并内置 LRU 缓存。悬停卡有分类专属字段时加宽为两栏：左列名称 / 别名 / 摘要 / 登场 / 关系保持原窄卡内容宽，右列按 `presetKey` 白名单展示全部非空专属字段（物品列品阶等清单字段，角色按时间线列出出生年，自定义子类列 `customFields` 键值；境界体系结构不占子类字段列），空值隐藏、长文本换行不截断；非空字段使整卡宽 560，无字段保持 340；视口不足 620px 时字段区落到下方并以 1px 分隔线隔开，整卡超高时卡片内部滚动。字段数量并入 `contentKey`，详情异步到达后重新贴合锚点；切换实体时清空旧详情，避免旧字段 / 旧宽度残留。

**实体登场位置（首次 / 最后）**（2026-11）：数据由主进程 `match/entityAppearances.ts` 提供（`worldEntity:appearances(bookId)`，按阅读序扫描章节正文，词表复用 `entityMatcher`，实体名 + 别名都参与；按词表版本 / 结构签名 / 各章内容版本校验，必要时整书构建或增量重扫）。**一次阅读序遍历同时记录首次与最后**：首次只在未记录时写入，最后每次覆盖，不做第二遍正文扫描。渲染层 `useEntityAppearances` 按书缓存一次 IPC；章节正文保存成功后由 `useChapterDoc` 广播 `wf:entity-appearances-invalidate`，实体新建 / 更新 / 删除成功后由 `useDossierMutations` 调用同一失效入口，后台重取并保留旧值。设定档案卡（`DossierCard` 的 `info` 槽）、实体总览卡（`EntitiesOverviewPanel` 复用同卡）、悬停卡（关联行之前）、章节 / 大纲右栏只读详情（`AppearanceFields` 两个 `ReadonlyField`）与全书关系大图右栏详情均展示首次 + 最后；位置串共用 `AppearanceLine` + 共享 `PlaceLine`，由 `formatChapterPlace` + `useChapterLabels` 生成（编号数字词跟随界面语言），只到章、不可点击。展示规则统一封装在 `resolveAppearanceRows`：不同章显示首次、最后两行；同一章只显示首次一行；从未登场只显示一行弱化「尚未登场」；加载中 / 失败不渲染。编辑详情 / 编辑弹窗不显示登场。悬停卡把首次 / 最后的出现与高度并入 `contentKey`，异步到达后重新贴合锚点。

**势力组织架构视图**（2026-11）：势力模块标题栏「新建」之后提供「卡片 / 架构」切换（非编辑态在筛选行之前，编辑态在工具栏之后；其它四域不显示，编辑正文时仍保留）。架构视图**只画势力与角色成员**：用 `worldEntity:list(faction)` 取组织节点，用 `worldEntity:list(character)` 补成员名 / 子类（`belongs_to` 两端都需要实体行才能认定成员）；不拉取 `worldview`，世界观层级边与归属边由纯函数 `buildOrgChart` 自然过滤。关系用 `worldEntity:listRefsByBook(bookId, ['superior', 'subordinate', 'peer', 'belongs_to'])` 取 refs-only（不 JOIN 正文），交给 `buildOrgChart` 推导：同一逻辑边双向存储归一、方向冲突 / 环 / 多父收口并回报 `conflicts`，`belongs_to` 按两端类型认定角色成员（反向存储标 `reversed`）；根判据为「无主父即根」——所有无上级势力（含无下级、只有平级者）都直接作为根。画布层改用共享 `CanvasGraph` 的 `layered` 分层模式（`orgChartCanvas` 适配）：势力为圆角矩形、角色成员为圆形，层级边 `hierarchy` 有向实线、归属边 `belonging` 虚线 + 箭头（成员 → 势力）、平级边 `peer` 虚线无箭头（同一无序对只画一条，且不与层级 / 归属边重复，只绘制、不参与分层布局与折叠）；`parentId` 同时服务分层与折叠（成员挂所属势力、子势力挂主父），无上级势力不设父并作为顶层根。无任何层级 / 归属 / 平级边的势力没有可见边，由引擎收入画布底部「未连线势力」托盘（按类型分组，可选中 / 悬停 / 键盘访问、不可拖拽）。分层为确定性 tidy tree：根并排在上、子级逐层向下、父节点居中于子节点、根之间留间距，角色成员作为所属势力的叶子（深度 +1）；折叠 / 展开隐藏后代后立即按剩余节点重排。势力节点可折叠：右上角 `+N` 徽标点击（或键盘 Shift+Enter）收起全部下级与成员；角色成员只读，点击 / Enter 只在画布内高亮，不切换右栏。点击势力节点联动右栏（`activeId` + `onSelect`，沿用卡片视图的未保存守卫与右栏自动展开）；点击与平移共用 4px 阈值；拖拽节点后位置在本次应用会话内保留（筛选 / 折叠 / 切视图不拉回），右下角「重新布局」恢复分层坐标并重新适应画布。冲突以可折叠「数据问题」条展示在画布左下角，范围仅势力间层级关系。分层模式不跑力导向 reheat 与边-节点避让，层级 / 归属线直接按节点边缘裁切；同源近共线边仍按角度扇出（边 > 500 时跳过）。鼠标悬停某条边时高亮该边与两端节点、其余淡化（不改变选中），标签在密集图上避让节点 / 已放置标签 / 其他边，非焦点标签放不下即省略。节点配色取各实体 `presetKey` 对应的预设子类色（自定义 / 未分类回退模块类型色）；画布填充为 18% 子类色不透明淡底，描边 / 发光 / 折叠徽标同源，子类色对 `--pane` 不足 3:1 时向 `--text` 收敛。`orgChart.ts` 为纯函数，不依赖 React / IPC。

架构视图不受标题栏筛选影响：`OrgChartView` 不接 `query`、不做任何节点裁剪，始终渲染全量 `buildOrgChart` 结果；势力切到架构视图时标题栏整行筛选（分类 + 搜索）已由筛选槽视觉收起并挂 `inert`，但筛选状态仍按模块保存在 Context 中，切回卡片视图后筛选行展开、原条件恢复。点击画布空白不会清除当前选中；`conflicts` 与空态均按全量结果判定。

**角色关系图视图**（2026-11）：角色模块标题栏「新建」之后提供「卡片 / 关系图」切换（非编辑态在筛选行之前，编辑态在工具栏之后；仅角色模块显示）。关系图**不新增 IPC**：数据只读 `worldEntity:list(character)` 返回的 `WorldEntityRow.relations` 摘要（`loadRelationSummaryMap` 已填充出边 / 入边、对端类型与 `peerGender` / `peerBirths`），纯函数 `buildCharacterGraph` 只取 `direction === 'out'` 且 `peerEntityType === 'character'` 的摘要，避免同一逻辑关系在两端重复；再按无序对 `min(id):max(id)` 去重，同一对角色只保留源行 id 最小、摘要顺序最前的一条（历史重复数据计入 `duplicatePairs` 且不重复画线）。人物十四码经 `characterRelationGroup` 归入亲缘 / 师承 / 上下级 / 友好 / 敌对，历史角色 ↔ 角色 `belongs_to` 与未知码归 `other`；有向码保留 `from → to` 供 UI 画箭头，对称码标 `symmetric` 由 UI 画实线。节点携带自身 `gender` / `characterBirths`，供有向亲缘边标签写起点身份、对称边比较长幼。所有角色（含 `unlinked`）都是共享 `CanvasGraph` 的 `character` 圆形节点，不设 `parentId`、不参与折叠；已连线角色进力导向主图，未连线角色由 `hideUnlinked = false` 收入画布底部「未连线角色」托盘，按类型分组（角色图单类型也显示「角色」组标题），可选中 / 悬停 / 键盘访问、不可拖拽；关系组关闭后无可见边的角色移入托盘。画布为力导向布局：种子父优先径向簇（角色图无父节点，按邻接顺序铺环形种子），布局稳定前做节点避边，再经斥力 / 弹簧 / 向心 / 阻尼 / 防重叠收敛，同一输入初始位置稳定；拖拽节点、空白平移、滚轮 / 按钮缩放（0.1–2.5）、适应画布与「重新布局」由引擎负责；拖动位置保留到本次应用会话（切视图 / 重开大图不丢，重启复位），筛选 / 折叠不把拖动节点拉回，「重新布局」恢复自动布局并清会话缓存。连线按路由后的曲线做小偏移（±24 / ±40 世界坐标）绕开无关节点，同源近共线边扇出；悬停边高亮该边与两端角色、其余淡化且不改变选中；标签在悬停边、选中节点或缩放 ≥55% 时显示，密集图避让节点、已放置标签与其他边，非焦点标签放不下即省略（节点 > 400 / 边 > 800 时跳过绕行，边 > 500 时跳过扇出）。悬停 / 选中节点时关联边与两端节点高亮、其余弱化，点击节点打开右栏；边标签中，有向亲缘码写起点身份（「父亲」/「儿子」），可判长幼的兄弟姐妹也按起点写单向称谓（如「哥哥」并画 `from → to` 箭头；存储仍对称），无法判断时按起点性别写「兄弟 / 姐妹」且不画箭头，其余码显示关系类型。节点配色取角色预设子类（`character-core` / `character-primary` / `character-secondary` / `character-background`），自定义 / 未分类回退 `character` 模块色；填充为 18% 子类色不透明淡底，描边 / 发光同源，低对比时向 `--text` 收敛。图例列出亲缘 / 师承 / 上下级 / 友好 / 敌对五组与「其他」的去重边数，历史重复对以 `duplicatePairs` 提示；图例按关系分组，不逐个展开角色子类色。关系图只读：图内不能新建 / 修改 / 删除关系，编辑仍回卡片视图的「关联关系」弹窗；没有角色时显示模块空态，已有角色但没有人物关系时全部角色进入底部托盘。

画布为共享 `CanvasGraph`：材质态画布底透明、点阵与节点实色，图例与缩放控件保持不透明；键盘支持方向键、Enter / 空格、Home / End 与 + / - / 0（或 F）。本书种子示范：焦尾生 → 砚秋「父亲」、律无咎 ↔ 砚秋「哥哥 ↔ 弟弟」，无任何关系的墨童进入画布底部「未连线角色」托盘。

关系图不受标题栏筛选影响：切到关系图后分类与搜索整行收起且完全不生效，始终渲染全量图；筛选状态仍按模块保存在 Context 中，切回卡片视图后筛选行展开、原条件恢复。

与势力架构图的边界：两者共用 `CanvasGraph` 引擎与画布控件（架构为 `layered`，关系图为 `force`），数据推导互不复用——`orgChart.ts` 只消费组织四码（`superior` / `subordinate` / `peer` / `belongs_to`）并推导层级 / 成员 / 冲突，`characterGraph.ts` 只消费人物十四码与历史人物 `belongs_to`，不建树、不推导层级，也没有「数据问题」条。

**三张关系图的边名口径**（2026-11）：架构图层级 / 归属 / 平级边名分别为「上级」或「下级」、「属于」「平级」；层级边名按存储行的原始码与发起方取：`superior` 的 `from` 显示「上级」，`subordinate` 的 `from` 显示「下级」，不按归一后的父子方向猜；角色关系图取亲缘称谓或关系类型名，未知码兜底「自定义关系」；全书关系大图按组固定层级（非平级）「上级」/「下级」（同上按原始码与发起方）、平级「平级」、归属「属于」，人物关系取亲缘称谓或类型名，其他依次取类型名、原始码、「自定义关系」。每条边都有非空名称数据；标签显示门槛（缩放 ≥55% / 悬停边 / 选中节点）、避让与上限不变，缩放过小时只是不绘制，不改变边名。

**全书关系大图**（2026-11）：写作页标题栏右侧、设置齿轮之前提供「关系大图」入口（`Ctrl/Cmd + Shift + G`，`Esc` 关闭），以 `?map=1` 状态打开。`Writer` 在三栏末尾各挂一个常驻插槽，`WorldMapLayer` 懒加载的 `WorldMapPage` 经 `createPortal` 分发：左栏筛选 / 图例、中栏画布、右栏详情。`WorkspaceLayout` 的 `.workspace.is-map` 只把原位内容设为 `visibility: hidden`，DOM / 编辑器 / 草稿 / 滚动位置保留；标题栏、活动栏、状态栏与栏宽拖拽照常。无实体左栏的模块打开时左栏临时展开，右栏沿用现有显隐与 ≤1240 断点。

数据**不新增 IPC**：`worldEntity:list(bookId)`（不传类型）与 `worldEntity:listRefsByBook(bookId)`（refs-only）并行读取，`buildWorldGraph` 过滤出 `worldview` / `faction` / `character` / `item` 四类节点，境界体系（`power_system`）不建节点；两端不在图内、自环、人物关系两端非人物、`power_system` 端点等关系记入 `skippedRefs`。关系归组：`superior` / `subordinate` / `peer` → 层级，`belongs_to` → 归属，人物十四码 → 人物，未知 / 空码 → 其他；`subordinate` 归一为「上级 → 下级」并按 `sort_order, id` 只留一条，`peer` 无箭头；`belongs_to` 按「角色 → 组织 / 物品 → 角色 / 物品 → 组织」归一，存储方向相反时标 `reversed`，画布按归一方向画虚线 + 箭头（成员 / 物品 → 组织 / 主人）；人物关系按无序对去重（正 / 反向 / 对称算同一对），其中 `sibling_of` 存储仍对称，画布在可判长幼时按 `from → to` 画单向箭头；未知码按无序对去重；全部重复对计入 `duplicatePairs`。

布局使用 `CanvasGraph` 力导向：已连线的四类实体在主图平铺，未连线节点不参与力导向，固定在画布底部「未连线节点」托盘并按类型分组（世界观 / 势力 / 人物 / 物品），可选中 / 悬停 / 键盘访问、不可拖拽；形状固定为世界观圆角矩形 / 势力圆角矩形 / 人物圆形 / 物品六边形；节点只绘制名称，不显示卡片、别名、摘要或关系数。力导向按层级 / 归属 / 人物 / 其他四组边牵引；种子父优先：类型环铺根，子节点围绕父节点成径向簇，无父类型按邻接顺序铺环；布局稳定前做节点避边，再经斥力 / 弹簧 / 向心 / 防重叠收敛；世界观 / 势力通过父链（层级优先，其次归属）获得折叠能力，人物 / 物品不因有下属获得折叠徽标。节点默认常驻：有可见边的节点留在主图，没有可见边的节点收进底部托盘；左栏「显示未连线节点」关闭时隐藏整个托盘，主图只保留有边节点。主图不画分组框；底部托盘与主图分开，标题带含总数与说明。拖拽节点后位置保留到本次应用会话，切视图 / 重开大图不丢、重启复位；筛选 / 折叠不把拖动节点拉回，只有「重新布局」恢复自动布局，同一输入初始布局稳定。布局参数与三图共用引擎：斥力 10000 / 碰撞间距 32 / 弹簧目标 210（较旧版更疏），平行边间距 30；连线先按路由后的二次贝塞尔采样做小偏移（±24 / ±40）绕开无关节点盒，再对同源近共线边按角度做小幅扇出。边线与箭头先绘制、标签后绘制，标签在 `t=0.5 / 0.38 / 0.62` 等候选位置避让节点、已放置标签与其他边；焦点标签优先，非焦点标签全部候选碰撞时省略；标签最多落位 240 条，超过上限的部分直接省略，待排标签超过 160 条或布局边超过 600 条时跳过其他边采样避让，以控制每帧开销。节点 > 400 或边 > 800 时跳过绕行，边 > 500 时跳过扇出，退回基础曲线。鼠标悬停某条边时高亮该边与两端节点、其余淡化，边悬停不改变选中。

筛选（`worldMapFilterModel.ts`）：四类节点开关、四组关系开关、默认开启的「显示未连线节点」。类型开关只影响节点，关系开关只影响边；边需所属组开启且两端可见；关闭关系组后，只剩这些关系的节点因无可见边移入底部托盘；「显示未连线节点」关闭时整个托盘隐藏。筛选只产生可见集合，主图已有节点保留位置、不重新取景，计数始终取全量。折叠为受控集合：世界观 / 势力有后代时可点右上角 `+N`（或 Shift+Enter）收起全部后代，节点自身保持可见；搜索定位会先展开折叠祖先。搜索匹配名称 / 别名 / 子类（大小写不敏感），基于全量节点，点击结果选中并居中；目标被类型 / 未连线开关隐藏时由 `locateNode` 先恢复可见性。

右栏详情为程序只读语法（共享 `DetailSection` 分区 + `.wf-readonly-block` 值块，不用 `.wf-edit-block` 编辑字段块）：列表行先给名称 / 别名 / 性别 / 出生年与纯文本 `body`；选中时按需 `worldEntity:get` 补标签、分类专属字段（按 `presetKey` 读共享白名单，空值隐藏；物品 / 势力自定义子类读 `customFields`）与 `bodyJson`，正文经 `resolveDocJson(bodyJson, body)` 兜底，读取中 / 失败回退列表行 `body`。基本信息在只读值块内用标准 `.wf-entity-detail__form` / `ReadonlyField` 两列字段网格（一行两项，类型 / 子类 / 关联数等短字段各占一列，别名 / 标签跨两列，空值隐藏；人物性别与出生年并入两列；首次 / 最后登场跨两列，同章只显示首次一行），不再覆写 72px 标签列。详情缓存为 LRU 30（含 `null`，失败不缓存），书籍 / 行 `revision` 签名变化时清空，快速切换用 `cancelled` 丢弃旧结果，切换节点重置右栏滚动。关系取全量边按四组以胶囊展示（「关系文案 + 对端名」，取对端预设子类色，自定义 / 未分类回退类型色，不随关系开关裁剪），点击胶囊定位对端；正文卡吃满剩余高度并内部滚动，只读提示固定在卡底。

画布改用共享 `CanvasGraph`：相机默认 20%–250%，空白拖拽平移、滚轮以鼠标位置缩放、右下角按钮缩放、适应画布（双击空白同效），节点拖拽按 4px 阈值区分点击；悬停边高亮该边与两端节点、其余淡化且不改变选中；键盘为 listbox + `aria-activedescendant`（方向键、Enter / 空格、Home / End、+ / - / 0 / F）。LOD：缩放 <45% 隐藏节点名称与托盘标题 / 组标题、只留形状与预设子类色（自定义 / 未分类回退类型色），<25% 填充改为子类实色；边标签在悬停边 / 选中节点或缩放 ≥55% 时显示，并优先避让节点、其他标签与其他边，密集图上非焦点标签可能省略；节点填充为 18% 子类色不透明淡底，描边 / 发光 / 折叠徽标同源，子类色对 `--pane` 不足 3:1 时向 `--text` 收敛；左栏图例仍按四类类型与四组关系展示，不逐个列出子类色。选中为品牌色 2px 实线沿节点自身轮廓 + 同形状品牌光晕；键盘焦点为品牌色 1.5px 虚线沿同一轮廓，不再画矩形虚线框。材质态画布底透明、点阵与节点实色，图例 / 缩放控件保持不透明。

只读边界：图内无新建 / 连线 / 改类型 / 删除入口，关系仍在卡片「关联关系」弹窗编辑；大图与势力架构图（`orgChart.ts`，只消费组织四码并推导层级 / 冲突）、角色关系图（`characterGraph.ts`，只消费人物十四码）互不复用数据推导，只共用 `CanvasGraph` 引擎与画布控件。境界体系不显示，涉及它的关系跳过并计数。

**右栏实体总览**（2026-11）：章节与大纲模块右栏新增「实体」页签（页签顺序的唯一真源为 `pages/writer/right/rightPaneTabSets.ts`）。数据只发一次 `worldEntity:list(bookId)`（不传 `entityType`），前端 `groupBookEntities` 按 `DOSSIER_MODULES` → `MODULE_ENTITY_TYPE` 的顺序分桶、丢弃空组、组内保持后端顺序，组标题取 `module` ns 的模块名；卡片复用中栏 `DossierCard`（新增 `compact` 透传给 `EntityStyleCard`），不传编辑 / 关系 / 删除入口，只保留「点卡进详情」的按钮语义。详情只读（无 Input / 保存条 / 删除），选中时补一次 `worldEntity:get` 取 `bodyJson` 交 `EntityReadonlyRichText`（`hoverCard=false`，整个面板共用一个 `HoverCard`），并按 `useEntityAppearances` 显示首次与最后登场（同章只显示首次一行，从未登场一行空态）。列表壳 / 详情壳 / 选中态上提为共享件（`ReadonlyOverviewList` / `ReadonlyDetailShell` / `useReadonlyOverviewSelection`），伏笔与灵感页签同步复用；灵感总览的三态顺序随之修正为 loading → error → empty → content。

## 10. 已知边界与技术债

- **旧 `entities` 三表仍在**：`entities` / `entity_aliases` / `entity_relations`（`schema/entities.ts`）与 `world_*` 体系并存，属历史遗留。`entities:list|get|create|update|delete` 仍服务旧表，新功能不得再写入；仅 `entities:match` / `entities:revision` 已切到统一设定库。后续清理批次统一下线旧表与旧通道。
- **无聚合视图**：早期按类型的 5 个视图（`v_worldview` 等）零查询，已随第 2 批删除；当前**没有**跨模块聚合 / 统计视图，汇总需渲染层按 `entity_type` 拉取后自行归并。
- **`subtype_id` 的 NULL 读写口径**：读路径兼容（`LEFT JOIN world_subtypes ... AND st.deleted_at IS NULL`，为 `NULL` 或指向已软删分类时回显空分类名，不丢行）；写路径视为非法 —— `create` 必须解析到合法分类（境界体系自动补默认），`update` 显式传 `null` 直接拒绝，仅境界体系的历史未分类行会在任意更新时补默认分类。老库 `NULL` 数据仍可编辑，但界面要求用户重新选类别。
- **`kind` 字段已废弃**：`WorldEntityDetail.kind` 恒为空串，`Create/Update` 入参中的 `kind` 被忽略；子类真源为 `subtypeId`，`world_power_system.kind`（`powerKind`）已随整表下线，不再读写。境界体系的新结构不叫 `kind`：主大类存 `world_power_structure.main_type`，境界类型存 `world_power_realm.realm_type`。
- **已删列不可回读**：`summary`、`sub_type` 文本列、`status` / `source` / `visibility` / `parent_id` 均为一次性迁移删列，历史值已丢弃（简介并入正文）。
- **世界观自定义子类无字段存储**：`world_custom` 仅承载 item / faction 的自定义子类，世界观自定义分类只能写正文 / 别名 / 标签 / 关系，右栏不出字段组。
- **关系缺少库级唯一约束**：同一对人物由数据层拒绝第二条（正 / 反向 / 对称镜像都算同一对）；其余组合仍只能靠交互层置灰已关联项规避，脚本 / 批量导入路径需自行去重。
- **旧语义码与本次人物码**：`worldRefs:hierarchy:v1` 迁移清空了当时的全部旧关系与旧码；本批重新引入的 `parent_of` / `mentor_of` 等 14 个人物码是新码表定义（`from_type = to_type = 'character'`），与迁移前的同名旧码约束不同，也不复用任何旧关系行。读取侧仍保留 `semantic_code IS NULL` 的空码兜底（界面按「自定义关系」只显示对端名）。
- **登场匹配的已知局限**：单字实体名（如「城」「剑」）在正文中任意同字都会命中，首次 / 最后登场可能远早于 / 晚于真实叙事出场；短名被更长词覆盖时不单独计为登场；同名实体 / 别名共用同一词条时按重叠消解规则只保留一个命中，可能共享同一位置。当前只匹配章节正文（不含章名 / 大纲 / 剧情），精度到章，不提供点击跳转。

- **旧关系图 DOM 组件与布局保留未引用**：`CharacterGraphCanvas` / `CharacterGraphNode` / `CharacterGraphEdge`、`OrgChart` / `OrgChartNode` / `OrgChartMemberCard` / `useOrgChartLines`、`WorldMapNode` / `WorldMapEdge`、`GraphNodeCard` / `GraphUnlinkedSection` / `GraphUnlinkedNode` 及 `worldGraphLayout.ts` / `worldGraphClusters.ts` / `worldGraphHierarchy.ts` 的布局函数已不在三图渲染路径上；文件暂留待单独清理批次，新代码一律使用 `components/graph-canvas/`。

最后核对：2026-12-07
