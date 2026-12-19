import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { BridgeClient } from '../../bridgeClient'
import { forwardReadOp } from '../shared'

/** 在 McpServer 上注册 outline 域只读工具。 */
export function registerOutlineReadTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'read_outline',
    {
      title: '读取大纲',
      description:
        '只读：bookId 必填。itemId 与 volumeId 均不传时返回大纲可见卷（正文卷 / 分组容器）、未删除条目元信息列表（不含正文）与各卷卷纲载体引用 { volumes, items, volumeContentRefs }；传 itemId 时返回该大纲条目或卷纲行的正文载荷 { id, contentJson, text, updatedAt }（须属于传入书籍且未删除，不存在返回 NOT_FOUND）；传 volumeId 时校验该卷为同书未删大纲可见卷（normal/group）后返回其卷纲行正文载荷 { id, contentJson, text, updatedAt }（该卷无卷纲行时返回 null；不存在 / 不可见 / 跨书返回 NOT_FOUND）。itemId 与 volumeId 同时传入返回 INVALID_PARAMS。',
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id（必填）'),
        itemId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe(
            '大纲条目或卷纲载体行 id（正整数）；与 volumeId 互斥，省略且不传 volumeId 时返回大纲结构'
          ),
        volumeId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('卷 id（正整数）；传此项读取该卷卷纲正文载荷；与 itemId 互斥')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'read_outline', args, extra.signal)
  )

  server.registerTool(
    'list_outline_trash',
    {
      title: '列出大纲回收站',
      description:
        '只读：列出指定书籍的大纲回收站内容，返回 { volumes, items }：volumes 含已软删的大纲可见卷（normal/group，附卷纲行 contentJson）与下有软删条目的未删收拢卷（contentJson 恒为 null）；items 为软删大纲条目（含原归属卷名 / 状态与正文 text、contentJson 列）。',
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'list_outline_trash', args, extra.signal)
  )
}
