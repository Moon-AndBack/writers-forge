import type { ChipColorRow } from './chipColors'
import type {
  BookRefRow,
  CreateWorldEntityInput,
  EntityAppearances,
  UpdateWorldEntityPatch,
  UpdateWorldRefPatch,
  WorldAliasRow,
  WorldEntityDetail,
  WorldEntityRow,
  WorldEntityType,
  WorldRefInput,
  WorldRefRow,
  WorldSemanticCodeRow,
  WorldTagRow,
  WorldTextContent
} from './worldEntity'
import type {
  CreateWorldSubtypeInput,
  UpdateWorldSubtypePatch,
  WorldSubtypeDeleteOutcome,
  WorldSubtypeRow
} from './worldSubtype'

/**
 * preload 类型域 · 统一设定库 / 子类分类 / 胶囊配色通道签名。
 *
 * 自 `window.d.ts` 按域拆出（§3 单文件 ≤500 行），由 `window.d.ts` 的 `Api`
 * 组合导出；与 `index.ts` 的 `api` 对象逐一对应。
 */
export interface WorldApi {
  /** 统一设定库（五类统一寻址，软删除；含别名 / 长文本 / 标签 / 引用；境界体系无专属字段） */
  worldEntity: {
    list: (bookId: string, type?: WorldEntityType, subtypeId?: number) => Promise<WorldEntityRow[]>
    get: (id: number) => Promise<WorldEntityDetail | null>
    create: (input: CreateWorldEntityInput) => Promise<WorldEntityDetail | null>
    update: (id: number, patch: UpdateWorldEntityPatch) => Promise<WorldEntityDetail | null>
    /** 软删除（仅置 deleted_at），命中返回 true */
    delete: (id: number) => Promise<boolean>
    listAliases: (id: number) => Promise<WorldAliasRow[]>
    /** 整体替换别名，实体不存在 / 已软删返回 false */
    setAliases: (id: number, aliases: string[]) => Promise<boolean>
    getText: (id: number) => Promise<WorldTextContent>
    /** 写入长文本（body 纯文本摘要 + bodyJson 富文本 JSON），实体不存在 / 已软删返回 false */
    saveText: (id: number, body: string, bodyJson?: string) => Promise<boolean>
    listTags: (bookId: string) => Promise<WorldTagRow[]>
    /** 整体替换实体标签，返回写入后的标签名；实体不存在 / 已软删返回 null */
    setTags: (id: number, names: string[]) => Promise<string[] | null>
    /** 出边关系（可按语义码筛选） */
    listRefs: (id: number, semanticCode?: string) => Promise<WorldRefRow[]>
    /** 入边关系（引用当前实体的关系，可按语义码筛选） */
    listIncomingRefs: (id: number, semanticCode?: string) => Promise<WorldRefRow[]>
    /** 关系类型字典（界面下拉；`from_type` / `to_type` 仅为元数据） */
    listSemanticCodes: () => Promise<WorldSemanticCodeRow[]>
    /** 某书全量引用（refs-only，不 JOIN 正文；组织架构 / 图谱批量推导用） */
    listRefsByBook: (bookId: string, codes?: string[]) => Promise<BookRefRow[]>
    /** 新增关系；语义码必填且须在字典内 */
    addRef: (input: WorldRefInput) => Promise<WorldRefRow | null>
    /** 更新关系（语义码 / 补充说明 / 备注 / 序 / 有效期） */
    updateRef: (id: number, patch: UpdateWorldRefPatch) => Promise<WorldRefRow | null>
    removeRef: (id: number) => Promise<boolean>
    /** 实体登场位置（按阅读序扫描章节正文，一次返回首次 + 最后；未登场为 null） */
    appearances: (bookId: string) => Promise<EntityAppearances>
  }
  /** 统一设定库：子类分类表（预设 + 自定义，软删除） */
  worldSubtype: {
    list: (bookId: string, entityType?: WorldEntityType) => Promise<WorldSubtypeRow[]>
    /** 创建子类；非法 / 同书同类型已有未软删同名 → null（同名已软删则复活该行） */
    create: (input: CreateWorldSubtypeInput) => Promise<WorldSubtypeRow | null>
    /** 更新名称 / 排序 / 路由键；不存在 / 已软删 / 空补丁 → null */
    update: (id: number, patch: UpdateWorldSubtypePatch) => Promise<WorldSubtypeRow | null>
    /** 删除子类（软删）；非空拒绝 → `inUse`，预设分类 → `notCustom`，异常 → `failed` */
    delete: (id: number) => Promise<WorldSubtypeDeleteOutcome>
    /** 幂等补齐 21 条预设，返回是否新建了至少一行 */
    ensurePresets: (bookId: string) => Promise<boolean>
  }
  /** 胶囊配色表（26 行：21 预设子类 + 5 模块兜底），全局只读 */
  chipColors: {
    list: () => Promise<ChipColorRow[]>
  }
}
