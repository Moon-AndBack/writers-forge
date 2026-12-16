import type {
  CreateEntityInput,
  EntityDetail,
  EntityMatch,
  EntityRow,
  UpdateEntityPatch
} from './entities'

/**
 * preload 类型域 · 旧实体通道签名。
 *
 * 自 `window.d.ts` 按域拆出（§3 单文件 ≤500 行），由 `window.d.ts` 的 `Api`
 * 组合导出；与 `index.ts` 的 `api` 对象逐一对应。
 */
export interface EntitiesApi {
  entities: {
    /** 旧实体表 CRUD（保留兼容；正文匹配链路已改用统一设定库） */
    list: (bookId: string) => Promise<EntityRow[]>
    get: (id: number) => Promise<EntityDetail | null>
    create: (input: CreateEntityInput) => Promise<EntityDetail | null>
    update: (id: number, patch: UpdateEntityPatch) => Promise<EntityDetail | null>
    delete: (id: number) => Promise<boolean>
    /** 正文实体匹配：词表来自统一设定库主表（world_entities + world_aliases） */
    match: (bookId: string, text: string) => Promise<EntityMatch[]>
    /** 批量正文实体匹配：一次 IPC 匹配多段文本（结果与入参等长同序） */
    matchMany: (bookId: string, texts: string[]) => Promise<EntityMatch[][]>
    /** 词表版本签名（统一设定库实体 / 别名变更即变），供渲染层匹配缓存失效判定 */
    revision: (bookId: string) => Promise<string>
  }
}
