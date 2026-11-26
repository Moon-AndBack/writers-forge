/**
 * 亲缘关系称谓（纯函数，不依赖 React / i18n 实例 / DOM）。
 *
 * 口径：
 * - 卡片 / 胶囊**按对端性别**细化父母 / 子女词：父亲 / 母亲、儿子 / 女儿；性别未设定或
 *   自定义原文（只认 `male` / `female`）时回退中性「父母 / 子女」。
 * - 兄弟姐妹码（`sibling_of`）按双方**共同时间线**的出生年推断：所有共同线结论一致才
 *   给出哥哥 / 弟弟 / 姐姐 / 妹妹；无共同线 / 结论冲突 / 缺数据时回退兄弟 / 姐妹 / 兄弟姐妹。
 *   出生年更小 = 出生更早 = 年长。
 * - 关系图有向亲缘边只写**起点身份**（`from` 的性别词），箭头指向对端；父母 / 子女
 *   始终有向。兄弟姐妹（`sibling_of`）存储仍对称，但画布显示时若双方共同时间线能判
 *   长幼，则按 `from` 一侧改画单向箭头并只写起点称谓（对方年长 → 起点是弟 / 妹，
 *   对方年幼 → 起点是兄 / 姐）；无法判断时不画箭头，按起点性别写「兄弟 / 姐妹」，
 *   无性别写「兄弟姐妹」。
 *
 * 展示文案由调用方注入 `KinTranslate`（`useRelationLabels` 包一层 `dossier` ns），
 * 本模块不出现任何中文字面量，保持可测试与单一真源。
 */
import type { CharacterBirthAnchor } from '../../../../../preload/types/worldEntity'

/** 相对当前实体的关系方向（出边 = 当前条目是 `from`，入边 = 当前条目是 `to`）。 */
export type KinDirection = 'out' | 'in'

/** 称谓计算所需的单端人物信息。 */
export interface KinPerson {
  /** 角色性别：预设 code `male` / `female`；自定义原文按未设定处理。 */
  gender: string
  /** 角色出生年（按时间线独立）；非角色 / 未填写为 `[]`。 */
  characterBirths: readonly CharacterBirthAnchor[]
}

/** 本模块用到的 i18n key（与 `dossier` ns 的 `detail.relation.*` 一一对应）。 */
export type KinLabelKey =
  | 'detail.relation.kin.father'
  | 'detail.relation.kin.mother'
  | 'detail.relation.kin.son'
  | 'detail.relation.kin.daughter'
  | 'detail.relation.kin.elderBrother'
  | 'detail.relation.kin.youngerBrother'
  | 'detail.relation.kin.elderSister'
  | 'detail.relation.kin.youngerSister'
  | 'detail.relation.kin.brother'
  | 'detail.relation.kin.sister'
  | 'detail.relation.kin.sibling'
  // 边标签改单端后两个模板均无调用；保留供未来有向码扩展复用。
  | 'detail.relation.kin.edgeDirected'
  | 'detail.relation.kin.edgeSymmetric'
  // 性别缺失时的中性词：复用关系类型名，避免再造一套「父母 / 子女」文案。
  | 'detail.relation.typeName.parent_of'
  | 'detail.relation.typeName.child_of'

/** 边模板插值参数（普通称谓不需要）；索引签名供 i18next 插值选项结构复用。 */
export interface KinLabelParams {
  from?: string
  to?: string
  elder?: string
  younger?: string
  [key: string]: string | undefined
}

/** 由 `useRelationLabels` 注入的翻译函数。 */
export type KinTranslate = (key: KinLabelKey, params?: KinLabelParams) => string

/** 亲缘三码（父母 / 子女 / 兄弟姐妹）。 */
const KIN_RELATION_CODES: ReadonlySet<string> = new Set(['parent_of', 'child_of', 'sibling_of'])

/** 是否亲缘关系码（其余码走中性类型名 / 对端标签）。 */
export function isKinRelationCode(code: string): boolean {
  return KIN_RELATION_CODES.has(code)
}

/**
 * 性别归类：只认预设 code `male` / `female`；空串与自定义原文一律按未设定处理，
 * 避免把用户自填的性别文本误当预设值参与称谓判断。
 */
export function genderKind(gender: string): 'male' | 'female' | null {
  if (gender === 'male') return 'male'
  if (gender === 'female') return 'female'
  return null
}

/**
 * 兄弟姐妹年龄序（`self` 视角）：
 *
 * - 只比较双方都有的时间线；对每条共同线比较 `birthYear`（0 是合法出生年）；
 * - `peer` 出生年更小 = 更早出生 = 年长，返回 `'elder'`；更大 = `'younger'`；
 * - 无共同时间线、任一侧缺出生年、同一年出生或各共同线结论冲突时返回 `'unknown'`。
 */
export function siblingOrder(
  selfBirths: readonly CharacterBirthAnchor[],
  peerBirths: readonly CharacterBirthAnchor[]
): 'elder' | 'younger' | 'unknown' {
  const selfByTimeline = new Map(selfBirths.map((birth) => [birth.timelineId, birth.birthYear]))
  let verdict: 'elder' | 'younger' | null = null
  for (const birth of peerBirths) {
    const selfYear = selfByTimeline.get(birth.timelineId)
    if (selfYear === undefined) continue
    // 同年出生无法判断长幼；宁可不猜，也不按任意一侧定罪。
    if (birth.birthYear === selfYear) return 'unknown'
    const current = birth.birthYear < selfYear ? 'elder' : 'younger'
    if (verdict === null) verdict = current
    else if (verdict !== current) return 'unknown'
  }
  return verdict ?? 'unknown'
}

/** 双方是否可依据共同时间线的出生年判断兄弟姐妹长幼。 */
export function hasKnownSiblingOrder(
  fromBirths: readonly CharacterBirthAnchor[],
  toBirths: readonly CharacterBirthAnchor[]
): boolean {
  return siblingOrder(fromBirths, toBirths) !== 'unknown'
}

/** 父母词（父亲 / 母亲）：用于对端胶囊与有向边起点的身份。 */
function parentWord(gender: string): KinLabelKey | null {
  const kind = genderKind(gender)
  if (kind === 'male') return 'detail.relation.kin.father'
  if (kind === 'female') return 'detail.relation.kin.mother'
  return null
}

/** 子女词（儿子 / 女儿）：用于对端胶囊与有向边起点的身份。 */
function childWord(gender: string): KinLabelKey | null {
  const kind = genderKind(gender)
  if (kind === 'male') return 'detail.relation.kin.son'
  if (kind === 'female') return 'detail.relation.kin.daughter'
  return null
}

/** 兄弟姐妹称谓（按年龄序 + 性别；无法判断长幼时用兄弟 / 姐妹 / 兄弟姐妹）。 */
function siblingWord(gender: string, order: 'elder' | 'younger' | 'unknown'): KinLabelKey {
  const kind = genderKind(gender)
  if (order === 'elder') {
    if (kind === 'male') return 'detail.relation.kin.elderBrother'
    if (kind === 'female') return 'detail.relation.kin.elderSister'
    return 'detail.relation.kin.sibling'
  }
  if (order === 'younger') {
    if (kind === 'male') return 'detail.relation.kin.youngerBrother'
    if (kind === 'female') return 'detail.relation.kin.youngerSister'
    return 'detail.relation.kin.sibling'
  }
  if (kind === 'male') return 'detail.relation.kin.brother'
  if (kind === 'female') return 'detail.relation.kin.sister'
  return 'detail.relation.kin.sibling'
}

/**
 * 单条人物关系胶囊的**对端称谓词**（不含对端名）：
 *
 * - `parent_of` 出边看对端（子女）、入边看对端（父母）；`child_of` 相反；
 * - `sibling_of` 出 / 入边同口径，按「对端相对当前条目」的长幼与对端性别取词；
 * - 非亲缘码或父母 / 子女缺性别时返回 `null`，由调用方回退中性 `peerLabel`。
 */
export function kinPeerWord(
  code: string,
  direction: KinDirection,
  peer: KinPerson,
  self: KinPerson,
  t: KinTranslate
): string | null {
  if (code === 'parent_of') {
    const key = direction === 'out' ? childWord(peer.gender) : parentWord(peer.gender)
    return key === null ? null : t(key)
  }
  if (code === 'child_of') {
    const key = direction === 'out' ? parentWord(peer.gender) : childWord(peer.gender)
    return key === null ? null : t(key)
  }
  if (code === 'sibling_of') {
    const order = siblingOrder(self.characterBirths, peer.characterBirths)
    return t(siblingWord(peer.gender, order))
  }
  return null
}

/**
 * 关系图边的**亲缘标签**（箭头恒为 `from → to`）：
 *
 * - `parent_of` / `child_of`：只写**起点身份**（`from` 的性别词），箭头指向对端——
 *   `a → b parent_of` 标「父亲」/「母亲」，`a → b child_of` 标「儿子」/「女儿」；
 *   起点性别未设定时回退关系类型名（「父母」/「子女」）；
 * - `sibling_of`：可判长幼时只写**起点称谓**（`to` 年长 → `from` 是弟 / 妹；
 *   `to` 年幼 → `from` 是兄 / 姐），画布按 `from → to` 画单向箭头；无法判断时不画
 *   箭头，按起点性别写「兄弟 / 姐妹」，缺性别写「兄弟姐妹」；
 * - 非亲缘码返回 `null`，由调用方回退关系类型名。
 */
export function kinEdgeLabel(
  code: string,
  from: KinPerson,
  to: KinPerson,
  t: KinTranslate
): string | null {
  if (code === 'parent_of') {
    // 箭头恒为 `from → to`：起点是父母侧，标签只写起点身份，不再带对端子女词。
    return t(parentWord(from.gender) ?? 'detail.relation.typeName.parent_of')
  }
  if (code === 'child_of') {
    // 起点是子女侧；方向语义沿用 T70 修正，标签只写起点身份。
    return t(childWord(from.gender) ?? 'detail.relation.typeName.child_of')
  }
  if (code === 'sibling_of') {
    // `siblingOrder` 返回 `to` 相对 `from` 的长幼：to 年长 → from 是弟 / 妹；
    // to 年幼 → from 是兄 / 姐。无法比较时只取起点性别词，且适配器不画箭头。
    const order = siblingOrder(from.characterBirths, to.characterBirths)
    const fromOrder = order === 'elder' ? 'younger' : order === 'younger' ? 'elder' : 'unknown'
    return t(siblingWord(from.gender, fromOrder))
  }
  return null
}
