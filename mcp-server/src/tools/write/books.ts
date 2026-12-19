import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { BridgeClient } from '../../bridgeClient'
import { forwardWriteOp, WRITE_ANNOTATIONS, WRITE_NOTICE } from '../shared'

const BOOK_STATUS_VALUES = ['writing', 'done', 'draft', 'paused', 'dropped', 'revising'] as const
const BOOK_CHANNEL_VALUES = ['male', 'female', 'publish'] as const
const BOOK_LENGTH_VALUES = ['long', 'medium', 'short'] as const

const BOOK_OPTIONAL_FIELDS = {
  intro: z.string().max(5000).optional().describe('简介（可选，≤5000 字符）'),
  categories: z
    .array(z.number().int().positive())
    .optional()
    .describe('分类 id 数组（正整数；父子互斥由主进程清洗）'),
  status: z.enum(BOOK_STATUS_VALUES).optional().describe('书籍状态枚举'),
  channel: z.enum(BOOK_CHANNEL_VALUES).nullable().optional().describe('频道枚举或 null（清空）'),
  lengthType: z.enum(BOOK_LENGTH_VALUES).nullable().optional().describe('篇幅枚举或 null（清空）'),
  coverChar: z
    .string()
    .max(16)
    .optional()
    .describe('封面字符（可选，≤16 字符；空或省略默认取书名首字）'),
  coverColor: z
    .string()
    .optional()
    .describe(
      '封面色板 key（可选）：purple / blue / green / orange / violet / teal / rose / slate；缺省默认 purple'
    )
}

/** 在 McpServer 上注册 books 域写入工具。 */
export function registerBooksWriteTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'create_book',
    {
      title: '新建书籍',
      description: `写入：在书架新建一本书，同时在同一事务内创建 21 条预设子类与默认时间线设置，返回裁剪后的书籍行（不含 id 入参 / 废弃字数等冗余字段）。title 必填去空白后非空且 ≤200 字符；intro ≤5000 字符；coverChar ≤16 字符；coverColor 须为 8 个预设色板 key 之一（缺省默认 purple）；status 缺省 writing。${WRITE_NOTICE}`,
      inputSchema: {
        title: z.string().min(1).max(200).describe('书名（必填，去空白后非空，≤200 字符）'),
        ...BOOK_OPTIONAL_FIELDS
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'create_book', args, extra.signal)
  )

  server.registerTool(
    'update_book',
    {
      title: '更新书籍',
      description: `写入：更新指定书籍的元信息（至少提供一项待更新字段；不暴露 id / words / chapters / progress）。title 若提供须去空白后非空且 ≤200 字符；intro ≤5000 字符；coverChar ≤16 字符；coverColor 须为 8 个预设色板 key 之一；channel / lengthType 可传 null 清空；status 须为状态枚举。书籍不存在返回 NOT_FOUND。返回更新后的书籍行。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        title: z.string().min(1).max(200).optional().describe('新书名（≤200 字符，不可为空）'),
        ...BOOK_OPTIONAL_FIELDS
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'update_book', args, extra.signal)
  )

  server.registerTool(
    'delete_book',
    {
      title: '删除书籍',
      description: `写入：物理删除指定书籍（外键级联删除其卷、章、段落、大纲、剧情、设定、伏笔、灵感、图片与封面，并清理该书时间线和播种 settings，成功后失效章节搜索缓存）。**不可恢复，建议先备份**；若删除的是教学书（id=guide），可用 restore_guide_book 恢复。书籍不存在返回 NOT_FOUND。返回 { deleted: true }。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'delete_book', args, extra.signal)
  )

  server.registerTool(
    'restore_guide_book',
    {
      title: '恢复教学书',
      description: `写入：幂等恢复教学书「Writer's Forge · 使用指南」。若教学书已存在则不会覆盖用户修改，返回 { restored: false }；缺失时在同一事务内重建教学书内容，返回 { restored: true }。无需参数。${WRITE_NOTICE}`,
      inputSchema: {},
      annotations: WRITE_ANNOTATIONS
    },
    (_args, extra) => forwardWriteOp(client, 'restore_guide_book', {}, extra.signal)
  )

  server.registerTool(
    'set_book_cover',
    {
      title: '设置书籍封面',
      description: `写入：写入 / 覆盖指定书籍的封面原图，可选同时写入缩略图（同事务）。mime 仅支持 image/png、image/jpeg、image/webp、image/gif，解码后 ≤ 20 MiB；缩略图 mime 仅支持 image/webp、image/png，解码后 ≤ 512 KiB。dataBase64 须为纯标准 base64（不接受 data URL、文件路径、URL，不裁剪空白）。**不传 thumb 时会删除旧缩略图**。返回 { ok: true, mime, bytes, thumbBytes? }。书籍不存在返回 NOT_FOUND，参数 / 大小非法返回 INVALID_PARAMS，帧超限返回 FRAME_TOO_LARGE。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        mime: z
          .string()
          .min(1)
          .describe('封面 MIME：image/png、image/jpeg、image/webp 或 image/gif'),
        dataBase64: z
          .string()
          .min(1)
          .describe('封面原图纯标准 base64 文本（不接受空白 / data URL / 路径；解码后 ≤ 20 MiB）'),
        thumb: z
          .object({
            mime: z.string().min(1).describe('缩略图 MIME：image/webp 或 image/png'),
            dataBase64: z.string().min(1).describe('缩略图纯标准 base64 文本（解码后 ≤ 512 KiB）')
          })
          .optional()
          .describe('可选缩略图；不传则清除旧缩略图')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'set_book_cover', args, extra.signal)
  )

  server.registerTool(
    'set_book_cover_thumb',
    {
      title: '回填封面缩略图',
      description: `写入：为已有封面的书籍写入缩略图（mime 仅支持 image/webp、image/png，解码后 ≤ 512 KiB；dataBase64 为纯标准 base64）。主进程不生成缩略图，调用方需自行提供缩略图数据；采用 INSERT OR IGNORE 幂等写入，已有缩略图不会被覆盖（未写入返回 written=false）。书籍不存在返回 NOT_FOUND。返回 { written: boolean }。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        mime: z.string().min(1).describe('缩略图 MIME：image/webp 或 image/png'),
        dataBase64: z
          .string()
          .min(1)
          .describe('缩略图纯标准 base64 文本（不接受空白 / data URL / 路径；解码后 ≤ 512 KiB）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'set_book_cover_thumb', args, extra.signal)
  )

  server.registerTool(
    'delete_book_cover',
    {
      title: '删除书籍封面',
      description: `写入：永久删除指定书籍的封面原图与缩略图（**不可恢复**）。书籍不存在返回 NOT_FOUND；返回 { deleted: boolean }（书籍存在但本无封面时为 false）。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'delete_book_cover', args, extra.signal)
  )
}
