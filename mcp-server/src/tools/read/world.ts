import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { BridgeClient } from '../../bridgeClient'
import { ENTITY_TYPES, forwardReadOp, RELATION_SEMANTIC_CODE_VALUES } from '../shared'

/** 在 McpServer 上注册 world 域只读工具。 */
export function registerWorldReadTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'list_world_entities',
    {
      title: '列出世界观设定实体',
      description:
        '只读：列出指定书籍的统一设定实体（含别名、关系摘要与截断后的正文摘要）。可按 entityType（worldview / character / item / faction / power_system）与 subtypeId（正整数）过滤。',
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        entityType: z.enum(ENTITY_TYPES).optional().describe('实体类型过滤（可选）'),
        subtypeId: z.number().int().positive().optional().describe('子类分类 id 过滤（可选）')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'list_world_entities', args, extra.signal)
  )

  server.registerTool(
    'get_world_entity',
    {
      title: '获取世界观设定实体详情',
      description:
        '只读：按实体 id 返回完整设定详情（含完整正文、正文富文本 JSON、别名、标签、子类专属字段与关系摘要）。不存在返回 NOT_FOUND。',
      inputSchema: {
        id: z.number().int().positive().describe('世界设定实体 id（正整数）')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'get_world_entity', args, extra.signal)
  )

  server.registerTool(
    'list_world_subtypes',
    {
      title: '列出世界观子类分类',
      description:
        '只读：列出指定书籍的世界观子类分类（预设与自定义），可按 entityType（worldview / character / item / faction / power_system）过滤。',
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        entityType: z.enum(ENTITY_TYPES).optional().describe('实体类型过滤（可选）')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'list_world_subtypes', args, extra.signal)
  )

  server.registerTool(
    'list_world_entity_tags',
    {
      title: '列出设定实体标签',
      description:
        '只读：列出指定书籍的设定标签字典（含每个标签被未删实体引用的次数 usageCount，按名称升序）。书籍不存在返回 NOT_FOUND。',
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'list_world_entity_tags', args, extra.signal)
  )

  server.registerTool(
    'list_world_entity_appearances',
    {
      title: '列出设定实体登场位置',
      description:
        '只读：按阅读序扫描指定书籍全书章节正文，返回全部设定实体的首次 / 最后登场位置映射 { first, last }（键为实体 id 字符串，未登场为 null；每项含章节 / 卷位置与段内字符区间）。首次调用可能触发全书章节扫描、耗时较长（之后走内存缓存，仅正文变化增量重扫）。书籍不存在返回 NOT_FOUND。',
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'list_world_entity_appearances', args, extra.signal)
  )

  server.registerTool(
    'list_world_entity_relations',
    {
      title: '列出设定实体关系',
      description:
        '只读：按实体 id 返回通用关系（出边 / 入边），结构 { outgoing, incoming }（每项为完整关系行，含两端 id / 名称、语义码、语义展示名、补充说明、备注、排序与有效期）。direction 缺省 both；out 仅返回出边（incoming 为空数组），in 仅返回入边（outgoing 为空数组）。semanticCode 可选，须为合法关系语义码（18 码之一），否则 INVALID_PARAMS。实体不存在或已删除返回 NOT_FOUND。',
      inputSchema: {
        id: z.number().int().positive().describe('世界设定实体 id（正整数）'),
        direction: z
          .enum(['out', 'in', 'both'])
          .optional()
          .describe('方向：out=出边，in=入边，both=双向（默认 both）'),
        semanticCode: z
          .enum(RELATION_SEMANTIC_CODE_VALUES)
          .optional()
          .describe('按语义码过滤（可选，须为合法关系语义码）')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'list_world_entity_relations', args, extra.signal)
  )

  server.registerTool(
    'list_book_relations',
    {
      title: '列出书籍设定关系',
      description:
        '只读：列出指定书籍全部设定关系行（refs-only，仅 id / fromId / toId / semanticCode / sortOrder，按 sortOrder, id 排序；不 JOIN 实体名、不过滤已软删端点）。codes 可选，若提供须为合法关系语义码数组（18 码之一，否则 INVALID_PARAMS）；省略或空数组不筛选。书籍不存在返回 NOT_FOUND。',
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        codes: z
          .array(z.enum(RELATION_SEMANTIC_CODE_VALUES))
          .optional()
          .describe('语义码过滤数组（可选；项须为合法关系语义码，空数组不筛选）')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'list_book_relations', args, extra.signal)
  )

  server.registerTool(
    'list_world_relation_codes',
    {
      title: '列出关系语义码字典',
      description:
        '只读：返回全部 18 个关系语义码定义（code / fromType / toType / note）：组织 / 通用四码（superior / subordinate / peer / belongs_to）与人物关系十四码（仅角色 ↔ 角色）。无需参数。',
      inputSchema: {},
      annotations: { readOnlyHint: true }
    },
    (_args, extra) => forwardReadOp(client, 'list_world_relation_codes', {}, extra.signal)
  )
}
