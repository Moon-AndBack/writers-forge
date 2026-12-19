import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import {
  BRIDGE_CLEAN_WORD_CATEGORIES,
  type BridgeCleanWordCategory
} from '../../../../src/shared/mcp/ops/cleanWords'
import type { BridgeClient } from '../../bridgeClient'
import { forwardWriteOp, WRITE_ANNOTATIONS, WRITE_NOTICE } from '../shared'

const MAX_IMPORT_WORDS = 50_000
const MAX_WORD_CHARS = 100
const MAX_REPLACEMENT_CHARS = 200

const CLEAN_WORD_CATEGORY_VALUES = [...BRIDGE_CLEAN_WORD_CATEGORIES] as [
  BridgeCleanWordCategory,
  ...BridgeCleanWordCategory[]
]

/** 在 McpServer 上注册 cleanWords 域写入工具。 */
export function registerCleanWordsWriteTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'import_clean_words',
    {
      title: '批量导入违禁词',
      description: `写入：批量导入用户违禁词（source 强制为 user，不接受内置来源），返回数据层计数 { inserted, updated, skipped }。words 必填、最多 ${MAX_IMPORT_WORDS} 条；每项 word 须非空且 ≤${MAX_WORD_CHARS} 字符、category 为合法类别枚举、replacement 可选且 ≤${MAX_REPLACEMENT_CHARS} 字符；任一词条非法整批拒绝（INVALID_PARAMS）。已有同词时：内置词（builtin）会更新 category / replacement 并保留原 enabled，用户自建词字段不动，均计入 updated；新词计入 inserted 且默认启用；skipped 为数据层空白词计数（本工具预检拒绝空白词）。批量导入为单事务，失败整体回滚。确认摘要与审计只记录条数 / 类别计数，不输出词条 word / replacement 原文。${WRITE_NOTICE}`,
      inputSchema: {
        words: z
          .array(
            z.object({
              word: z
                .string()
                .min(1)
                .max(MAX_WORD_CHARS)
                .describe(`违禁词原文（非空，≤${MAX_WORD_CHARS} 字符）`),
              category: z.enum(CLEAN_WORD_CATEGORY_VALUES).describe('违禁词类别（9 类枚举）'),
              replacement: z
                .string()
                .max(MAX_REPLACEMENT_CHARS)
                .optional()
                .describe('替代词（可选，≤200 字符；省略落空串）')
            })
          )
          .max(MAX_IMPORT_WORDS)
          .describe(`待导入词条数组（最多 ${MAX_IMPORT_WORDS} 条；空数组合法，返回全零计数）`)
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'import_clean_words', args, extra.signal)
  )

  server.registerTool(
    'set_clean_word_enabled',
    {
      title: '启停单条违禁词',
      description: `写入：启用 / 禁用单条违禁词（内置词与用户自建词均可禁用，内置词只能禁用不能删），返回 { ok: true, enabled }。不存在返回 NOT_FOUND；参数非法返回 INVALID_PARAMS；确认摘要与审计不展示词条原文。${WRITE_NOTICE}`,
      inputSchema: {
        id: z.number().int().positive().describe('违禁词 id（正整数）'),
        enabled: z.boolean().describe('true=启用，false=禁用')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'set_clean_word_enabled', args, extra.signal)
  )

  server.registerTool(
    'set_clean_word_category_enabled',
    {
      title: '按类别启停内置违禁词',
      description: `写入：按类别批量启用 / 禁用全部内置违禁词（仅 source=builtin，用户自建词不受影响），返回 { updated }（该类别内置词条数，0 也合法，表示该类别无内置词）。类别须为合法枚举、enabled 须为布尔值；确认摘要与审计不展示词条原文。${WRITE_NOTICE}`,
      inputSchema: {
        category: z.enum(CLEAN_WORD_CATEGORY_VALUES).describe('违禁词类别（9 类枚举）'),
        enabled: z.boolean().describe('true=启用该类内置词，false=禁用该类内置词')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'set_clean_word_category_enabled', args, extra.signal)
  )

  server.registerTool(
    'delete_clean_word',
    {
      title: '永久删除用户违禁词',
      description: `写入：永久删除单条用户违禁词（仅 source='user' 可删），返回 { ok: true }。**不可恢复**；内置违禁词只能禁用不能删除，目标为内置词返回 CONFLICT；不存在返回 NOT_FOUND；确认摘要与审计不输出词条原文。${WRITE_NOTICE}`,
      inputSchema: {
        id: z.number().int().positive().describe('违禁词 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'delete_clean_word', args, extra.signal)
  )
}
