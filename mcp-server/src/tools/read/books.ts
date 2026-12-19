import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { BridgeClient } from '../../bridgeClient'
import { forwardReadOp } from '../shared'

/** 在 McpServer 上注册 books 域只读工具。 */
export function registerBooksReadTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'list_books',
    {
      title: '列出全部书籍',
      description:
        "只读：列出 Writer's Forge 书架上的全部书籍元信息（不含正文）。无需参数。返回数组，每项含 id、书名、简介、分类、状态、频道、篇幅、封面字符 / 颜色与时间戳。",
      inputSchema: {},
      annotations: { readOnlyHint: true }
    },
    (_args, extra) => forwardReadOp(client, 'list_books', {}, extra.signal)
  )

  server.registerTool(
    'get_book',
    {
      title: '获取书籍详情与统计',
      description:
        '只读：获取指定书籍的元信息与实时统计（章数 chapters、定稿章数 done、有效字数 words、进度 progress 0–100）。书籍不存在返回 NOT_FOUND。返回 { book, stats }（book 不含已废弃的冗余计数字段）。',
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'get_book', args, extra.signal)
  )

  server.registerTool(
    'list_categories',
    {
      title: '列出全部分类',
      description:
        "只读：列出 Writer's Forge 的全部分类（官方预设 + 自定义），按频道 / 父级 / 序号稳定排序。无需参数。返回数组，每项含 id、originId、channel、parentId、name、sortOrder、isCustom（分类名称为中文原文，不译）。",
      inputSchema: {},
      annotations: { readOnlyHint: true }
    },
    (_args, extra) => forwardReadOp(client, 'list_categories', {}, extra.signal)
  )

  server.registerTool(
    'get_shelf_stats',
    {
      title: '获取书架统计',
      description:
        '只读：获取书架级写作统计与各书实时统计。无需参数。返回 { totalWords（全书累计有效字数）, todayWords（今日写作字数）, streakDays（连续写作天数）, books（Record<bookId, { chapters, done, words, progress }>） }。',
      inputSchema: {},
      annotations: { readOnlyHint: true }
    },
    (_args, extra) => forwardReadOp(client, 'get_shelf_stats', {}, extra.signal)
  )

  server.registerTool(
    'get_book_cover',
    {
      title: '获取书籍封面',
      description:
        "只读：获取指定书籍的封面，variant 可选 meta（默认）/ thumb / original。推荐使用默认 meta：仅返回元数据 { kind:'meta', mime, bytes, updatedAt, hasThumb, thumbMime, thumbBytes }，绝不返回 base64。variant=thumb 优先返回缩略图，无缩略图时回退原图（kind='thumb' 或 'original'）；variant=original 返回原图（kind='original'）。thumb / original 会返回 dataBase64（标准 base64，体积很大：缩略图约 0.7 MB 文本，原图可达约 28 MB 文本，请注意上下文消耗）。无封面返回 null；书籍不存在返回 NOT_FOUND。",
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        variant: z
          .enum(['meta', 'thumb', 'original'])
          .optional()
          .describe(
            '返回形态：meta=仅元数据（默认，不含 base64）；thumb=缩略图优先、无则回退原图；original=原图'
          )
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'get_book_cover', args, extra.signal)
  )
}
