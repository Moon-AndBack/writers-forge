import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { BridgeClient } from '../../bridgeClient'
import { ENTITY_TYPES, forwardWriteOp, WRITE_ANNOTATIONS, WRITE_NOTICE } from '../shared'

/** 在 McpServer 上注册 world 域子类分类写入工具。 */
export function registerWorldSubtypeWriteTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'create_world_subtype',
    {
      title: '创建世界观子类分类',
      description: `写入：在指定书籍下创建用户自定义子类分类（强制 isCustom=1、presetKey=''），返回新建子类行（含 id / bookId / entityType / name / isCustom / presetKey / sortOrder / createdAt / updatedAt / deletedAt）。bookId 须存在（否则 NOT_FOUND）；entityType 五选一（worldview / character / item / faction / power_system）；name 去首尾空白后非空（按 trim 后原文保存）；sortOrder 非负整数（默认 0）。同书同类型下已存在未软删同名分类返回 CONFLICT；同名分类已软删时由数据层复活该行（保留原 isCustom / presetKey，仅更新排序）。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        entityType: z.enum(ENTITY_TYPES).describe('实体类型'),
        name: z.string().min(1).describe('子类名称（去首尾空白后非空）'),
        sortOrder: z.number().int().min(0).optional().describe('排序（非负整数，可选，默认 0）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'create_world_subtype', args, extra.signal)
  )

  server.registerTool(
    'update_world_subtype',
    {
      title: '更新世界观子类分类',
      description: `写入：按子类 id 更新名称或排序（至少提供一项），返回更新后的子类行。name 去首尾空白后须非空；sortOrder 非负整数；不接受 presetKey（传入返回 INVALID_PARAMS）。子类不存在或已软删返回 NOT_FOUND；预设子类（非自定义）不可修改返回 CONFLICT；同书同类型下重名返回 CONFLICT。${WRITE_NOTICE}`,
      inputSchema: {
        id: z.number().int().positive().describe('子类分类 id（正整数）'),
        name: z.string().min(1).optional().describe('新名称（去首尾空白后非空；可选）'),
        sortOrder: z.number().int().min(0).optional().describe('新排序（非负整数；可选）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'update_world_subtype', args, extra.signal)
  )

  server.registerTool(
    'delete_world_subtype',
    {
      title: '删除世界观子类分类',
      description: `写入：软删指定自定义子类分类（仅自定义且该分类下无未删实体时允许；软删时被动清空回收站实体的悬空分类引用），返回 { ok: true }。子类不存在或已软删返回 NOT_FOUND；预设子类不可删除返回 CONFLICT；被未删实体占用返回 CONFLICT（拒绝删除并说明占用数量）。同书同类型同名分类之后再次创建会复活该行。${WRITE_NOTICE}`,
      inputSchema: {
        id: z.number().int().positive().describe('子类分类 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'delete_world_subtype', args, extra.signal)
  )

  server.registerTool(
    'ensure_world_subtypes',
    {
      title: '补齐预设子类分类',
      description: `写入：幂等补齐指定书籍的 21 条预设子类分类（按书 + 类型 + 名称去重，已存在的不重复创建，也不复活已软删预设行），返回 { created: boolean }（是否新建了至少一条）。书籍不存在返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'ensure_world_subtypes', args, extra.signal)
  )
}
