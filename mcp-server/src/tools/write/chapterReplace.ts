import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { BridgeClient } from '../../bridgeClient'
import { forwardWriteOp, WRITE_ANNOTATIONS, WRITE_NOTICE } from '../shared'

/** 在 McpServer 上注册 chapters 域搜索替换写入工具。 */
export function registerChapterReplaceWriteTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'replace_chapter_text',
    {
      title: '替换章节正文单条命中',
      description: `写入：在指定章节的指定段落（paragraphIdx 从 0 起）替换 [start, end) 区间内与 query 精确匹配的文本为 replacement（query 非空字符串，replacement 字符串可空，start/end 非负整数且 end>=start）。过期命中 / 段落不存在 / 替换后超单篇上限返回 replaced:0 不报错；返回 { replaced, chapterId }。章节不存在或不属于该书返回 NOT_FOUND，章节位于回收站返回 CHAPTER_DELETED，章节已定稿（status=done）返回 CHAPTER_DONE（MCP 收紧，IPC 不限制）。成功后失效搜索缓存、递增内容版本并记录当日字数增量。会直接修改正文，不可恢复。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        chapterId: z.number().int().positive().describe('章节 id（正整数）'),
        paragraphIdx: z.number().int().min(0).describe('段落 idx（非负整数，从 0 起）'),
        start: z.number().int().min(0).describe('段内起始偏移（非负整数，UTF-16 code unit）'),
        end: z.number().int().min(0).describe('段内结束偏移（非负整数，须 >= start）'),
        query: z.string().min(1).describe('待替换的原字符串（非空）'),
        replacement: z.string().describe('替换为的字符串（可空字符串）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'replace_chapter_text', args, extra.signal)
  )

  server.registerTool(
    'replace_text_in_chapters',
    {
      title: '批量替换章节正文',
      description: `写入：批量替换正文（子串非重叠替换，scope=book 全书 / scope=chapter 指定章节且 chapterId 必填正整数；query 非空字符串，replacement 字符串可空；scope=book 时忽略 chapterId（若提供仍须为正整数））。**同步单事务，可能耗时，不可恢复**；MCP 自动跳过范围内已定稿（status=done）章节并在返回 skippedDoneChapterIds 报告（范围全部定稿 / 无活章时返回 replaced:0、chapters:0、chapterIds:[] 与 skippedDoneChapterIds，不报错）；超单篇上限的章按现有语义跳过并记日志。返回 { replaced, chapters, chapterIds, skippedDoneChapterIds }。书籍不存在返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        query: z.string().min(1).describe('待替换的原字符串（非空）'),
        replacement: z.string().describe('替换为的字符串（可空字符串）'),
        scope: z.enum(['book', 'chapter']).describe('替换范围：book=全书，chapter=指定章节'),
        chapterId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('scope=chapter 时必填的章节 id（正整数；scope=book 时忽略）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'replace_text_in_chapters', args, extra.signal)
  )
}
