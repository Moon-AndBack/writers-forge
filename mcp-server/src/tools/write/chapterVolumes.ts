import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { BridgeClient } from '../../bridgeClient'
import { forwardWriteOp, WRITE_ANNOTATIONS, WRITE_NOTICE } from '../shared'

/** 在 McpServer 上注册 chapters 域卷结构 / 卷回收站写入工具。 */
export function registerChapterVolumesWriteTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'create_volume',
    {
      title: '创建卷',
      description: `写入：在指定书籍创建卷（同事务创建 scope='volume' 卷纲行），返回新建卷行。kind 缺省 normal（正文卷，自动「卷X」编号，title 可空作名段）；kind=custom（自定义卷，不编号，title 必填非空整名）；kind=group（分组容器，仅大纲页可见，供大纲分组挂条目，其下不可挂章节，title 可空）。书籍不存在返回 NOT_FOUND；参数 / custom 标题非法返回 INVALID_PARAMS。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        kind: z
          .enum(['normal', 'custom', 'group'])
          .optional()
          .describe('卷类型：normal=正文卷（默认），custom=自定义卷，group=大纲分组容器'),
        title: z.string().optional().describe('卷标题（custom 必填非空；normal / group 可省略）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'create_volume', args, extra.signal)
  )

  server.registerTool(
    'rename_volume',
    {
      title: '重命名卷',
      description: `写入：重命名指定卷的标题（仅写名段，数据层 trim，空白归空串），返回更新后的卷行。系统「未分卷」卷不可改名返回 CONFLICT；卷不存在返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        volumeId: z.number().int().positive().describe('卷 id（正整数）'),
        title: z.string().describe('新标题（字符串；数据层 trim）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'rename_volume', args, extra.signal)
  )

  server.registerTool(
    'delete_volume',
    {
      title: '软删除卷',
      description: `写入：软删除指定卷（进入回收站，可还原；同事务级联软删其下章节、大纲条目与卷纲行，成功后失效章节搜索缓存），返回 { ok: true }。系统「未分卷」卷不可删除返回 CONFLICT；卷不存在或已软删返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        volumeId: z.number().int().positive().describe('卷 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'delete_volume', args, extra.signal)
  )

  server.registerTool(
    'reorder_volume',
    {
      title: '重排卷',
      description: `写入：在卷所属 kind 段内移动到目标位置（index 从 0 起，越界自动收敛）并重排同 kind 段，返回 { ok: true }。系统「未分卷」卷不可重排返回 CONFLICT；卷不存在或已软删返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        volumeId: z.number().int().positive().describe('卷 id（正整数）'),
        index: z.number().int().min(0).describe('目标位置（非负整数，同 kind 段内，0 起）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'reorder_volume', args, extra.signal)
  )

  server.registerTool(
    'restore_chapter_volume',
    {
      title: '还原回收站卷',
      description: `写入：从回收站还原指定卷（追加到同 kind 末尾，并还原其下软删章节与大纲条目 / 卷纲行，失效章节搜索缓存），返回 { ok: true }。卷不存在返回 NOT_FOUND；卷未软删或为系统「未分卷」卷返回 CONFLICT。${WRITE_NOTICE}`,
      inputSchema: {
        volumeId: z.number().int().positive().describe('回收站中的卷 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'restore_chapter_volume', args, extra.signal)
  )

  server.registerTool(
    'purge_chapter_volume',
    {
      title: '彻底删除回收站卷',
      description: `写入：物理彻底删除回收站中的指定卷及其下章节、段落（外键级联）与大纲条目 / 卷纲行，**不可恢复**；返回 { ok: true }。卷不存在返回 NOT_FOUND；卷未软删或为系统「未分卷」卷返回 CONFLICT。${WRITE_NOTICE}`,
      inputSchema: {
        volumeId: z.number().int().positive().describe('回收站中的卷 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'purge_chapter_volume', args, extra.signal)
  )

  server.registerTool(
    'purge_all_deleted_chapters',
    {
      title: '清空章节回收站',
      description: `写入：清空指定书籍的章节回收站（物理彻底删除全部软删的 normal/custom 卷及其下章节 / 大纲行，再删除剩余软删章节及段落），**不可恢复**；返回清除计数 { volumes, chapters }（chapters 含随卷删除的章）。书籍不存在返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'purge_all_deleted_chapters', args, extra.signal)
  )
}
