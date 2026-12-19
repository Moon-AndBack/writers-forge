import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { BridgeClient } from '../../bridgeClient'
import {
  forwardWriteOp,
  RELATION_SEMANTIC_CODE_VALUES,
  WRITE_ANNOTATIONS,
  WRITE_NOTICE
} from '../shared'

const MAX_REF_ROLE_CHARS = 200
const MAX_REF_NOTE_CHARS = 2_000
const MAX_REF_VALIDITY_CHARS = 100

const RELATION_CODE_DESC =
  '关系语义码（18 选一）：通用 / 组织四码 superior / subordinate / peer / belongs_to 不限端点类型；人物关系十四码（parent_of / child_of / mentor_of / apprentice_of / leader_of / reports_to / sibling_of / spouse_of / friend_of / ally_of / fellow_disciple_of / enemy_of / rival_of / lover_of）仅角色 ↔ 角色'

/** 在 McpServer 上注册 world 域通用关系写入工具。 */
export function registerWorldRelationWriteTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'add_world_relation',
    {
      title: '新增设定关系',
      description: `写入：在指定书籍下为两个设定实体新增一条有向关系，返回新建完整关系行（含 id / bookId / fromId / fromName / toId / toName / semanticCode / semanticNote / role / sortOrder / validFrom / validTo / note）。${RELATION_CODE_DESC}。bookId 须存在；fromId / toId 须为同书未删实体且不能相同（实体不存在或已删返回 NOT_FOUND；两端不同书或自指返回 INVALID_PARAMS）；semanticCode 须为合法语义码；role 补充说明 ≤${MAX_REF_ROLE_CHARS} 字符、note 备注 ≤${MAX_REF_NOTE_CHARS} 字符、validFrom / validTo 有效期 ≤${MAX_REF_VALIDITY_CHARS} 字符或 null、sortOrder 非负整数（默认 0）。语义码与端点类型不匹配或同一对人物已有关系返回 CONFLICT。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        fromId: z.number().int().positive().describe('起点实体 id（正整数，须为同书未删实体）'),
        toId: z
          .number()
          .int()
          .positive()
          .describe('终点实体 id（正整数，须为同书未删实体且不能等于起点）'),
        semanticCode: z.enum(RELATION_SEMANTIC_CODE_VALUES).describe(RELATION_CODE_DESC),
        role: z
          .string()
          .max(MAX_REF_ROLE_CHARS)
          .optional()
          .describe(`关系补充说明（可选，≤${MAX_REF_ROLE_CHARS} 字符）`),
        note: z
          .string()
          .max(MAX_REF_NOTE_CHARS)
          .optional()
          .describe(`关系备注（可选，≤${MAX_REF_NOTE_CHARS} 字符）`),
        sortOrder: z.number().int().min(0).optional().describe('排序（非负整数，可选，默认 0）'),
        validFrom: z
          .string()
          .max(MAX_REF_VALIDITY_CHARS)
          .nullable()
          .optional()
          .describe(`有效期起点（可选，≤${MAX_REF_VALIDITY_CHARS} 字符或 null）`),
        validTo: z
          .string()
          .max(MAX_REF_VALIDITY_CHARS)
          .nullable()
          .optional()
          .describe(`有效期终点（可选，≤${MAX_REF_VALIDITY_CHARS} 字符或 null）`)
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'add_world_relation', args, extra.signal)
  )

  server.registerTool(
    'update_world_relation',
    {
      title: '更新设定关系',
      description: `写入：按关系 id 更新字段（至少提供一项），返回更新后的完整关系行；端点不可修改。semanticCode 若提供须为合法关系语义码（18 码之一）；role ≤${MAX_REF_ROLE_CHARS} 字符；note ≤${MAX_REF_NOTE_CHARS} 字符；validFrom / validTo ≤${MAX_REF_VALIDITY_CHARS} 字符或 null（清空）；sortOrder 非负整数。关系不存在返回 NOT_FOUND；改码导致语义码与端点类型不匹配、同一对人物已有其他关系或端点实体缺失返回 CONFLICT。${WRITE_NOTICE}`,
      inputSchema: {
        relationId: z.number().int().positive().describe('关系 id（正整数）'),
        semanticCode: z
          .enum(RELATION_SEMANTIC_CODE_VALUES)
          .optional()
          .describe(`新语义码（可选，18 码之一）：${RELATION_CODE_DESC}`),
        role: z
          .string()
          .max(MAX_REF_ROLE_CHARS)
          .optional()
          .describe(`新补充说明（可选，≤${MAX_REF_ROLE_CHARS} 字符）`),
        note: z
          .string()
          .max(MAX_REF_NOTE_CHARS)
          .optional()
          .describe(`新备注（可选，≤${MAX_REF_NOTE_CHARS} 字符）`),
        sortOrder: z.number().int().min(0).optional().describe('新排序（非负整数；可选）'),
        validFrom: z
          .string()
          .max(MAX_REF_VALIDITY_CHARS)
          .nullable()
          .optional()
          .describe(`新有效期起点（可选，≤${MAX_REF_VALIDITY_CHARS} 字符或 null 清空）`),
        validTo: z
          .string()
          .max(MAX_REF_VALIDITY_CHARS)
          .nullable()
          .optional()
          .describe(`新有效期终点（可选，≤${MAX_REF_VALIDITY_CHARS} 字符或 null 清空）`)
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'update_world_relation', args, extra.signal)
  )

  server.registerTool(
    'remove_world_relation',
    {
      title: '永久删除设定关系',
      description:
        '写入：按关系 id 物理删除一条设定关系行（**永久删除，不可恢复**；不删除两端设定实体），返回 { ok: true }。关系不存在返回 NOT_FOUND。' +
        WRITE_NOTICE,
      inputSchema: {
        relationId: z.number().int().positive().describe('关系 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'remove_world_relation', args, extra.signal)
  )
}
