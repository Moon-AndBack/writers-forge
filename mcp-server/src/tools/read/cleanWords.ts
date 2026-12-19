import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import {
  BRIDGE_CLEAN_WORD_CATEGORIES,
  type BridgeCleanWordCategory
} from '../../../../src/shared/mcp/ops/cleanWords'
import type { BridgeClient } from '../../bridgeClient'
import { forwardReadOp } from '../shared'

const CLEAN_WORD_CATEGORY_VALUES = [...BRIDGE_CLEAN_WORD_CATEGORIES] as [
  BridgeCleanWordCategory,
  ...BridgeCleanWordCategory[]
]

/** 在 McpServer 上注册 cleanWords 域只读工具。 */
export function registerCleanWordsReadTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'list_clean_words',
    {
      title: '列出违禁词',
      description:
        '只读（敏感数据：返回含 word / replacement 原文，仅用于词库管理，请谨慎输出）：列出违禁词库词条，按 sort_order、id 升序返回 CleanWordRow[]（含 id、word、category、source、replacement、enabled、sortOrder、updatedAt）。可按 source（builtin / user）与 category（9 类枚举：sexual / minorSexual / gambling / drug / fraud / violence / weapon / minor / other）过滤；enabledOnly=true 时仅返回启用中的完整词条行（语义同 cleanWords:active，但保留 id / source / enabled 等完整字段，可与 source / category 组合过滤）。枚举非法或 enabledOnly 非布尔返回 INVALID_PARAMS。',
      inputSchema: {
        source: z
          .enum(['builtin', 'user'])
          .optional()
          .describe('来源过滤：builtin=内置词，user=用户自建词（可选）'),
        category: z.enum(CLEAN_WORD_CATEGORY_VALUES).optional().describe('类别过滤（可选）'),
        enabledOnly: z
          .boolean()
          .optional()
          .describe('是否只返回启用中的词条（可选，默认 false；可与 source / category 组合）')
      },
      annotations: { readOnlyHint: true }
    },
    (args, extra) => forwardReadOp(client, 'list_clean_words', args, extra.signal)
  )

  server.registerTool(
    'get_clean_words_summary',
    {
      title: '获取违禁词库汇总',
      description:
        '只读：获取违禁词库汇总统计（只含计数，不含任何词条原文）。返回 { total, builtin, user, enabled, disabled, byCategory }；byCategory 按固定类别顺序列出全部 9 类的 { category, total, enabled, builtin, user }（无词条的类别计 0）。无需参数。',
      inputSchema: {},
      annotations: { readOnlyHint: true }
    },
    (_args, extra) => forwardReadOp(client, 'get_clean_words_summary', {}, extra.signal)
  )
}
