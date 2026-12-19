import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import {
  CUSTOM_FIELD_LIMITS,
  FACTION_SUBTYPE_FIELDS,
  ITEM_SUBTYPE_FIELDS,
  WORLDVIEW_SUBTYPE_FIELDS
} from '../../../../src/shared/worldSubtypeFields'
import { RICH_TEXT_JSON_MAX_CHARS } from '../../../../src/shared/wordCount'
import type { BridgeClient } from '../../bridgeClient'
import { ENTITY_TYPES, forwardWriteOp, WRITE_ANNOTATIONS, WRITE_NOTICE } from '../shared'
import { registerWorldRelationWriteTools } from './worldRelations'
import { registerWorldSubtypeWriteTools } from './worldSubtypes'

const MAX_ALIAS_COUNT = 50
const MAX_ALIAS_CHARS = 200
const MAX_TAG_COUNT = 20
const MAX_TAG_CHARS = 40
const MAX_GENDER_CHARS = 64
const MAX_VALUE_LENGTH = 2 * 1024 * 1024

const WORLDVIEW_FIELD_KEYS: ReadonlySet<string> = new Set(
  Object.values(WORLDVIEW_SUBTYPE_FIELDS).flat()
)
const ITEM_FIELD_KEYS: ReadonlySet<string> = new Set(Object.values(ITEM_SUBTYPE_FIELDS).flat())
const FACTION_FIELD_KEYS: ReadonlySet<string> = new Set(
  Object.values(FACTION_SUBTYPE_FIELDS).flat()
)

/** 富文本 JSON 校验：空 / 空白串视为清空，非空须为合法 JSON。 */
function isValidBodyJson(value: string): boolean {
  const trimmed = value.trim()
  if (trimmed === '') return true
  try {
    JSON.parse(trimmed)
    return true
  } catch {
    return false
  }
}

/** 子类专属字段白名单记录 schema（键须落在该类型预设子类字段并集内）。 */
function fieldRecordSchema(allowedKeys: ReadonlySet<string>) {
  return z
    .record(z.string(), z.string())
    .refine(
      (record) => Object.keys(record).every((key) => allowedKeys.has(key)),
      '字段名不在对应实体类型的子类专属字段白名单内'
    )
}

const characterBirthsSchema = z
  .array(
    z.object({
      timelineId: z.string().refine((value) => value.trim() !== '', 'timelineId 不能为空'),
      birthYear: z.number().int().describe('带符号出生年（负=纪前、0=元年、正=纪后）')
    })
  )
  .refine((items) => {
    const seen = new Set<string>()
    for (const item of items) {
      const timelineId = item.timelineId.trim()
      if (seen.has(timelineId)) return false
      seen.add(timelineId)
    }
    return true
  }, 'timelineId 在数组内不可重复')

const customFieldsSchema = z
  .array(
    z.object({
      key: z.string().refine((value) => {
        const trimmed = value.trim()
        return trimmed.length >= 1 && trimmed.length <= CUSTOM_FIELD_LIMITS.keyMaxLength
      }, `字段名去首尾空白后须为 1–${CUSTOM_FIELD_LIMITS.keyMaxLength} 字符`),
      value: z.string().max(CUSTOM_FIELD_LIMITS.valueMaxLength),
      sortOrder: z.number().int().min(0).optional()
    })
  )
  .max(CUSTOM_FIELD_LIMITS.maxEntries)
  .refine((items) => {
    const seen = new Set<string>()
    for (const item of items) {
      const key = item.key.trim()
      if (seen.has(key)) return false
      seen.add(key)
    }
    return true
  }, '自定义字段名不可重复')

/** 设定实体 create / update 共用的扩展可选字段 schema。 */
const ENTITY_EXTRA_INPUT = {
  bodyJson: z
    .string()
    .max(RICH_TEXT_JSON_MAX_CHARS)
    .refine(isValidBodyJson, 'bodyJson 须为合法 JSON 字符串')
    .optional()
    .describe(
      `富文本正文 JSON（可选，合法 JSON 且 ≤${RICH_TEXT_JSON_MAX_CHARS} 字符；提供时作为富文本真源并派生纯文本 body）`
    ),
  gender: z
    .string()
    .max(MAX_GENDER_CHARS)
    .optional()
    .describe('角色性别（可选，≤64 字符；仅 character 生效；空串=未设定）'),
  characterBirths: characterBirthsSchema
    .optional()
    .describe(
      '角色出生年数组（可选，整体替换；仅 character 生效；timelineId 去空白后非空且不可重复，birthYear 为整数：负=纪前、0=元年、正=纪后）'
    ),
  worldviewFields: fieldRecordSchema(WORLDVIEW_FIELD_KEYS)
    .optional()
    .describe(
      `世界观子类专属字段（可选，键值均为字符串；键须属于世界观预设子类字段并集：${Object.values(
        WORLDVIEW_SUBTYPE_FIELDS
      )
        .flat()
        .join(' / ')}；生效子类须匹配）`
    ),
  itemFields: fieldRecordSchema(ITEM_FIELD_KEYS)
    .optional()
    .describe(
      '物品功法子类专属字段（可选，键值均为字符串；键须属于物品预设子类字段并集，生效子类须匹配）'
    ),
  factionFields: fieldRecordSchema(FACTION_FIELD_KEYS)
    .optional()
    .describe(
      '势力子类专属字段（可选，键值均为字符串；键须属于势力预设子类字段并集，生效子类须匹配）'
    ),
  customFields: customFieldsSchema
    .optional()
    .describe(
      '用户自定义子类键值字段（可选，整体替换；仅 item / faction 自定义子类可写；最多 64 条，key 去空白 1–64 且不重复，value ≤2000 字符，sortOrder 可选非负整数）'
    )
}

/** 在 McpServer 上注册 world 域写入工具（实体 / 子类分类 / 通用关系）。 */
export function registerWorldWriteTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'create_world_entity',
    {
      title: '创建世界观设定实体',
      description: `写入：在指定书籍下创建统一设定实体（entityType 五选一：worldview / character / item / faction / power_system），返回新建实体详情（含 body / bodyJson / 别名 / 标签 / 子类字段）。name 去空白后非空；subtypeId 省略时境界体系自动补默认子类，其他类型须显式提供合法子类；body 为纯文本（派生富文本 JSON）；bodyJson 为富文本 JSON 真源（须为合法 JSON 且 ≤${RICH_TEXT_JSON_MAX_CHARS} 字符，提供时同步派生 body 并忽略同时传入的 body）。gender ≤64 字符（仅角色生效）；characterBirths 按时间线整体提交出生年数组（仅角色生效）；worldviewFields / itemFields / factionFields 键须命中对应类型预设子类字段白名单并由生效子类复核；customFields 仅 item / faction 自定义子类可写（≤64 条，键去空白 1–64 且不重复，值 ≤2000 字符）。参数非法 / 子类不合法返回 INVALID_PARAMS。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        entityType: z.enum(ENTITY_TYPES).describe('实体类型'),
        name: z.string().min(1).describe('实体名称（非空）'),
        subtypeId: z.number().int().positive().optional().describe('子类分类 id（正整数，可选）'),
        body: z
          .string()
          .max(MAX_VALUE_LENGTH)
          .optional()
          .describe('纯文本正文（可选，≤2 MB 字符）'),
        aliases: z
          .array(z.string().max(MAX_ALIAS_CHARS))
          .max(MAX_ALIAS_COUNT)
          .optional()
          .describe('别名数组（可选，最多 50 条、单条 ≤200 字符）'),
        tags: z
          .array(z.string().max(MAX_TAG_CHARS))
          .max(MAX_TAG_COUNT)
          .optional()
          .describe('标签数组（可选，最多 20 条、单条 ≤40 字符）'),
        ...ENTITY_EXTRA_INPUT
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'create_world_entity', args, extra.signal)
  )

  server.registerTool(
    'update_world_entity',
    {
      title: '更新世界观设定实体',
      description: `写入：按实体 id 更新指定设定实体的字段，返回更新后详情；至少提供一个待更新字段，未提供的字段保持不变。aliases / tags / characterBirths / customFields 整体替换；body 为纯文本（省略则保持不变）；bodyJson 提供时作为富文本真源并派生 body（须为合法 JSON 且 ≤${RICH_TEXT_JSON_MAX_CHARS} 字符）；gender ≤64 字符（仅角色生效）；subtypeId 指定新子类时须存在、未软删且归属本书 / 本类型；子类字段键须命中所属类型预设子类白名单并由生效子类复核。实体不存在或已删除返回 NOT_FOUND；字段非法或子类不合法返回 INVALID_PARAMS。${WRITE_NOTICE}`,
      inputSchema: {
        id: z.number().int().positive().describe('世界设定实体 id（正整数）'),
        name: z.string().min(1).optional().describe('新名称（非空；可选）'),
        subtypeId: z.number().int().positive().optional().describe('新子类分类 id（可选）'),
        body: z.string().max(MAX_VALUE_LENGTH).optional().describe('纯文本正文（可选）'),
        aliases: z
          .array(z.string().max(MAX_ALIAS_CHARS))
          .max(MAX_ALIAS_COUNT)
          .optional()
          .describe('别名数组（整体替换；可选）'),
        tags: z
          .array(z.string().max(MAX_TAG_CHARS))
          .max(MAX_TAG_COUNT)
          .optional()
          .describe('标签数组（整体替换；可选）'),
        ...ENTITY_EXTRA_INPUT
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'update_world_entity', args, extra.signal)
  )

  server.registerTool(
    'delete_world_entity',
    {
      title: '删除世界观设定实体',
      description: `写入：软删指定设定实体并在同一事务内物理清理其全部关系行（出边 + 入边）；当前无回收站 / 恢复，**不可恢复**。实体不存在或已删除返回 NOT_FOUND；成功返回 { ok: true }。${WRITE_NOTICE}`,
      inputSchema: {
        id: z.number().int().positive().describe('世界设定实体 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'delete_world_entity', args, extra.signal)
  )

  registerWorldSubtypeWriteTools(server, client)
  registerWorldRelationWriteTools(server, client)
}
