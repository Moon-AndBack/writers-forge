import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { RICH_TEXT_JSON_MAX_CHARS } from '../../../../src/shared/wordCount'
import type { BridgeClient } from '../../bridgeClient'
import { forwardWriteOp, WRITE_ANNOTATIONS, WRITE_NOTICE } from '../shared'

const MAX_INSPIRATION_CONTENT_CHARS = 50_000
const MAX_INSPIRATION_TAGS = 20

const anchorOffsetFields = {
  paragraphIdx: z
    .number()
    .int()
    .min(0)
    .nullable()
    .optional()
    .describe('段落 / 顶层块序号（非负整数或 null；可选）'),
  quote: z.string().optional().describe('原文摘录快照（可选；确认摘要只展示长度）'),
  charStart: z
    .number()
    .int()
    .min(0)
    .nullable()
    .optional()
    .describe('段内起始字符偏移（非负整数或 null；可选）'),
  charEnd: z
    .number()
    .int()
    .min(0)
    .nullable()
    .optional()
    .describe('段内结束字符偏移（非负整数或 null；可选）')
}

const bodyAnchorSchema = z.object({
  kind: z.literal('chapter').describe('锚点类型：chapter=章节正文埋点'),
  chapterId: z.number().int().positive().describe('目标章节 id（正整数；须未删除且属于同一本书）'),
  ...anchorOffsetFields
})

const outlineAnchorSchema = z.object({
  kind: z.literal('outline').describe('锚点类型：outline=大纲条目埋点 / 回收点'),
  outlineItemId: z
    .number()
    .int()
    .positive()
    .describe('目标大纲条目 id（正整数；须未删除且属于同一本书）'),
  ...anchorOffsetFields
})

const noAnchorSchema = z.object({
  kind: z.literal('none').describe('清空对应槽位')
})

const bodySlotAnchorSchema = z.union([bodyAnchorSchema, noAnchorSchema]).nullable()
const outlineSlotAnchorSchema = z.union([outlineAnchorSchema, noAnchorSchema]).nullable()
const recoverAnchorSchema = z
  .union([bodyAnchorSchema, outlineAnchorSchema, noAnchorSchema])
  .nullable()

/** 在 McpServer 上注册 threads 域（伏笔 + 灵感）写入工具。 */
export function registerThreadsWriteTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'create_foreshadow',
    {
      title: '创建伏笔',
      description: `写入：在指定书籍下创建一条伏笔，返回新建伏笔行。title 非空；description 为纯文本；descriptionJson 须为合法块级富文本 JSON 串（≤${RICH_TEXT_JSON_MAX_CHARS} 字符），提供时作为描述真源并派生 description（同传纯文本 description 被忽略），纯文本路径则 description_json 留 NULL；status 仅允许 planted（未废弃，默认）或 abandoned（已废弃），不接受 recovered。anchor 仅接受 kind=chapter 的章节锚点（正文埋点槽，chapterId 为正整数），anchor2 仅接受 kind=outline 的大纲条目锚点（大纲埋点槽，outlineItemId 为正整数），均不接受 none / null；锚点目标须未删除且属于同书，否则返回 NOT_FOUND。书籍不存在返回 NOT_FOUND；参数非法返回 INVALID_PARAMS。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        title: z.string().min(1).describe('伏笔标题（非空）'),
        description: z.string().optional().describe('纯文本描述（可选）'),
        descriptionJson: z
          .string()
          .max(RICH_TEXT_JSON_MAX_CHARS)
          .optional()
          .describe(
            `块级富文本描述 JSON 串（可选，≤${RICH_TEXT_JSON_MAX_CHARS} 字符）；须为合法块级富文本 JSON；提供时优先并派生 description`
          ),
        status: z
          .enum(['planted', 'abandoned'])
          .optional()
          .describe('废弃标记：planted=未废弃（默认），abandoned=已废弃'),
        anchor: bodyAnchorSchema
          .optional()
          .describe('正文埋点锚点（可选；仅接受 kind=chapter 的章节锚点）'),
        anchor2: outlineAnchorSchema
          .optional()
          .describe('大纲埋点锚点（可选；仅接受 kind=outline 的大纲条目锚点）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'create_foreshadow', args, extra.signal)
  )

  server.registerTool(
    'create_inspiration',
    {
      title: '创建灵感',
      description: `写入：在指定书籍下创建一条灵感速记，返回新建灵感行。title / content / contentJson / tags 均可选；content 为纯文本（≤${MAX_INSPIRATION_CONTENT_CHARS} 字符，超限拒绝）；contentJson 须为合法块级富文本 JSON 串（≤${RICH_TEXT_JSON_MAX_CHARS} 字符，非法或超限返回 INVALID_PARAMS），提供时优先作为正文真源并派生 content（同传纯文本 content 被忽略），仅 content 时 content_json 置空；tags 须为字符串数组且最多 ${MAX_INSPIRATION_TAGS} 个（数据层统一去空白、截断 40、去重并最多保留 20 个）；title 超 200 字符截断（与 IPC 一致）。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        title: z.string().optional().describe('灵感标题（可选，超 200 字符截断）'),
        content: z
          .string()
          .max(MAX_INSPIRATION_CONTENT_CHARS)
          .optional()
          .describe('纯文本正文（可选，≤5 万字符）'),
        contentJson: z
          .string()
          .max(RICH_TEXT_JSON_MAX_CHARS)
          .optional()
          .describe(
            `块级富文本正文 JSON 串（可选，≤${RICH_TEXT_JSON_MAX_CHARS} 字符）；须为合法块级富文本 JSON；提供时优先并派生 content`
          ),
        tags: z
          .array(z.string())
          .max(MAX_INSPIRATION_TAGS)
          .optional()
          .describe('标签数组（可选，最多 20 个）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'create_inspiration', args, extra.signal)
  )

  server.registerTool(
    'update_foreshadow',
    {
      title: '更新伏笔',
      description: `写入：更新指定伏笔字段（至少提供一项），返回更新后的伏笔行。不提供 status（废弃 / 恢复请用 set_foreshadow_abandoned）；title 须非空；description 为纯文本（仅传 description 时清空 description_json）；descriptionJson 须为合法块级富文本 JSON 串（≤${RICH_TEXT_JSON_MAX_CHARS} 字符），提供时优先并派生 description（同传纯文本被忽略）；recoveryNote 为回收备注字符串。anchor 仅接受 chapter 锚点 / { kind: "none" } / null（正文埋点槽）；anchor2 仅接受 outline 锚点 / { kind: "none" } / null（大纲埋点槽）；recoverAnchor 接受 chapter / outline / { kind: "none" } / null（回收点，设为非 none 即回收，null 或 none 清空回收点 = 撤销回收）。锚点目标须未删除且属于同书，否则返回 NOT_FOUND。已回收的伏笔移除埋点（清空 anchor / anchor2）返回 CONFLICT（需先撤销回收）。伏笔不存在返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        id: z.number().int().positive().describe('伏笔 id（正整数）'),
        title: z.string().min(1).optional().describe('新标题（可选，非空）'),
        description: z.string().optional().describe('纯文本描述（可选）'),
        descriptionJson: z
          .string()
          .max(RICH_TEXT_JSON_MAX_CHARS)
          .optional()
          .describe(
            `块级富文本描述 JSON 串（可选，≤${RICH_TEXT_JSON_MAX_CHARS} 字符）；须为合法块级富文本 JSON；优先并派生 description`
          ),
        recoveryNote: z.string().optional().describe('回收备注（可选，空串=清空）'),
        anchor: bodySlotAnchorSchema
          .optional()
          .describe(
            '正文埋点槽（可选；仅接受 chapter 锚点 / { kind: "none" } / null 清空；省略不改）'
          ),
        anchor2: outlineSlotAnchorSchema
          .optional()
          .describe(
            '大纲埋点槽（可选；仅接受 outline 锚点 / { kind: "none" } / null 清空；省略不改）'
          ),
        recoverAnchor: recoverAnchorSchema
          .optional()
          .describe(
            '回收点锚点（可选；chapter / outline / { kind: "none" } / null 清空=撤销回收；非 none 即回收）'
          )
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'update_foreshadow', args, extra.signal)
  )

  server.registerTool(
    'attach_foreshadow_anchor',
    {
      title: '附加伏笔锚点',
      description: `写入：为指定伏笔补上缺失的埋点槽位，返回真实结果 { ok: true, row }。anchor 仅接受 kind=chapter（chapterId 正整数）或 kind=outline（outlineItemId 正整数），不接受 none / null；按 kind 决定槽位（chapter→正文槽，outline→大纲槽）。目标槽位已占用返回 CONFLICT；伏笔不存在，或锚点目标章节 / 大纲条目不存在、已删除、不属于同书返回 NOT_FOUND；其余参数非法返回 INVALID_PARAMS。确认摘要只展示锚点结构 / 摘录长度，不展示摘录原文。${WRITE_NOTICE}`,
      inputSchema: {
        id: z.number().int().positive().describe('伏笔 id（正整数）'),
        anchor: z
          .union([bodyAnchorSchema, outlineAnchorSchema])
          .describe('埋点锚点（chapter 或 outline；不接受 none / null）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'attach_foreshadow_anchor', args, extra.signal)
  )

  server.registerTool(
    'clear_foreshadow_anchor',
    {
      title: '清空伏笔锚点',
      description: `写入：清空指定伏笔的一个锚点槽位，返回 { ok: true, row }。slot=body 清空正文埋点、slot=outline 清空大纲埋点（已回收的伏笔不可移除埋点，返回 CONFLICT，需先清空回收点撤销回收）；slot=recover 清空回收点（不受回收限制，清空回收点等于撤销回收）。清除的锚点快照不可恢复。伏笔不存在返回 NOT_FOUND；slot 非枚举返回 INVALID_PARAMS。${WRITE_NOTICE}`,
      inputSchema: {
        id: z.number().int().positive().describe('伏笔 id（正整数）'),
        slot: z
          .enum(['body', 'outline', 'recover'])
          .describe('要清空的槽位：body=正文埋点，outline=大纲埋点，recover=回收点')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'clear_foreshadow_anchor', args, extra.signal)
  )

  server.registerTool(
    'set_foreshadow_abandoned',
    {
      title: '设置伏笔废弃状态',
      description: `写入：设置伏笔废弃标记，返回 { ok: true, row }。abandoned=true 置为废弃（abandoned），abandoned=false 恢复为未废弃（planted，可撤销）；已回收（有回收点）的伏笔不可废弃，返回 CONFLICT（需先清空回收点撤销回收）。伏笔不存在返回 NOT_FOUND；不提供手动 status 参数（不接受 recovered）。${WRITE_NOTICE}`,
      inputSchema: {
        id: z.number().int().positive().describe('伏笔 id（正整数）'),
        abandoned: z.boolean().describe('true=废弃（abandoned），false=恢复（planted）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'set_foreshadow_abandoned', args, extra.signal)
  )

  server.registerTool(
    'delete_foreshadow',
    {
      title: '永久删除伏笔',
      description: `写入：物理删除指定伏笔整行（描述、回收备注、正文 / 大纲埋点与回收点快照一并删除），返回 { ok: true }。**不可恢复**；伏笔不存在返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        id: z.number().int().positive().describe('伏笔 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'delete_foreshadow', args, extra.signal)
  )

  server.registerTool(
    'update_inspiration',
    {
      title: '更新灵感',
      description: `写入：更新指定灵感条目（至少提供一项），返回更新后的灵感行。title 须为字符串，超 200 字符截断（与 IPC 一致）；content 纯文本须 ≤${MAX_INSPIRATION_CONTENT_CHARS} 字符（超限返回 INVALID_PARAMS）；contentJson 须为合法块级富文本 JSON 串（≤${RICH_TEXT_JSON_MAX_CHARS} 字符，非法或超限整包拒绝返回 INVALID_PARAMS），提供时优先并派生 content（同传纯文本被忽略），仅 content 时清空 content_json；tags 须为字符串数组且最多 ${MAX_INSPIRATION_TAGS} 个（数据层去空白 / 截断 40 / 去重）。灵感不存在返回 NOT_FOUND。确认摘要只展示字段与长度 / 标签数，不写正文原文。${WRITE_NOTICE}`,
      inputSchema: {
        id: z.number().int().positive().describe('灵感 id（正整数）'),
        title: z.string().optional().describe('新标题（可选，超 200 字符截断）'),
        content: z
          .string()
          .max(MAX_INSPIRATION_CONTENT_CHARS)
          .optional()
          .describe('纯文本正文（可选，≤5 万字符）'),
        contentJson: z
          .string()
          .max(RICH_TEXT_JSON_MAX_CHARS)
          .optional()
          .describe(
            `块级富文本正文 JSON 串（可选，≤${RICH_TEXT_JSON_MAX_CHARS} 字符）；须为合法块级富文本 JSON；优先并派生 content`
          ),
        tags: z
          .array(z.string())
          .max(MAX_INSPIRATION_TAGS)
          .optional()
          .describe('标签数组（可选，最多 20 个；空数组清空标签）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'update_inspiration', args, extra.signal)
  )

  server.registerTool(
    'delete_inspiration',
    {
      title: '永久删除灵感',
      description: `写入：物理删除指定灵感条目，返回 { ok: true }。**不可恢复**；灵感不存在返回 NOT_FOUND；确认摘要不含正文原文。${WRITE_NOTICE}`,
      inputSchema: {
        id: z.number().int().positive().describe('灵感 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'delete_inspiration', args, extra.signal)
  )
}
