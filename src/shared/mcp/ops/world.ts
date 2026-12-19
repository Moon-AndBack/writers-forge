/**
 * MCP 桥接协议 · world 域操作参数表（只读 / 写入）。
 *
 * 新增本域操作时只改本文件：参数表与 op 名数组同步维护，
 * `src/shared/mcp/ops/index.ts` 会自动聚合进桥接协议。
 */

/** 统一设定库实体类型（与主进程 WORLD_ENTITY_TYPES 一致；MCP 侧独立声明避免打包主进程代码）。 */
export type BridgeWorldEntityType = 'worldview' | 'character' | 'item' | 'faction' | 'power_system'

/** 设定实体关系查询方向（out = 出边，in = 入边，both = 双向）。 */
export type BridgeWorldRelationDirection = 'out' | 'in' | 'both'

/** 角色出生年锚点（按时间线独立；birthYear 为带符号整数：负=纪前、0=元年、正=纪后）。 */
export interface BridgeWorldCharacterBirth {
  timelineId: string
  birthYear: number
}

/** 用户自定义子类键值字段入参（与 `WorldCustomFieldInput` 一致）。 */
export interface BridgeWorldCustomFieldInput {
  key: string
  value: string
  sortOrder?: number
}

/** 设定实体 create / update 新增的可选字段（与 IPC `parseCreateInput` / `parseUpdatePatch` 同口径）。 */
export interface BridgeWorldEntityExtraFields {
  /** 富文本正文 JSON（整条块级文档真源；提供时覆盖并派生 body）。 */
  bodyJson?: string
  /** 角色性别（`male` / `female` 或自定义原文，≤64 字符）。 */
  gender?: string
  /** 角色出生年数组（整体替换，仅 character 生效）。 */
  characterBirths?: BridgeWorldCharacterBirth[]
  /** 世界观预设子类专属字段（键须命中白名单，生效子类复核）。 */
  worldviewFields?: Record<string, string>
  /** 物品功法预设子类专属字段（键须命中白名单，生效子类复核）。 */
  itemFields?: Record<string, string>
  /** 势力预设子类专属字段（键须命中白名单，生效子类复核）。 */
  factionFields?: Record<string, string>
  /** 用户自定义子类键值字段（仅 item / faction 自定义子类可写）。 */
  customFields?: BridgeWorldCustomFieldInput[]
}

/** world 域只读操作参数表。 */
export interface WorldReadOpParamsMap {
  list_world_entities: { bookId: string; entityType?: string; subtypeId?: number }
  get_world_entity: { id: number }
  list_world_subtypes: { bookId: string; entityType?: string }
  list_world_entity_tags: { bookId: string }
  list_world_entity_appearances: { bookId: string }
  list_world_entity_relations: {
    id: number
    direction?: BridgeWorldRelationDirection
    semanticCode?: string
  }
  list_book_relations: { bookId: string; codes?: string[] }
  list_world_relation_codes: Record<string, never>
}

/** world 域只读操作名联合。 */
export type WorldReadOp = keyof WorldReadOpParamsMap

/** world 域只读操作名白名单。 */
export const WORLD_READ_OPS = [
  'list_world_entities',
  'get_world_entity',
  'list_world_subtypes',
  'list_world_entity_tags',
  'list_world_entity_appearances',
  'list_world_entity_relations',
  'list_book_relations',
  'list_world_relation_codes'
] as const satisfies readonly WorldReadOp[]

/** world 域写操作参数表。 */
export interface WorldWriteOpParamsMap {
  create_world_entity: {
    bookId: string
    entityType: BridgeWorldEntityType
    name: string
    subtypeId?: number
    body?: string
    aliases?: string[]
    tags?: string[]
  } & BridgeWorldEntityExtraFields
  update_world_entity: {
    id: number
    name?: string
    subtypeId?: number
    body?: string
    aliases?: string[]
    tags?: string[]
  } & BridgeWorldEntityExtraFields
  delete_world_entity: { id: number }
  create_world_subtype: {
    bookId: string
    entityType: BridgeWorldEntityType
    name: string
    sortOrder?: number
  }
  update_world_subtype: {
    id: number
    name?: string
    sortOrder?: number
  }
  delete_world_subtype: { id: number }
  ensure_world_subtypes: { bookId: string }
  add_world_relation: {
    bookId: string
    fromId: number
    toId: number
    semanticCode: string
    role?: string
    note?: string
    sortOrder?: number
    validFrom?: string | null
    validTo?: string | null
  }
  update_world_relation: {
    relationId: number
    semanticCode?: string
    role?: string
    note?: string
    sortOrder?: number
    validFrom?: string | null
    validTo?: string | null
  }
  remove_world_relation: { relationId: number }
}

/** world 域写操作名联合。 */
export type WorldWriteOp = keyof WorldWriteOpParamsMap

/** world 域写操作名白名单。 */
export const WORLD_WRITE_OPS = [
  'create_world_entity',
  'update_world_entity',
  'delete_world_entity',
  'create_world_subtype',
  'update_world_subtype',
  'delete_world_subtype',
  'ensure_world_subtypes',
  'add_world_relation',
  'update_world_relation',
  'remove_world_relation'
] as const satisfies readonly WorldWriteOp[]
