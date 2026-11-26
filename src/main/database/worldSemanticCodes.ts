import { CHARACTER_RELATION_CODES, RELATION_SEMANTIC_LABELS } from '../../shared/worldRelationCodes'

/**
 * 统一设定库 · 关系类型（语义码）字典真源（码与类型约束；展示名由渲染层 i18n 提供，
 * `note` 取自共享层、仅作未知 / 自定义码兜底）。
 *
 * 关系类型分两组：
 * - 组织 / 通用四码（`from_type` / `to_type` 均为 `NULL`，不限模块）：层级三码
 *   `superior`（上级，源是目标的上级）、`subordinate`（下级，源是目标的下级）、
 *   `peer`（平级，两端互不统属），以及 `belongs_to`（属于，语义为「from 属于 to」；
 *   角色属于势力、物品属于角色等；角色 → 物品由界面层自动反向写为「物品属于角色」）；
 * - 人物关系十四码（`from_type = to_type = 'character'`）：父母 / 子女、师父 / 徒弟、
 *   上司 / 下属为有向码（反向成对），兄弟姐妹 / 配偶 / 朋友 / 盟友 / 同门 / 敌人 /
 *   对手 / 恋人为对称码（只存一条）；码表顺序即界面下拉的分组顺序，见共享层
 *   {@link CHARACTER_RELATION_CODES}。
 *
 * `from_type` / `to_type` 非 `NULL` 的码由写入路径校验两端实体类型（人物码仅角色 ↔ 角色）；
 * 组织 / 通用四码仍为 `NULL`，某对模块能选哪些码由渲染层按模块组合计算
 * （`dossierTree.ts` 的 `relationCodesForPair`），字典本身不按模块收窄，便于后续扩展组合
 * 而无需迁移。`note` 为**数据常量**（不译），中文字面量取自共享层
 * `src/shared/worldRelationCodes.ts`；它在界面上的用途已收缩为「未知 / 自定义语义码
 * 兜底」，内置码的展示名改由渲染层 i18n（`dossier` ns 的 `detail.relation.typeName`）提供。
 *
 * 消费方：
 * - `worldEntitySeed.ts` 的 `seedSemanticCodeDictionary()`（每次启动幂等补齐全部码）；
 * - `worldRefsHierarchyMigration.ts`（一次性清空旧码并重灌组织四码基线）。
 * 两处共用本文件的码常量（种子覆盖人物码），禁止各写一份，避免字典漂移。
 */
export interface SemanticCodeDef {
  code: string
  fromType: string | null
  toType: string | null
  note: string
}

/** 人物关系码定义（两端均为角色；`note` 取共享层中文兜底名）。 */
export const CHARACTER_SEMANTIC_CODES: ReadonlyArray<SemanticCodeDef> =
  CHARACTER_RELATION_CODES.map((code) => ({
    code,
    fromType: 'character',
    toType: 'character',
    note: RELATION_SEMANTIC_LABELS[code] ?? ''
  }))

/**
 * 组织 / 通用四码（迁移基线；`from_type` / `to_type` 为 `NULL`，不限模块）。
 * 第 8 批关系体系收敛时只保留这四码；人物码由 `CHARACTER_SEMANTIC_CODES` 另行追加。
 */
export const ORGANIZATION_SEMANTIC_CODES: ReadonlyArray<SemanticCodeDef> = [
  { code: 'superior', fromType: null, toType: null, note: RELATION_SEMANTIC_LABELS.superior },
  {
    code: 'subordinate',
    fromType: null,
    toType: null,
    note: RELATION_SEMANTIC_LABELS.subordinate
  },
  { code: 'peer', fromType: null, toType: null, note: RELATION_SEMANTIC_LABELS.peer },
  {
    code: 'belongs_to',
    fromType: null,
    toType: null,
    note: RELATION_SEMANTIC_LABELS.belongs_to
  }
]

/**
 * 关系类型字典（顺序即界面默认展示顺序的稳定来源；数组名沿用历史命名，
 * 现包含组织 / 通用四码 + 人物关系十四码）。
 */
export const HIERARCHY_SEMANTIC_CODES: ReadonlyArray<SemanticCodeDef> = [
  ...ORGANIZATION_SEMANTIC_CODES,
  ...CHARACTER_SEMANTIC_CODES
]

/** 允许保留的语义码（迁移按此白名单清理旧码）。 */
export const HIERARCHY_SEMANTIC_CODE_NAMES: readonly string[] = HIERARCHY_SEMANTIC_CODES.map(
  (entry) => entry.code
)
