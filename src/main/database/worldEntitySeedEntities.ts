import type { CharacterBirthAnchor, WorldCustomFieldInput, WorldEntityType } from './worldEntities'

/**
 * 教学书「Writer's Forge · 使用指南」的统一设定库 demo 实体数据
 * （自 `worldEntitySeed.ts` 拆出，§3 单文件 ≤500 行）。
 *
 * 覆盖五大类（worldview / character / item / faction / power_system）：
 * - 世界观：砚境（世界）、文心城（地点）；两者之间以「上级」示范世界观参与关联关系；
 * - 境界体系：**3 个示例**——文心九境（线性）、百艺殊途（多途径）、
 *   果位与闰位（果位 / 闰位两类），各自只写「体系类型」；
 * - 角色：砚秋（主角）、笔灵（配角）、墨守拙（配角）、律无咎 / 简不孤 / 墨童（龙套）、
 *   焦尾生（反派）；墨童没有任何关系，专门演示关系图的「未连线角色」；
 * - 物品功法：锻笔剑（`武器`）、过目成诵（`天赋`）走预设子表；
 *   墨玉砚（自定义类型 `法器`）走 `world_custom` 的键值行；
 * - 势力：抄书阁 / 文心分阁 / 京畿分阁（`宗门`）、砚京（`王朝`）、墨阁（`商会`）、
 *   砚律家（`家族`）、断简盟（`散修联盟`）、墨蚀教 / 焦墨坛 / 残卷堂（`魔教`），
 *   分别走对应势力子表；层级、成员与人物关系见 `worldEntitySeed.ts`。
 *
 * 子类口径（第 4 批）：`subTypeName` 为**子类名称**，播种时按
 * `(bookId, entityType, name)` 在 `world_subtypes` 查 id；命中 23 条预设时直接复用，
 * 未命中（如 `法器`）则新建一条自定义分类（`is_custom = 1`），
 * 再把 `subtypeId` 交给 `createWorldEntity`；
 * 境界体系三条示例统一落默认分类「境界体系」（与新建口径一致）。
 * `kind` 列已废弃，物品 / 势力条目**不写**（仅境界体系用 `kind` 表示体系类型，
 * 写入 `world_power_system.kind`）。
 */

/** 示范实体定义。 */
export interface SeedEntity {
  key: string
  entityType: WorldEntityType
  /** 子类名称；播种时解析为 `world_subtypes.id`。 */
  subTypeName: string
  name: string
  /** 角色性别：预设 code `male` / `female`（自定义原文同理）。 */
  gender?: string
  /** 角色出生年（按时间线独立；示范数据只挂默认时间线）。 */
  characterBirths?: CharacterBirthAnchor[]
  /** 仅境界体系使用（体系类型：线性 / 多途径 / 果位）；物品 / 势力子类走 `subTypeName`。 */
  kind?: string
  grade?: string
  rank?: number
  aliases: string[]
  tags: string[]
  body: string
  worldviewFields?: Record<string, string>
  itemFields?: Record<string, string>
  factionFields?: Record<string, string>
  /** 自定义子类键值字段（第 5 批：任意字段名 + 文本值，整体替换）。 */
  customFields?: WorldCustomFieldInput[]
}

/** 五大类示范实体。 */
export const DEMO_ENTITIES: ReadonlyArray<SeedEntity> = [
  {
    key: 'world',
    entityType: 'worldview',
    subTypeName: '世界概况',
    name: '砚境',
    aliases: ['砚界', '文心界'],
    tags: ['地理'],
    body: '砚境是这本指南演示用的总世界。天穹如砚，云气化墨，山川河流都是未干透的字迹。世界观条目也参与关联关系：卡片上的「关联关系」按钮可把砚境与势力、其它世界观条目的层级登记下来。本书示范里砚境以「上级」指向文心城；这些关系只显示在卡片与关系弹窗，不进入势力架构图。',
    worldviewFields: { era: '砚历元年', scale: '中型世界', population: '约三百万', epoch: '砚历' }
  },
  {
    key: 'city',
    entityType: 'worldview',
    subTypeName: '地理环境',
    name: '文心城',
    aliases: ['文心'],
    tags: ['地理'],
    body: '文心城位于砚境正中，城中的抄书阁负责誊抄与校勘。世界观条目也能作为关联目标；本书示范里砚境以「上级」指向文心城，文心城的关系摘要会显示「上级 砚境」。城中另有断简盟，关系上作为文心城的下级势力；但世界观不进入势力架构图，断简盟在架构图中直接作为根。',
    worldviewFields: {
      coordinates: '砚境·中央',
      climate: '温和',
      area: '方圆百里',
      terrain: '平原'
    }
  },
  {
    key: 'power-linear',
    entityType: 'power_system',
    subTypeName: '境界体系',
    name: '文心九境',
    kind: '线性',
    aliases: ['九境'],
    tags: ['体系'],
    body: '文心九境是线性体系示例：境界从第一境逐级升到第九境，顺序固定、层层递进。点卡片后右栏上段把「体系类型」填成线性，再把完整的境界序列写进下段正文，点底部「保存」落库。'
  },
  {
    key: 'power-paths',
    entityType: 'power_system',
    subTypeName: '境界体系',
    name: '百艺殊途',
    kind: '多途径',
    aliases: ['殊途'],
    tags: ['体系'],
    body: '百艺殊途是多途径体系示例：同一体系下可以并行多条修行方向（如剑修 / 书修）。点卡片后在右栏上段把「体系类型」填成多途径，每条方向的境界序列与突破条件都写进下段正文，点底部「保存」落库。'
  },
  {
    key: 'power-fruit',
    entityType: 'power_system',
    subTypeName: '境界体系',
    name: '果位与闰位',
    kind: '果位',
    aliases: ['果位'],
    tags: ['体系'],
    body: '果位与闰位演示特殊境界结构：果位是正位序列（下品 → 中品 → 上品），闰位是借位序列。点卡片后在右栏上段把「体系类型」填成果位，两者的转化条件写进下段正文，点底部「保存」落库。'
  },
  {
    key: 'hero',
    entityType: 'character',
    subTypeName: '主角',
    name: '砚秋',
    gender: 'male',
    characterBirths: [{ timelineId: 'default', birthYear: 111 }],
    aliases: ['砚秋先生'],
    tags: ['人物'],
    body: '砚秋是抄书阁的抄书人，也是本指南的示范主角。角色条目可在卡片铅笔弹窗里改名称、类别（主角 / 配角 / 龙套 / 反派）与别名；角色卡片也有「关联关系」入口，可把角色挂到势力下（属于），或与物品建立「物品属于角色」。人物关系示范里，焦尾生是砚秋的生父（父母），简不孤是少年时指点他的师父（师父），墨守拙是他曾经的旧上司（上司），笔灵是相伴多年的朋友（朋友），律无咎则是他同父异母的兄长（兄弟姐妹）。'
  },
  {
    key: 'spirit',
    entityType: 'character',
    subTypeName: '配角',
    name: '笔灵',
    gender: 'female',
    characterBirths: [{ timelineId: 'default', birthYear: 113 }],
    aliases: ['笔灵子'],
    tags: ['人物'],
    body: '笔灵寄居在锻笔剑中，负责在正文里提醒错字，是本指南的示范配角。角色分 主角 / 配角 / 龙套 / 反派 四类，可在新建与编辑弹窗的「类别」里随时切换；角色卡片有「关联关系」入口，与物品之间的关系会按「物品属于角色」记录。人物关系示范里，笔灵与砚秋以「朋友」相连（剑主与器灵，相伴多年）。'
  },
  {
    key: 'scholar-mo',
    entityType: 'character',
    subTypeName: '配角',
    name: '墨守拙',
    gender: 'male',
    characterBirths: [{ timelineId: 'default', birthYear: 96 }],
    aliases: ['墨守'],
    tags: ['人物'],
    body: '墨守拙是京畿分阁的抄书人，也是本指南演示势力成员的配角。角色分主角 / 配角 / 龙套 / 反派四类，可在新建与编辑弹窗的「类别」里随时切换；角色卡片有「关联关系」入口，本书示范里墨守拙以「属于」挂到京畿分阁，架构图会把名字列在该节点的直接成员里。人物关系示范里，墨守拙曾任总阁教习，以「上司」指向砚秋（砚秋的旧上司）。'
  },
  {
    key: 'law-wujiu',
    entityType: 'character',
    subTypeName: '龙套',
    name: '律无咎',
    gender: 'male',
    characterBirths: [{ timelineId: 'default', birthYear: 104 }],
    aliases: ['无咎'],
    tags: ['人物'],
    body: '律无咎是砚律家的律修士，也是本指南演示「龙套」子类的角色。龙套与主角 / 配角 / 反派共用同一套角色字段（名称、别名、性别、出生年）；本书示范里律无咎以「属于」挂到砚律家，让砚京这一支在架构图上出现直接成员。人物关系共十四类（亲缘 / 师承 / 上下级 / 友好 / 敌对），同一对人物只允许一条；律无咎还与砚秋以「兄弟姐妹」相连：他生于纪后 104 年、砚秋生于 111 年，关系胶囊按双方共同时间线比较年龄，砚秋一侧读作「哥哥 律无咎」，律无咎一侧读作「弟弟 砚秋」。'
  },
  {
    key: 'ink-boy',
    entityType: 'character',
    subTypeName: '龙套',
    name: '墨童',
    gender: 'male',
    characterBirths: [{ timelineId: 'default', birthYear: 117 }],
    aliases: ['墨童子'],
    tags: ['人物'],
    body: '墨童是演示「未连线角色」的龙套：他没有与任何人物或势力建立关系。角色关系图会把他放进画布内主图下方的「未连线角色」区，这一区随画布一起缩放与平移，卡片也能单独拖拽；回到卡片视图后，他的关系行保持空白，可随时用「关联关系」按钮补一条。'
  },
  {
    key: 'jian-bugu',
    entityType: 'character',
    subTypeName: '龙套',
    name: '简不孤',
    gender: 'male',
    characterBirths: [{ timelineId: 'default', birthYear: 99 }],
    aliases: ['简翁'],
    tags: ['人物'],
    body: '简不孤是断简盟的发起人，也是本指南演示「龙套」子类的角色。散修联盟来去自由，成员以「属于」登记；本书示范里简不孤挂到断简盟，架构图上文心城的下级分支因此有一名直接成员。人物关系示范里，简不孤少年时指点过砚秋抄书与律法，以「师父」指向砚秋；又与焦尾生是多年对峙的「敌人」。'
  },
  {
    key: 'jiao-weisheng',
    entityType: 'character',
    subTypeName: '反派',
    name: '焦尾生',
    gender: 'male',
    characterBirths: [{ timelineId: 'default', birthYear: 88 }],
    aliases: ['焦尾'],
    tags: ['人物'],
    body: '焦尾生是墨蚀教教主，也是本指南演示「反派」子类的角色。反派与其它角色类别共用同一套字段；本书示范里焦尾生以「属于」挂到墨蚀教，焦墨坛、残卷堂两级分坛因此成为层层下辖的示例子树。人物关系示范里，焦尾生以「父母」指向砚秋（生父，早年失散，此事尚未公开），并与简不孤以「敌人」相连（墨蚀教与断简盟多年对峙）。'
  },
  {
    key: 'sword',
    entityType: 'item',
    subTypeName: '武器',
    name: '锻笔剑',
    grade: '上品',
    rank: 3,
    aliases: ['锻笔'],
    tags: ['器物'],
    body: '锻笔剑是物品功法域「武器」子类示例。物品功法共六种子类（武器 / 功法 / 丹药 / 天赋 / 装备 / 材料），子类决定右栏上段出现哪组专属字段——武器填攻击力 / 耐久 / 重量 / 材质；品阶与档位随「武器」子类存放，不记在条目主档，改完点右栏底部「保存」落库。',
    itemFields: {
      attack: '锋锐 +12',
      durability: '千年不损',
      weight: '三斤七两',
      material: '墨玉寒铁'
    }
  },
  {
    key: 'talent',
    entityType: 'item',
    subTypeName: '天赋',
    name: '过目成诵',
    grade: '甲等',
    rank: 2,
    aliases: ['过目不忘'],
    tags: ['天赋'],
    body: '过目成诵是物品功法域「天赋」子类示例：天赋是有品阶的独立实体，品阶 / 档位随「天赋」子类存放；右栏上段另有天赋类型 / 觉醒条件 / 成长性 / 限制四项专属字段，改完点底部「保存」落库。',
    itemFields: {
      talent_type: '记忆类',
      awaken_condition: '读破万卷',
      growth: '随阅读量提升',
      limitation: '只对自己读过的文字有效'
    }
  },
  {
    key: 'artifact',
    entityType: 'item',
    subTypeName: '法器',
    name: '墨玉砚',
    aliases: ['墨砚'],
    tags: ['器物', '古物'],
    body: '墨玉砚演示自定义类型：子类「法器」不在物品功法六个预设里，因此右栏上段显示可自由增删的键值字段（字段名 + 字段值），而不是任何一组预设专属字段。字段名由你自定，点「添加字段」增行，改完点底部「保存」落库，也可随时删除。',
    customFields: [
      { key: '砚式', value: '随形砚，砚池如未干的墨迹' },
      { key: '墨意', value: '砚台内里封存着一缕未干的墨意。' }
    ]
  },
  {
    key: 'faction',
    entityType: 'faction',
    subTypeName: '宗门',
    name: '抄书阁',
    aliases: ['誊抄阁'],
    tags: ['势力'],
    body: '抄书阁是势力域「宗门」子类示例。势力共六种子类（宗门 / 家族 / 王朝 / 商会 / 散修联盟 / 魔教），宗门专属字段为山门 / 弟子数 / 功法传承 / 戒律，改完点右栏底部「保存」落库。关系在卡片上的「关联关系」弹窗里登记，目标列本书世界观 / 角色 / 势力 / 境界体系 / 物品功法的条目；本书示范里抄书阁下辖文心分阁与京畿分阁，并以「下级」指向砚京，与墨阁以「平级」互不统属。',
    factionFields: {
      gate: '文心城北 · 墨崖',
      disciples: '三百余人',
      heritage: '《抄书九诀》',
      precepts: '不得涂改他人文字'
    }
  },
  {
    key: 'dynasty',
    entityType: 'faction',
    subTypeName: '王朝',
    name: '砚京',
    aliases: ['砚京王朝'],
    tags: ['势力'],
    body: '砚京是势力域「王朝」子类示例。王朝专属字段为疆域 / 律法 / 军队 / 都城，改完点右栏底部「保存」落库。本书示范里砚京以「上级」指向抄书阁；砚律家为御用律族，同样挂在砚京之下。世界观条目同样可作为目标或来源。',
    factionFields: {
      territory: '砚境中枢 · 九城',
      law: '《砚律》',
      army: '墨甲三千',
      capital: '砚京'
    }
  },
  {
    key: 'guild',
    entityType: 'faction',
    subTypeName: '商会',
    name: '墨阁',
    aliases: ['墨阁商会'],
    tags: ['势力'],
    body: '墨阁是势力域「商会」子类示例。商会专属字段为经营范围 / 资金 / 分号 / 信誉，改完点右栏底部「保存」落库。本书示范里墨阁与抄书阁以「平级」互不统属，用来演示平级关系；世界观条目同样可作为目标或来源。',
    factionFields: {
      business: '文房器物与古卷',
      funds: '白银十万两',
      branches: '文心城 / 砚京 / 墨崖',
      reputation: '童叟无欺'
    }
  },
  {
    key: 'branch-wx',
    entityType: 'faction',
    subTypeName: '宗门',
    name: '文心分阁',
    aliases: ['文心阁'],
    tags: ['势力'],
    body: '文心分阁是势力域「宗门」子类示例，也是抄书阁在文心城南的分支。宗门专属字段为山门 / 弟子数 / 功法传承 / 戒律，改完点右栏底部「保存」落库。本书示范里抄书阁以「上级」指向文心分阁，笔灵以「属于」挂在本阁，组织架构图上形成「砚京 → 抄书阁 → 文心分阁」的三级分支。',
    factionFields: {
      gate: '文心城南 · 墨池巷',
      disciples: '八十余人',
      heritage: '《抄书九诀》残卷',
      precepts: '只抄不评'
    }
  },
  {
    key: 'branch-jj',
    entityType: 'faction',
    subTypeName: '宗门',
    name: '京畿分阁',
    aliases: ['京畿阁'],
    tags: ['势力'],
    body: '京畿分阁是势力域「宗门」子类示例，也是抄书阁设在砚京东市的分支。宗门专属字段为山门 / 弟子数 / 功法传承 / 戒律，改完点右栏底部「保存」落库。本书示范里抄书阁以「上级」指向京畿分阁，墨守拙以「属于」挂在本阁；它与文心分阁同列抄书阁之下，用来演示同一上级的多个下级。',
    factionFields: {
      gate: '砚京 · 东市',
      disciples: '五十余人',
      heritage: '《砚律抄本》',
      precepts: '不得私藏禁书'
    }
  },
  {
    key: 'family-law',
    entityType: 'faction',
    subTypeName: '家族',
    name: '砚律家',
    aliases: ['律族'],
    tags: ['势力'],
    body: '砚律家是势力域「家族」子类示例，也是砚京的御用律族。家族专属字段为家主 / 家规 / 血脉 / 祖训，改完点右栏底部「保存」落库。本书示范里砚京以「上级」指向砚律家，律无咎以「属于」挂在本族，组织架构图上砚京因此同时拥有抄书阁与砚律家两条下级分支。',
    factionFields: {
      patriarch: '律守正',
      family_rules: '《砚律家训》',
      bloodline: '律墨之血',
      ancestral_teaching: '以律护墨'
    }
  },
  {
    key: 'alliance-duanjian',
    entityType: 'faction',
    subTypeName: '散修联盟',
    name: '断简盟',
    aliases: ['断简会'],
    tags: ['势力'],
    body: '断简盟是势力域「散修联盟」子类示例，也是文心城中的散修结盟。散修联盟专属字段为形式 / 成员 / 宗旨 / 自由，改完点右栏底部「保存」落库。本书示范里文心城以「上级」指向断简盟，简不孤以「属于」挂在本盟；架构图只画势力，断简盟没有势力上级，因此直接作为根。',
    factionFields: {
      form: '松散结盟',
      members: '散修百余人',
      goal: '互保残卷',
      freedom: '来去自由'
    }
  },
  {
    key: 'demon-mo',
    entityType: 'faction',
    subTypeName: '魔教',
    name: '墨蚀教',
    aliases: ['墨蚀'],
    tags: ['势力'],
    body: '墨蚀教是势力域「魔教」子类示例，也是本书唯一的魔教根节点。魔教专属字段为教义 / 仪式 / 禁忌 / 势力范围，改完点右栏底部「保存」落库。本书示范里墨蚀教以「上级」指向焦墨坛，焦尾生以「属于」挂在本教；它与砚境、砚京各成一棵树，用来演示互不统属的多个根。',
    factionFields: {
      doctrine: '墨蚀万物',
      ritual: '焦墨祭',
      taboo: '不得复原残卷',
      sphere: '砚京西境'
    }
  },
  {
    key: 'demon-altar',
    entityType: 'faction',
    subTypeName: '魔教',
    name: '焦墨坛',
    aliases: ['西境分坛'],
    tags: ['势力'],
    body: '焦墨坛是势力域「魔教」子类示例，也是墨蚀教在西境的分坛。魔教专属字段为教义 / 仪式 / 禁忌 / 势力范围，改完点右栏底部「保存」落库。本书示范里墨蚀教以「上级」指向焦墨坛，焦墨坛再以「上级」指向残卷堂，形成三层魔教分支。',
    factionFields: {
      doctrine: '分坛承教',
      ritual: '焚简',
      taboo: '不得私传',
      sphere: '西境焦崖'
    }
  },
  {
    key: 'demon-hall',
    entityType: 'faction',
    subTypeName: '魔教',
    name: '残卷堂',
    aliases: ['书窟'],
    tags: ['势力'],
    body: '残卷堂是势力域「魔教」子类示例，也是焦墨坛地下的书窟。魔教专属字段为教义 / 仪式 / 禁忌 / 势力范围，改完点右栏底部「保存」落库。本书示范里焦墨坛以「上级」指向残卷堂，它是墨蚀教一支的最末级节点，没有下级也没有直接成员，用来演示树的叶节点。',
    factionFields: {
      doctrine: '残卷即真',
      ritual: '补卷',
      taboo: '不得读全卷',
      sphere: '地下书窟'
    }
  }
]
