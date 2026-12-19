import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import {
  BRIDGE_SEARCH_LIMIT_DEFAULT,
  BRIDGE_SEARCH_LIMIT_MAX,
  BRIDGE_SEARCH_LIMIT_MIN
} from '../../../../src/shared/mcp/bridgeProtocol'
import type { BridgeClient } from '../../bridgeClient'
import { forwardReadOp } from '../shared'

/** 在 McpServer 上注册 chapters 域只读工具。 */
export function registerChaptersReadTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'get_book_structure',
    {
      title: '获取书籍结构',
      description:
        '只读：获取指定书籍的元信息、未删除的章节页可见卷列表、未删除章列表与章节统计（章数 / 有效字数）。书籍不存在返回 NOT_FOUND。',
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'get_book_structure', args, extra.signal)
  )

  server.registerTool(
    'read_chapter',
    {
      title: '读取章节正文',
      description:
        '只读：读取指定章节的元信息与段落文本（按段落 idx 升序）。默认不返回 contentJson；includeRichJson=true 时每段附带 contentJson 富文本 JSON。章节不存在返回 NOT_FOUND，位于回收站返回 CHAPTER_DELETED。',
      inputSchema: {
        chapterId: z.number().int().positive().describe('章节 id（正整数）'),
        includeRichJson: z
          .boolean()
          .optional()
          .describe('是否附带每段 contentJson 富文本 JSON（默认 false）')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'read_chapter', args, extra.signal)
  )

  server.registerTool(
    'search_chapters',
    {
      title: '搜索章节正文',
      description:
        '只读：在指定书籍的未删除章节正文中按子串搜索关键词（不区分文本格式，按不重叠命中计）。scope=book 搜全书，scope=chapter 时必须提供 chapterId 只搜该章。offset 为非负整数（默认 0），limit 为 1–200 的整数（默认 50）。返回分页结构 { items, total, offset, limit, hasMore, truncated }。',
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        query: z.string().min(1).describe('搜索关键词（非空字符串）'),
        scope: z.enum(['book', 'chapter']).describe('搜索范围：book=全书，chapter=指定章节'),
        chapterId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('scope=chapter 时必填的章节 id（正整数）'),
        offset: z.number().int().min(0).optional().describe('分页偏移（非负整数，默认 0）'),
        limit: z
          .number()
          .int()
          .min(BRIDGE_SEARCH_LIMIT_MIN)
          .max(BRIDGE_SEARCH_LIMIT_MAX)
          .default(BRIDGE_SEARCH_LIMIT_DEFAULT)
          .describe('每页返回条数（1–200，默认 50）')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'search_chapters', args, extra.signal)
  )

  server.registerTool(
    'get_volume_delete_impact',
    {
      title: '查询卷删除影响',
      description:
        '只读：查询删除指定卷前的跨域影响（其下未删除章节数 chapters、挂该卷未删除大纲条目数 outlineItems，不含卷纲行）。volumeId 须为正整数；卷不存在 / 已软删 / 系统未分卷卷返回 null。',
      inputSchema: {
        volumeId: z.number().int().positive().describe('卷 id（正整数）')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'get_volume_delete_impact', args, extra.signal)
  )

  server.registerTool(
    'list_chapter_trash',
    {
      title: '列出章节回收站',
      description:
        '只读：列出指定书籍的章节回收站内容（软删章节 + 软删卷 / 下有软删章的未删收拢卷），返回 { volumes, chapters }。章节行含原归属卷信息，不含正文段落；章节按删除时间倒序。',
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'list_chapter_trash', args, extra.signal)
  )

  server.registerTool(
    'read_deleted_chapter',
    {
      title: '读取回收站章节',
      description:
        '只读：读取回收站中指定章节的元信息与段落文本（按段落 idx 升序，段落仅含 { idx, text }，不含 contentJson）。章节不存在或不在回收站（未软删）返回 NOT_FOUND（与 read_chapter 对回收站章返回 CHAPTER_DELETED 互补）。',
      inputSchema: {
        chapterId: z.number().int().positive().describe('章节 id（正整数）')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'read_deleted_chapter', args, extra.signal)
  )
}
