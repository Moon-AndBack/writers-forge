import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { BridgeClient } from '../../bridgeClient'
import { forwardReadOp } from '../shared'

/** 在 McpServer 上注册 plot 域只读工具。 */
export function registerPlotReadTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'read_plot',
    {
      title: '读取剧情线与场景',
      description:
        '只读：不传 sceneId 时返回该书的剧情线列表与场景列表 { lines, scenes }（省略正文 JSON）；传 sceneId 时返回单个场景的正文载荷与该场景关联设定 { scene, entities }，场景不存在或不属于该书返回 NOT_FOUND。',
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        sceneId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('剧情场景 id（正整数）；省略则返回剧情线与场景列表')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'read_plot', args, extra.signal)
  )

  server.registerTool(
    'list_timelines',
    {
      title: '列出时间线',
      description:
        '只读：列出指定书籍的时间线列表与当前选中项，返回 { timelines, activeId }。timelines 按真实存储条目原样返回（含 id / name / origin / originName / description / descriptionJson 等实际存在字段，不截断、不丢字段）；书籍不存在返回 NOT_FOUND。若该书时间线列表缺失，会按默认时间线语义初始化并写回 settings。',
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'list_timelines', args, extra.signal)
  )
}
