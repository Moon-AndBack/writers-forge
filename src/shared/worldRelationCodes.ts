/**
 * 关系语义码真源（中文兜底名 + 人物码分组 / 对称 / 反向映射）。
 *
 * 用途分三层：
 * - **主进程字典**（`worldSemanticCodes.ts`）：用 {@link RELATION_SEMANTIC_LABELS} 写
 *   `world_semantic_codes.note`，并按 {@link CHARACTER_RELATION_CODES} 生成人物码定义
 *   （`from_type` / `to_type` 均为 `character`）；`note` 属**数据常量**（不译），中文字面量即数据。
 * - **主进程写入校验**（`worldRefs.ts`）：用 {@link isCharacterRelationCode} 判定人物关系，
 *   对同一对人物只允许一条关系。
 * - **渲染层取码**（`dossierTree.ts`）：用 {@link CHARACTER_RELATION_CODES} 作为人物 ↔ 人物
 *   的可选码；界面展示名仍走 i18n（`dossier` ns 的 `detail.relation.typeName` /
 *   `detail.relation.peerLabel`，见 `dossier/useRelationLabels.ts`），渲染层不引用本文件中文名。
 *
 * 语义码分三组：
 * - 层级三码（`superior` / `subordinate` / `peer`）：世界观与势力之间可选（含
 *   世界观 ↔ 世界观、世界观 ↔ 势力、势力 ↔ 势力）；
 * - 归属码（`belongs_to`，语义为「from 属于 to」）：其余模块组合通用；
 * - 人物关系十四码（{@link CHARACTER_RELATION_CODES}）：仅角色 ↔ 角色，其中 6 个有向码成
 *   反向对（父母 ↔ 子女、师父 ↔ 徒弟、上司 ↔ 下属），8 个对称码只存一条、两端同标签。
 *
 * 方向口径：`from → to` 记录一条关系，`parent_of` 表示「from 是 to 的父母」；
 * 对称码（如 `friend_of`）无方向语义，仍按一行 `from → to` 存储，出 / 入边显示同一标签。
 * 卡片展示**不以「我」为中心**，而是直接描述对端身份（如当前条目是 `from` 时显示
 * 「子女 对端名」，是 `to` 时显示「父母 对端名」），映射见 `useRelationLabels`。
 */
export const RELATION_SEMANTIC_LABELS: Readonly<Record<string, string>> = {
  superior: '上级',
  subordinate: '下级',
  peer: '平级',
  belongs_to: '属于',
  parent_of: '父母',
  child_of: '子女',
  mentor_of: '师父',
  apprentice_of: '徒弟',
  leader_of: '上司',
  reports_to: '下属',
  sibling_of: '兄弟姐妹',
  spouse_of: '配偶',
  friend_of: '朋友',
  ally_of: '盟友',
  fellow_disciple_of: '同门',
  enemy_of: '敌人',
  rival_of: '对手',
  lover_of: '恋人'
}

/** 取语义码中文兜底名；未知 / 空码返回空串（调用方按自身兜底）。 */
export function relationSemanticLabel(code: string): string {
  return RELATION_SEMANTIC_LABELS[code] ?? ''
}

/** 人物关系分组键（下拉按组排序；`Select` 不支持分组标题，靠码序表达）。 */
export type CharacterRelationGroup = 'kin' | 'mentorship' | 'rank' | 'friendly' | 'hostile'

/** 人物关系分组顺序：亲缘 → 师承 → 上下级 → 友好 → 敌对。 */
export const CHARACTER_RELATION_GROUP_ORDER: readonly CharacterRelationGroup[] = [
  'kin',
  'mentorship',
  'rank',
  'friendly',
  'hostile'
]

/** 人物关系码 → 分组（组内顺序即下拉顺序）。 */
export const CHARACTER_RELATION_GROUPS: Readonly<
  Record<CharacterRelationGroup, readonly string[]>
> = {
  kin: ['parent_of', 'child_of', 'sibling_of', 'spouse_of'],
  mentorship: ['mentor_of', 'apprentice_of', 'fellow_disciple_of'],
  rank: ['leader_of', 'reports_to'],
  friendly: ['friend_of', 'ally_of', 'lover_of'],
  hostile: ['enemy_of', 'rival_of']
}

/** 人物关系十四码（顺序即分组顺序：亲缘 / 师承 / 上下级 / 友好 / 敌对）。 */
export const CHARACTER_RELATION_CODES: readonly string[] = CHARACTER_RELATION_GROUP_ORDER.flatMap(
  (group) => CHARACTER_RELATION_GROUPS[group]
)

const CHARACTER_RELATION_CODE_SET: ReadonlySet<string> = new Set(CHARACTER_RELATION_CODES)

/** 是否人物关系码（仅角色 ↔ 角色可选；用于写入校验与去重范围）。 */
export function isCharacterRelationCode(code: string): boolean {
  return CHARACTER_RELATION_CODE_SET.has(code)
}

/** 人物关系码所属分组；非人物码返回 `null`。 */
export function characterRelationGroup(code: string): CharacterRelationGroup | null {
  for (const group of CHARACTER_RELATION_GROUP_ORDER) {
    if (CHARACTER_RELATION_GROUPS[group].includes(code)) return group
  }
  return null
}

/** 对称码：只存一条，出 / 入边显示同一标签（不双向各存一条）。 */
export const SYMMETRIC_RELATION_CODES: ReadonlySet<string> = new Set([
  'sibling_of',
  'spouse_of',
  'friend_of',
  'ally_of',
  'fellow_disciple_of',
  'enemy_of',
  'rival_of',
  'lover_of'
])

/** 是否对称人物码（无向语义）。 */
export function isSymmetricRelationCode(code: string): boolean {
  return SYMMETRIC_RELATION_CODES.has(code)
}

/** 有向人物码的反向码映射（父母 ↔ 子女 / 师父 ↔ 徒弟 / 上司 ↔ 下属）。 */
export const RELATION_INVERSE_CODES: Readonly<Record<string, string>> = {
  parent_of: 'child_of',
  child_of: 'parent_of',
  mentor_of: 'apprentice_of',
  apprentice_of: 'mentor_of',
  leader_of: 'reports_to',
  reports_to: 'leader_of'
}

/** 取有向人物码的反向码；对称码 / 非人物码返回 `null`。 */
export function inverseRelationCode(code: string): string | null {
  return RELATION_INVERSE_CODES[code] ?? null
}
