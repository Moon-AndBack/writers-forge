import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { RICH_TEXT_JSON_MAX_CHARS } from '../../../../src/shared/wordCount'
import type { BridgeClient } from '../../bridgeClient'
import { forwardWriteOp, WRITE_ANNOTATIONS, WRITE_NOTICE } from '../shared'

const CHAPTER_PARAGRAPH_SCHEMA = z.union([
  z.string(),
  z.object({
    text: z.string().describe('段落纯文本（必填字符串）'),
    contentJson: z
      .string()
      .max(RICH_TEXT_JSON_MAX_CHARS)
      .nullable()
      .optional()
      .describe('可选块级 Tiptap JSON 串（须为合法 JSON 且 ≤200000 字符；省略 / null = 纯文本段）')
  })
])

/** 在 McpServer 上注册 chapters 域写入工具（章节核心 + 章节结构 / 回收站）。 */
export function registerChaptersWriteTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'create_chapter',
    {
      title: '创建章节',
      description: `写入：在指定书籍的卷下创建新章，返回新章节行。volumeId 必填且须为章节页可见卷（不能是分组容器或未分卷卷）；isSpecial=true 的特殊章须同时提供非空前段 specialPrefix 与非空标题 title（两段齐全），普通章标题可省略（自动编号）；特殊章 pin 缺省置顶；可选 status 缺省 draft（草稿），done 直接定稿。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        volumeId: z.number().int().positive().describe('所属卷 id（正整数）'),
        title: z.string().optional().describe('章节名（特殊章必填非空；普通章可省略）'),
        status: z
          .enum(['draft', 'done'])
          .optional()
          .describe('创建时状态：draft=草稿（默认），done=定稿'),
        isSpecial: z.boolean().optional().describe('是否为特殊章（前段 + 名段，不占编号）'),
        specialPrefix: z
          .string()
          .nullable()
          .optional()
          .describe('特殊章前段（仅特殊章；特殊章必填非空）'),
        pin: z.enum(['top', 'bottom']).optional().describe('特殊章置顶 / 置底（普通章忽略）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'create_chapter', args, extra.signal)
  )

  server.registerTool(
    'rename_chapter',
    {
      title: '重命名章节',
      description: `写入：修改指定章节的标题（普通章可传空串清除自定义名；特殊章须保留非空前段与非空标题），返回更新后的章节行。章节不存在返回 NOT_FOUND，位于回收站返回 CHAPTER_DELETED。${WRITE_NOTICE}`,
      inputSchema: {
        chapterId: z.number().int().positive().describe('章节 id（正整数）'),
        title: z.string().describe('新标题（普通章可为空串；特殊章须非空）'),
        specialPrefix: z.string().nullable().optional().describe('特殊章新前段（省略则保持原前段）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'rename_chapter', args, extra.signal)
  )

  server.registerTool(
    'set_chapter_status',
    {
      title: '设置章节状态',
      description: `写入：把指定章节的状态设为草稿（draft）或定稿（done），返回更新后的章节行。章节不存在返回 NOT_FOUND，位于回收站返回 CHAPTER_DELETED。${WRITE_NOTICE}`,
      inputSchema: {
        chapterId: z.number().int().positive().describe('章节 id（正整数）'),
        status: z.enum(['draft', 'done']).describe('目标状态：draft=草稿，done=定稿')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'set_chapter_status', args, extra.signal)
  )

  server.registerTool(
    'write_chapter_content',
    {
      title: '写入章节正文',
      description: `写入：写入指定章节正文，paragraphs 每项可为纯文本字符串（contentJson 置 null），或对象 { text, contentJson? }（contentJson 可选 string | null，须为合法 JSON 且 ≤200000 字符，非法整包拒绝）。mode=replace 整章替换；mode=append 保留现有段落（含原有 contentJson 富文本格式 JSON）并在末尾追加新条目后重新编号。返回 { ok, count, wordCount, delta }。章节不存在返回 NOT_FOUND，位于回收站返回 CHAPTER_DELETED，已定稿（status=done）返回 CHAPTER_DONE；超单篇有效字数上限返回 INVALID_PARAMS。${WRITE_NOTICE}`,
      inputSchema: {
        chapterId: z.number().int().positive().describe('章节 id（正整数）'),
        mode: z.enum(['replace', 'append']).describe('写入模式：replace=整章替换，append=追加'),
        paragraphs: z
          .array(CHAPTER_PARAGRAPH_SCHEMA)
          .describe('段落数组：每项为纯文本字符串，或 { text, contentJson? } 对象（按顺序写入）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'write_chapter_content', args, extra.signal)
  )

  server.registerTool(
    'set_chapter_pin',
    {
      title: '设置特殊章置顶 / 置底',
      description: `写入：设置指定特殊章置顶（top）或置底（bottom），并重排组内序号，返回更新后的章节行。仅特殊章可设（普通章返回 CONFLICT）；章节不存在或已软删返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        chapterId: z.number().int().positive().describe('章节 id（正整数）'),
        pin: z.enum(['top', 'bottom']).describe('置顶（top）或置底（bottom）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'set_chapter_pin', args, extra.signal)
  )

  server.registerTool(
    'delete_chapter',
    {
      title: '软删除章节',
      description: `写入：软删除指定章节（进入回收站，可还原）并重排同组剩余章节 sortOrder，返回 { ok: true }。章节不存在返回 NOT_FOUND，已在回收站返回 CONFLICT。${WRITE_NOTICE}`,
      inputSchema: {
        chapterId: z.number().int().positive().describe('章节 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'delete_chapter', args, extra.signal)
  )

  server.registerTool(
    'reorder_chapter',
    {
      title: '重排章节',
      description: `写入：把章节移动到同卷同 pin 段内目标位置（index 从 0 起，越界自动收敛），并重排全组 sortOrder，返回 { ok: true }。章节不存在或已软删返回 NOT_FOUND；参数非法返回 INVALID_PARAMS。${WRITE_NOTICE}`,
      inputSchema: {
        chapterId: z.number().int().positive().describe('章节 id（正整数）'),
        index: z.number().int().min(0).describe('目标位置（非负整数，同 pin 段内，0 起）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'reorder_chapter', args, extra.signal)
  )

  server.registerTool(
    'move_chapter',
    {
      title: '移动章节到其他卷',
      description: `写入：把章节移动到目标卷末尾并重排源 / 目标两组，返回 { ok: true }。章节或目标卷不存在 / 已软删 / 不同书返回 NOT_FOUND；目标为分组容器卷（group）或特殊章移入非「未分卷」的自定义卷返回 CONFLICT。${WRITE_NOTICE}`,
      inputSchema: {
        chapterId: z.number().int().positive().describe('章节 id（正整数）'),
        volumeId: z
          .number()
          .int()
          .positive()
          .describe('目标卷 id（正整数，须同书、未删、非分组容器）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'move_chapter', args, extra.signal)
  )

  server.registerTool(
    'restore_chapter',
    {
      title: '还原回收站章节',
      description: `写入：从回收站还原指定章节（原卷可用则回到原卷末尾，否则回到系统「未分卷」卷末尾）并重排，返回 { ok: true }。章节不存在返回 NOT_FOUND；章节不在回收站返回 CONFLICT。${WRITE_NOTICE}`,
      inputSchema: {
        chapterId: z.number().int().positive().describe('章节 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'restore_chapter', args, extra.signal)
  )

  server.registerTool(
    'purge_chapter',
    {
      title: '彻底删除回收站章节',
      description: `写入：物理彻底删除回收站中的指定章节（段落随外键级联删除，并重排同组），**不可恢复**；返回 { ok: true }。章节不存在返回 NOT_FOUND；章节不在回收站返回 CONFLICT。${WRITE_NOTICE}`,
      inputSchema: {
        chapterId: z.number().int().positive().describe('回收站中的章节 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'purge_chapter', args, extra.signal)
  )
}
