import type { WorldPowerStructureInput } from '../../shared/powerSystem'
import type { CharacterBirthAnchor, WorldCustomFieldInput, WorldEntityType } from './worldEntities'

/**
 * 教学书「Writer's Forge · 使用指南」的统一设定库 demo 实体数据
 * （自 `worldEntitySeed.ts` 拆出，§3 单文件 ≤500 行）。
 *
 * 覆盖五大类（worldview / character / item / faction / power_system）：
 * - 世界观：砚境（世界）、文心城（地点）；两者之间以「上级」示范世界观参与关联关系；
 * - 境界体系：**3 个示例**——文心九境（线性九境）、百艺殊途（多轨并行）、
 *   果位与闰位（名额果位）；主大类 / 附加机制 / 境界列表走
 *   `world_power_structure` + `world_power_realm`（B-lite），不再写进正文；
 * - 角色：砚秋（核心人物）、笔灵（主要人物）、墨守拙（主要人物）、律无咎 / 简不孤 / 墨童（次要人物）、
 *   焦尾生（背景人物）；墨童没有任何关系，专门演示关系图的「未连线角色」；
 * - 物品功法：锻笔剑（`武器`）、九转墨丹（`丹药`）、过目成诵（`天赋`）、
 *   云纹墨甲（`装备`）、墨玉原矿（`材料`）走预设子表；
 *   墨玉砚（自定义类型 `法器`）走 `world_custom` 的键值行；
 * - 势力：抄书阁 / 文心分阁 / 京畿分阁（`宗门`）、砚京（`王朝`）、墨阁（`商会`）、
 *   砚律家（`家族`）、断简盟（`联盟`），
 *   分别走对应势力子表；层级、成员与人物关系见 `worldEntitySeed.ts`。
 *
 * 子类口径（第 4 批）：`subTypeName` 为**子类名称**，播种时按
 * `(bookId, entityType, name)` 在 `world_subtypes` 查 id；命中 21 条预设时直接复用，
 * 未命中（如 `法器`）则新建一条自定义分类（`is_custom = 1`），
 * 再把 `subtypeId` 交给 `createWorldEntity`；
 * 境界体系三条示例统一落默认分类「境界体系」（与新建口径一致）。
 * `kind` 列已废弃，物品 / 势力条目**不写**；`world_power_system` 整表下线后，
 * 境界体系改用 `powerStructure` 播种结构化字段（主大类 / 附加机制 / 境界列表）。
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
  aliases: string[]
  tags: string[]
  body: string
  worldviewFields?: Record<string, string>
  itemFields?: Record<string, string>
  factionFields?: Record<string, string>
  /** 自定义子类键值字段（第 5 批：任意字段名 + 文本值，整体替换）。 */
  customFields?: WorldCustomFieldInput[]
  /** 境界体系结构（B-lite，仅 power_system 使用；整体替换写入）。 */
  powerStructure?: WorldPowerStructureInput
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
    worldviewFields: { epoch: '砚历', scale: '中型世界', population: '约三百万' }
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
    aliases: ['九境'],
    tags: ['体系'],
    body: '文心九境是线性体系示例：主大类为等级直升，境界从第一境逐级升到第九境，顺序固定、层层递进。右栏上卡选主大类、附加机制与境界列表，填完点底部「保存」落库；体系内部关系由父境界、顺序与境界类型实时推导。',
    powerStructure: {
      mainType: 'linear',
      plugins: ['resource_cost'],
      realms: [
        { name: '第一境·开笔', requirements: '能静心临帖' },
        { name: '第二境·凝墨', parentIndex: 0, requirements: '连续七日临帖不辍' },
        { name: '第三境·成字', parentIndex: 1, requirements: '写出一幅完整字帖' },
        { name: '第四境·成句', parentIndex: 2, requirements: '以文心驱动三句成文' },
        {
          name: '第五境·成篇',
          parentIndex: 3,
          requirements: '独立抄成一篇经文',
          cost: '心力与墨锭各一'
        },
        { name: '第六境·立章', parentIndex: 4, requirements: '自撰一章并得师长认可' },
        {
          name: '第七境·通卷',
          parentIndex: 5,
          requirements: '通读并校勘一卷残卷',
          cost: '校勘百卷的目力'
        },
        { name: '第八境·化境', parentIndex: 6, requirements: '将墨意化入自身笔迹' },
        { name: '第九境·文心', parentIndex: 7, requirements: '以文心照见一城文字' }
      ]
    }
  },
  {
    key: 'power-paths',
    entityType: 'power_system',
    subTypeName: '境界体系',
    name: '百艺殊途',
    aliases: ['殊途'],
    tags: ['体系'],
    body: '百艺殊途是多轨并行体系示例：主大类为多轨并行，剑修与书修各有一条独立境界序列，互不覆盖。境界列表里两条轨道各以自己的首境为根，轨道内按父境界向下延伸；附加机制开了多轨扩展，用来承载并行轨道。',
    powerStructure: {
      mainType: 'multitrack',
      plugins: ['multitrack_extra'],
      realms: [
        { name: '剑修·剑心', realmType: 'parallel', requirements: '以剑意入定' },
        { name: '剑修·剑意', parentIndex: 0, requirements: '一剑劈开三尺墨雾' },
        { name: '剑修·剑境', parentIndex: 1, requirements: '剑心与剑意合一' },
        { name: '书修·笔意', realmType: 'parallel', requirements: '落笔不滞' },
        { name: '书修·文心', parentIndex: 3, requirements: '以文章打动一位读者' },
        { name: '书修·书境', parentIndex: 4, requirements: '自成一卷可传之书' }
      ]
    }
  },
  {
    key: 'power-fruit',
    entityType: 'power_system',
    subTypeName: '境界体系',
    name: '果位与闰位',
    aliases: ['果位'],
    tags: ['体系'],
    body: '果位与闰位是名额果位体系示例：主大类为名额果位，下品 / 中品 / 上品果位都是独占名额，同一位置只容一人。闰位·借果挂在果位序列之后，只有果位空缺时才能借位；每行境界都勾选「唯一名额」，借位条件写在突破条件里。',
    powerStructure: {
      mainType: 'quota',
      plugins: ['unique_quota'],
      realms: [
        {
          name: '下品果位',
          realmType: 'quota',
          uniqueSlot: true,
          requirements: '夺得一枚空缺果位'
        },
        { name: '中品果位', realmType: 'quota', uniqueSlot: true, parentIndex: 0 },
        { name: '上品果位', realmType: 'quota', uniqueSlot: true, parentIndex: 1 },
        {
          name: '闰位·借果',
          realmType: 'quota',
          uniqueSlot: true,
          parentIndex: 2,
          requirements: '果位空缺时方可借位'
        }
      ]
    }
  },
  {
    key: 'hero',
    entityType: 'character',
    subTypeName: '核心人物',
    name: '砚秋',
    gender: 'male',
    characterBirths: [{ timelineId: 'default', birthYear: 111 }],
    aliases: ['砚秋先生'],
    tags: ['人物'],
    body: '砚秋是抄书阁的抄书人，也是本指南的示范核心人物。角色条目可在卡片铅笔弹窗里改名称、类别（核心人物 / 主要人物 / 次要人物 / 背景人物）与别名；角色卡片也有「关联关系」入口，可把角色挂到势力下（属于），或与物品建立「物品属于角色」。人物关系示范里，焦尾生是砚秋的生父（父母），简不孤是少年时指点他的师父（师父），墨守拙是他曾经的旧上司（上司），笔灵是相伴多年的朋友（朋友），律无咎则是他同父异母的兄长（兄弟姐妹）。'
  },
  {
    key: 'spirit',
    entityType: 'character',
    subTypeName: '主要人物',
    name: '笔灵',
    gender: 'female',
    characterBirths: [{ timelineId: 'default', birthYear: 113 }],
    aliases: ['笔灵子'],
    tags: ['人物'],
    body: '笔灵寄居在锻笔剑中，负责在正文里提醒错字，是本指南的示范主要人物。角色分 核心人物 / 主要人物 / 次要人物 / 背景人物 四类，可在新建与编辑弹窗的「类别」里随时切换；角色卡片有「关联关系」入口，与物品之间的关系会按「物品属于角色」记录。人物关系示范里，笔灵与砚秋以「朋友」相连（剑主与器灵，相伴多年）。'
  },
  {
    key: 'scholar-mo',
    entityType: 'character',
    subTypeName: '主要人物',
    name: '墨守拙',
    gender: 'male',
    characterBirths: [{ timelineId: 'default', birthYear: 96 }],
    aliases: ['墨守'],
    tags: ['人物'],
    body: '墨守拙是京畿分阁的抄书人，也是本指南演示势力成员的主要人物。角色分核心人物 / 主要人物 / 次要人物 / 背景人物四类，可在新建与编辑弹窗的「类别」里随时切换；角色卡片有「关联关系」入口，本书示范里墨守拙以「属于」挂到京畿分阁，架构图会把名字列在该节点的直接成员里。人物关系示范里，墨守拙曾任总阁教习，以「上司」指向砚秋（砚秋的旧上司）。'
  },
  {
    key: 'law-wujiu',
    entityType: 'character',
    subTypeName: '次要人物',
    name: '律无咎',
    gender: 'male',
    characterBirths: [{ timelineId: 'default', birthYear: 104 }],
    aliases: ['无咎'],
    tags: ['人物'],
    body: '律无咎是砚律家的律修士，也是本指南演示「次要人物」子类的角色。次要人物与核心人物 / 主要人物 / 背景人物共用同一套角色字段（名称、别名、性别、出生年）；本书示范里律无咎以「属于」挂到砚律家，让砚京这一支在架构图上出现直接成员。人物关系共十四类（亲缘 / 师承 / 上下级 / 友好 / 敌对），同一对人物只允许一条；律无咎还与砚秋以「兄弟姐妹」相连：他生于纪后 104 年、砚秋生于 111 年，关系胶囊按双方共同时间线比较年龄，砚秋一侧读作「哥哥 律无咎」，律无咎一侧读作「弟弟 砚秋」。'
  },
  {
    key: 'ink-boy',
    entityType: 'character',
    subTypeName: '次要人物',
    name: '墨童',
    gender: 'male',
    characterBirths: [{ timelineId: 'default', birthYear: 117 }],
    aliases: ['墨童子'],
    tags: ['人物'],
    body: '墨童是演示「未连线角色」的次要人物：他没有与任何人物或势力建立关系。角色关系图会把他放进画布内主图下方的「未连线角色」区，这一区随画布一起缩放与平移，但托盘节点不能拖拽；回到卡片视图后，他的关系行保持空白，可随时用「关联关系」按钮补一条。'
  },
  {
    key: 'jian-bugu',
    entityType: 'character',
    subTypeName: '次要人物',
    name: '简不孤',
    gender: 'male',
    characterBirths: [{ timelineId: 'default', birthYear: 99 }],
    aliases: ['简翁'],
    tags: ['人物'],
    body: '简不孤是断简盟的发起人，也是本指南演示「次要人物」子类的角色。联盟来去自由，成员以「属于」登记；本书示范里断简盟在势力架构图中直接作为根节点，简不孤以「属于」成为它的直接成员。人物关系示范里，简不孤少年时指点过砚秋抄书与律法，以「师父」指向砚秋；又与焦尾生是多年对峙的「敌人」。'
  },
  {
    key: 'jiao-weisheng',
    entityType: 'character',
    subTypeName: '背景人物',
    name: '焦尾生',
    gender: 'male',
    characterBirths: [{ timelineId: 'default', birthYear: 88 }],
    aliases: ['焦尾'],
    tags: ['人物'],
    body: '焦尾生是本指南演示「背景人物」子类的角色。背景人物与其它角色类别共用同一套字段；人物关系示范里，焦尾生以「父母」指向砚秋（生父，早年失散，此事尚未公开），并与简不孤以「敌人」相连（早年结怨，多年对峙）。'
  },
  {
    key: 'sword',
    entityType: 'item',
    subTypeName: '武器',
    name: '锻笔剑',
    aliases: ['锻笔'],
    tags: ['器物'],
    body: '锻笔剑是物品功法域「武器」子类示例。物品功法共六种子类（武器 / 功法 / 丹药 / 天赋 / 装备 / 材料），子类决定右栏上段出现哪组专属字段——武器填品阶（tier）/ 攻击力 / 耐久 / 重量 / 材质；专属字段随「武器」子类存放，不记在条目主档，改完点右栏底部「保存」落库。',
    itemFields: {
      tier: '黄阶',
      attack: '锋锐 +12',
      durability: '千年不损',
      weight: '三斤七两',
      material: '墨玉寒铁'
    }
  },
  {
    key: 'pill',
    entityType: 'item',
    subTypeName: '丹药',
    name: '九转墨丹',
    aliases: ['墨丹'],
    tags: ['丹药'],
    body: '九转墨丹是物品功法域「丹药」子类示例：右栏上段先填「品阶」（如丹阶上品），再填药效 / 副作用 / 炼制难度 / 保质期；专属字段随「丹药」子类存放，改完点底部「保存」落库。',
    itemFields: {
      tier: '丹阶上品',
      effect: '落笔成真',
      side_effect: '字迹三日后化墨',
      difficulty: '九转文火',
      shelf_life: '百年不腐'
    }
  },
  {
    key: 'talent',
    entityType: 'item',
    subTypeName: '天赋',
    name: '过目成诵',
    aliases: ['过目不忘'],
    tags: ['天赋'],
    body: '过目成诵是物品功法域「天赋」子类示例：天赋是有品阶的独立实体，专属字段随「天赋」子类存放；右栏上段先填「品阶」（如玄阶），另有天赋类型 / 觉醒条件 / 成长性 / 限制四项专属字段，改完点底部「保存」落库。',
    itemFields: {
      tier: '玄阶',
      talent_type: '记忆类',
      awaken_condition: '读破万卷',
      growth: '随阅读量提升',
      limitation: '只对自己读过的文字有效'
    }
  },
  {
    key: 'armor',
    entityType: 'item',
    subTypeName: '装备',
    name: '云纹墨甲',
    aliases: ['墨甲'],
    tags: ['器物'],
    body: '云纹墨甲是物品功法域「装备」子类示例：右栏上段先填「品阶」（如黄阶），再填增益属性 / 部位 / 套装 / 耐久；旧「防御力」已由「增益属性」取代，专属字段随「装备」子类存放，改完点底部「保存」落库。',
    itemFields: {
      tier: '黄阶',
      buff: '墨气护体',
      slot: '全身',
      set_bonus: '集齐三件墨意不侵',
      durability: '百年不坏'
    }
  },
  {
    key: 'material-ore',
    entityType: 'item',
    subTypeName: '材料',
    name: '墨玉原矿',
    aliases: ['墨矿'],
    tags: ['材料'],
    body: '墨玉原矿是物品功法域「材料」子类示例：材料不再设「品级」，右栏上段只填品阶 / 用途 / 产地 / 储量；「品阶」即等阶（如黄阶），改完点底部「保存」落库。',
    itemFields: {
      tier: '黄阶',
      usage: '铸剑制砚',
      origin: '墨崖深脉',
      reserve: '三千斤'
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
    body: '抄书阁是势力域「宗门」子类示例。势力共五种子类（宗门 / 家族 / 王朝 / 商会 / 联盟），宗门专属字段为山门 / 弟子数 / 功法传承 / 戒律，改完点右栏底部「保存」落库。关系在卡片上的「关联关系」弹窗里登记，目标列本书世界观 / 角色 / 势力 / 境界体系 / 物品功法的条目；本书示范里抄书阁下辖文心分阁与京畿分阁，并以「下级」指向砚京，与墨阁以「平级」互不统属。',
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
    body: '砚律家是势力域「家族」子类示例，也是砚京的御用律族。家族专属字段为字辈 / 家规 / 血脉 / 祖训，改完点右栏底部「保存」落库。本书示范里砚京以「上级」指向砚律家，律无咎以「属于」挂在本族，组织架构图上砚京因此同时拥有抄书阁与砚律家两条下级分支。',
    factionFields: {
      generation: '律字辈',
      family_rules: '《砚律家训》',
      bloodline: '律墨之血',
      ancestral_teaching: '以律护墨'
    }
  },
  {
    key: 'alliance-duanjian',
    entityType: 'faction',
    subTypeName: '联盟',
    name: '断简盟',
    aliases: ['断简会'],
    tags: ['势力'],
    body: '断简盟是势力域「联盟」子类示例，也是文心城中的散修结盟。联盟专属字段为组织形式 / 成员数 / 目标 / 自由度，改完点右栏底部「保存」落库。本书示范里文心城以「上级」指向断简盟，简不孤以「属于」挂在本盟；架构图只画势力，断简盟没有势力上级，因此直接作为根。',
    factionFields: {
      form: '松散结盟',
      members: '散修百余人',
      goal: '互保残卷',
      freedom: '来去自由'
    }
  }
]
