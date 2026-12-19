import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { BridgeClient } from '../../bridgeClient'
import { forwardReadOp } from '../shared'

/** 在 McpServer 上注册 threads 域（伏笔 + 灵感）只读工具。 */
export function registerThreadsReadTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'list_foreshadows',
    {
      title: '列出伏笔',
      description:
        '只读：列出指定书籍的全部伏笔（按最近编辑倒序），含状态、正文 / 大纲埋点快照、回收点快照与回收备注。',
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'list_foreshadows', args, extra.signal)
  )

  server.registerTool(
    'list_inspirations',
    {
      title: '列出灵感',
      description:
        '只读：列出指定书籍的灵感条目（按最近编辑倒序），可按标签精确筛选；tag 为可选字符串，去除首尾空白后最长 40 字符。',
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        tag: z.string().optional().describe('标签筛选（可选；去掉首尾空白后最长 40 字符）')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'list_inspirations', args, extra.signal)
  )

  server.registerTool(
    'get_foreshadow',
    {
      title: '获取伏笔详情',
      description:
        '只读：按 id 读取单条伏笔完整行（含标题、描述、富文本描述 JSON、回收备注、正文 / 大纲埋点快照与回收点快照等真实字段），并附带只读派生字段 displayStatus（drafting / planted / recovered / abandoned，按回收点 → 废弃 → 埋点 → 建设中顺序派生，不修改原始行字段）。伏笔不存在返回 NOT_FOUND。',
      inputSchema: {
        id: z.number().int().positive().describe('伏笔 id（正整数）')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'get_foreshadow', args, extra.signal)
  )

  server.registerTool(
    'list_foreshadows_by_anchor',
    {
      title: '按锚点反查伏笔',
      description:
        '只读：按锚点目标反查伏笔。chapterId / outlineItemId 至少提供一个（正整数），同时提供时遵循「chapter 优先」语义（只按 chapterId 查询，忽略 outlineItemId）。role 默认 anchor：按埋点反查——chapterId 匹配正文埋点，返回 { row, slot }[]（slot=body）；outlineItemId 匹配大纲埋点，返回 { row, slot }[]（slot=outline）。role=recover：按回收点反查——chapterId 匹配回收章节、outlineItemId 匹配回收大纲条目，返回 ForeshadowRow[]。返回的 row 均附带只读派生字段 displayStatus。目标不存在时返回空数组（不校验章节 / 大纲条目是否存在）。',
      inputSchema: {
        chapterId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('章节 id（正整数；与 outlineItemId 至少提供一个，同时提供时优先）'),
        outlineItemId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('大纲条目 id（正整数；与 chapterId 至少提供一个）'),
        role: z
          .enum(['anchor', 'recover'])
          .optional()
          .describe('锚点角色：anchor=按正文 / 大纲埋点反查（默认），recover=按回收点反查')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'list_foreshadows_by_anchor', args, extra.signal)
  )

  server.registerTool(
    'list_inspiration_tags',
    {
      title: '列出灵感标签',
      description:
        '只读：列出指定书籍全部灵感条目用到的去重标签（按名称不区分大小写升序，空标签已剔除），返回 string[]。书籍不存在返回 NOT_FOUND。',
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'list_inspiration_tags', args, extra.signal)
  )
}
