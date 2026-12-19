import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { RICH_TEXT_JSON_MAX_CHARS } from '../../../../src/shared/wordCount'
import type { BridgeClient } from '../../bridgeClient'
import { forwardWriteOp, WRITE_ANNOTATIONS, WRITE_NOTICE } from '../shared'

/** 在 McpServer 上注册 outline 域写入工具（大纲条目 / 正文 / 回收站）。 */
export function registerOutlineWriteTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'create_outline_item',
    {
      title: '创建大纲条目',
      description: `写入：在指定书籍创建大纲条目，返回新建条目行（含 id / title / kind / scope / volumeId / sortOrder 等）。volumeId=null 创建独立条目（置顶，kind=standalone）；volumeId 为正整数时挂到同书未删且大纲可见卷（normal 正文卷或 group 分组容器，条目 kind=entry）；分组容器可先用 create_volume(kind='group') 创建。title 可省略（默认空串）。书籍或目标卷不存在 / 已删 / 跨书返回 NOT_FOUND；目标卷非大纲可见 kind 或参数非法返回 INVALID_PARAMS。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        volumeId: z
          .number()
          .int()
          .positive()
          .nullable()
          .describe('所属卷 / 分组 id（正整数，须同书未删且为 normal / group）；独立条目传 null'),
        title: z.string().optional().describe('条目标题（可选，省略为空串）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'create_outline_item', args, extra.signal)
  )

  server.registerTool(
    'rename_outline_item',
    {
      title: '重命名大纲条目',
      description: `写入：重命名指定大纲条目的标题（仅写 title，不改正文），返回更新后的条目行。itemId 不存在或条目已软删返回 NOT_FOUND；参数非法返回 INVALID_PARAMS。${WRITE_NOTICE}`,
      inputSchema: {
        itemId: z.number().int().positive().describe('大纲条目 id（正整数）'),
        title: z.string().describe('新标题（字符串，可为空串）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'rename_outline_item', args, extra.signal)
  )

  server.registerTool(
    'delete_outline_item',
    {
      title: '软删除大纲条目',
      description: `写入：软删除指定大纲条目（仅普通条目 scope='entry'；进入回收站，可经 restore_outline_item 还原；同组剩余条目自动重排），返回 { ok: true }。条目不存在返回 NOT_FOUND；条目已在回收站或为卷纲行（scope='volume'）返回 CONFLICT。卷纲行随所属卷删除 / 还原。${WRITE_NOTICE}`,
      inputSchema: {
        itemId: z.number().int().positive().describe('大纲条目 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'delete_outline_item', args, extra.signal)
  )

  server.registerTool(
    'reorder_outline_item',
    {
      title: '重排大纲条目',
      description: `写入：把大纲条目移动到同组（同卷 / 分组或置顶独立区）内目标位置（index 从 0 起，越界自动收敛）并重排该组 sortOrder，返回 { ok: true }。条目不存在或已软删返回 NOT_FOUND；条目为卷纲行返回 CONFLICT；参数非法返回 INVALID_PARAMS。跨组移动请用 move_outline_item。${WRITE_NOTICE}`,
      inputSchema: {
        itemId: z.number().int().positive().describe('大纲条目 id（正整数）'),
        index: z.number().int().min(0).describe('目标位置（非负整数，同组内，0 起）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'reorder_outline_item', args, extra.signal)
  )

  server.registerTool(
    'move_outline_item',
    {
      title: '移动大纲条目到其他卷',
      description: `写入：把大纲条目移动到目标卷末尾（目标须为同书未删大纲可见卷：normal 正文卷或 group 分组容器；独立条目 standalone 移入后变为卷下条目 entry），重排源 / 目标两组并返回 { ok: true }。条目不存在或已软删返回 NOT_FOUND；目标卷不存在 / 已删 / 不同书返回 NOT_FOUND；目标卷非大纲可见 kind 返回 CONFLICT。${WRITE_NOTICE}`,
      inputSchema: {
        itemId: z.number().int().positive().describe('大纲条目 id（正整数）'),
        volumeId: z
          .number()
          .int()
          .positive()
          .describe('目标卷 / 分组 id（正整数，须同书未删且为 normal / group）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'move_outline_item', args, extra.signal)
  )

  server.registerTool(
    'save_outline_content',
    {
      title: '保存大纲正文',
      description: `写入：保存大纲条目或卷纲行的正文，返回 { ok: true }。contentJson 与 text 须二选一（至少提供其一，同时提供或都不提供返回 INVALID_PARAMS）：contentJson 为块级富文本文档 JSON 串（字符数 ≤ ${RICH_TEXT_JSON_MAX_CHARS}，有效字数 ≤ 200000）；传 null 或空白串清空正文；text 为纯文本便利路径（主进程按行转为合法文档 JSON 后走同一校验 / 派生）。itemId 不存在或已软删返回 NOT_FOUND；格式非法 / 超限返回 INVALID_PARAMS。卷纲行可用 read_outline 的 volumeContentRefs[].id 作为 itemId。${WRITE_NOTICE}`,
      inputSchema: {
        itemId: z.number().int().positive().describe('大纲条目或卷纲载体行 id（正整数）'),
        contentJson: z
          .string()
          .max(RICH_TEXT_JSON_MAX_CHARS)
          .nullable()
          .optional()
          .describe('富文本块级文档 JSON 串（≤200000 字符）；null 或空串清空正文；与 text 互斥'),
        text: z
          .string()
          .optional()
          .describe('纯文本正文（按行转为富文本文档 JSON）；与 contentJson 互斥')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'save_outline_content', args, extra.signal)
  )

  server.registerTool(
    'restore_outline_item',
    {
      title: '还原回收站大纲条目',
      description: `写入：从回收站还原指定大纲条目（仅软删普通条目；追加到原组末尾并重排），返回 { ok: true }。挂卷条目要求父卷存在、未删且为大纲可见卷（normal/group），否则返回 CONFLICT。条目不存在返回 NOT_FOUND；条目不在回收站或为卷纲行返回 CONFLICT。${WRITE_NOTICE}`,
      inputSchema: {
        itemId: z.number().int().positive().describe('回收站中的大纲条目 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'restore_outline_item', args, extra.signal)
  )

  server.registerTool(
    'restore_outline_volume',
    {
      title: '还原回收站大纲卷',
      description: `写入：从回收站还原指定大纲可见卷（normal/group；同事务还原其下软删章节与大纲条目 / 卷纲行并追加到同 kind 末尾，成功后失效章节搜索缓存），返回 { ok: true }。卷不存在返回 NOT_FOUND；卷不在回收站或非大纲可见 kind 返回 CONFLICT。章节自定义卷（custom）请用 restore_chapter_volume。${WRITE_NOTICE}`,
      inputSchema: {
        volumeId: z.number().int().positive().describe('回收站中的大纲可见卷 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'restore_outline_volume', args, extra.signal)
  )

  server.registerTool(
    'purge_outline_item',
    {
      title: '彻底删除回收站大纲条目',
      description: `写入：物理彻底删除回收站中的指定大纲条目（仅软删普通条目；正文随行删除，同组剩余条目自动重排），**不可恢复**；返回 { ok: true }。条目不存在返回 NOT_FOUND；条目不在回收站或为卷纲行返回 CONFLICT。${WRITE_NOTICE}`,
      inputSchema: {
        itemId: z.number().int().positive().describe('回收站中的大纲条目 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'purge_outline_item', args, extra.signal)
  )

  server.registerTool(
    'purge_outline_volume',
    {
      title: '彻底删除回收站大纲卷',
      description: `写入：物理彻底删除回收站中的指定大纲可见卷（normal/group）及其下章节、段落与大纲条目 / 卷纲行（成功后失效章节搜索缓存），**不可恢复**；返回 { ok: true }。卷不存在返回 NOT_FOUND；卷不在回收站或非大纲可见 kind 返回 CONFLICT。${WRITE_NOTICE}`,
      inputSchema: {
        volumeId: z.number().int().positive().describe('回收站中的大纲可见卷 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'purge_outline_volume', args, extra.signal)
  )

  server.registerTool(
    'purge_all_deleted_outline',
    {
      title: '清空大纲回收站',
      description: `写入：清空指定书籍的大纲回收站（物理彻底删除全部软删的 normal/group 卷及其下章节 / 段落 / 大纲条目与卷纲行，再删除残留软删条目），**不可恢复**；返回清除计数 { volumes, items }。书籍不存在返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'purge_all_deleted_outline', args, extra.signal)
  )
}
