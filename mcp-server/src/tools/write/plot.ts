import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { PLOT_LINE_COLORS, PLOT_LINE_TYPES, type PlotLineType } from '../../../../src/shared/plot'
import {
  MAX_TIMELINE_DESCRIPTION_CHARS,
  MAX_TIMELINE_ID_CHARS,
  MAX_TIMELINE_NAME_CHARS,
  MAX_TIMELINE_ORIGIN_NAME_CHARS
} from '../../../../src/shared/timeline'
import { RICH_TEXT_JSON_MAX_CHARS } from '../../../../src/shared/wordCount'
import type { BridgeClient } from '../../bridgeClient'
import { forwardWriteOp, WRITE_ANNOTATIONS, WRITE_NOTICE } from '../shared'

const MAX_TITLE_CHARS = 200
const MAX_ORIGIN_CHARS = 2_000
const MAX_TIME_TEXT_CHARS = 1_000
const MAX_TIME_DESC_CHARS = 2_000
const SCENE_ENTITY_MAX = 500

const PLOT_LINE_TYPE_VALUES = [...PLOT_LINE_TYPES] as [PlotLineType, ...PlotLineType[]]
const PLOT_LINE_COLOR_KEYS = PLOT_LINE_COLORS.map((option) => option.key) as [string, ...string[]]

/** 在 McpServer 上注册 plot 域写入工具（剧情线 / 场景 / 时间线）。 */
export function registerPlotWriteTools(server: McpServer, client: BridgeClient): void {
  server.registerTool(
    'create_plot_line',
    {
      title: '创建剧情线',
      description: `写入：在指定书籍创建剧情线，返回新建剧情线行（含 id / bookId / name / lineType / lineColor / timelineId / defaultOrigin / sortOrder 等）。name 可省略或为空串（数据层 trim 后空名落空串，展示层兜底）；lineType 八选一（默认 main）；lineColor 为 16 色 key 之一（默认 purple）；timelineId 若提供须存在于该书时间线列表（不存在返回 INVALID_PARAMS），省略时数据层默认 'default'；defaultOrigin 最长 ${MAX_ORIGIN_CHARS} 字符。书籍不存在返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        name: z
          .string()
          .max(MAX_TITLE_CHARS)
          .optional()
          .describe('剧情线名称（可选，≤200 字符，可为空串）'),
        lineType: z
          .enum(PLOT_LINE_TYPE_VALUES)
          .optional()
          .describe(
            '剧情线类型（8 型枚举：main / branch / romance / hidden / sub / growth / world / suspense，默认 main）'
          ),
        lineColor: z
          .enum(PLOT_LINE_COLOR_KEYS)
          .optional()
          .describe('剧情线颜色 key（16 色板之一，默认 purple）'),
        timelineId: z
          .string()
          .min(1)
          .max(MAX_TIMELINE_ID_CHARS)
          .optional()
          .describe('归属时间线 id（可选；提供时须存在于该书时间线列表）'),
        defaultOrigin: z
          .string()
          .max(MAX_ORIGIN_CHARS)
          .optional()
          .describe('默认起点自由文本（可选，≤2000 字符）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'create_plot_line', args, extra.signal)
  )

  server.registerTool(
    'update_plot_line',
    {
      title: '更新剧情线',
      description: `写入：更新指定剧情线的名称 / 类型 / 颜色，至少提供一项，返回更新后的剧情线行。name 空白视为不改（trim 后空串不覆盖原值）；lineType 八选一；lineColor 为 16 色 key 之一；不允许修改 timelineId 与 defaultOrigin。剧情线不存在或已软删返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        lineId: z.number().int().positive().describe('剧情线 id（正整数）'),
        name: z
          .string()
          .max(MAX_TITLE_CHARS)
          .optional()
          .describe('新名称（可选，≤200 字符；空白串不改名）'),
        lineType: z
          .enum(PLOT_LINE_TYPE_VALUES)
          .optional()
          .describe('新剧情线类型（8 型枚举；可选）'),
        lineColor: z
          .enum(PLOT_LINE_COLOR_KEYS)
          .optional()
          .describe('新颜色 key（16 色板之一；可选）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'update_plot_line', args, extra.signal)
  )

  server.registerTool(
    'delete_plot_line',
    {
      title: '软删除剧情线',
      description: `写入：软删除指定剧情线，并级联软删除其下全部未删除场景，返回 { ok: true }。本域无回收站 / 恢复工具，删除后无法经 MCP 恢复（请确认）。剧情线不存在或已软删返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        lineId: z.number().int().positive().describe('剧情线 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'delete_plot_line', args, extra.signal)
  )

  server.registerTool(
    'create_plot_scene',
    {
      title: '创建剧情场景',
      description: `写入：在指定书籍的未删剧情线下创建场景，返回新建场景完整行（含 timeText / timeYear / timeDesc / title / description / descriptionJson / sortOrder 等）。lineId 须为同书未删剧情线，否则返回 NOT_FOUND。timeText ≤${MAX_TIME_TEXT_CHARS} 字符；timeYear 为整数或 null（负=纪前、0=元年、正=纪后、null=未定年）；timeDesc ≤${MAX_TIME_DESC_CHARS} 字符；title ≤${MAX_TITLE_CHARS} 字符；description ≤${RICH_TEXT_JSON_MAX_CHARS} 字符；descriptionJson 须为合法块级富文本 JSON（≤${RICH_TEXT_JSON_MAX_CHARS} 字符）或 null。未提供任何时间字段（timeText / timeYear / timeDesc）时由数据层按剧情线 defaultOrigin 解析兜底。descriptionJson 提供时优先作为正文真源并派生 description；仅 description 时按纯文本包成富文本；null 清空正文。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        lineId: z.number().int().positive().describe('所属剧情线 id（正整数，须同书未删）'),
        timeText: z
          .string()
          .max(MAX_TIME_TEXT_CHARS)
          .optional()
          .describe('时间原文（可选，≤1000 字符）'),
        timeYear: z
          .number()
          .int()
          .nullable()
          .optional()
          .describe('结构化年份（整数：负=纪前、0=元年、正=纪后；null=未定年；可选）'),
        timeDesc: z
          .string()
          .max(MAX_TIME_DESC_CHARS)
          .optional()
          .describe('时间说明（可选，≤2000 字符）'),
        title: z.string().max(MAX_TITLE_CHARS).optional().describe('场景标题（可选，≤200 字符）'),
        description: z
          .string()
          .max(RICH_TEXT_JSON_MAX_CHARS)
          .optional()
          .describe('纯文本正文（可选，≤200000 字符；descriptionJson 提供时被其覆盖派生）'),
        descriptionJson: z
          .string()
          .max(RICH_TEXT_JSON_MAX_CHARS)
          .nullable()
          .optional()
          .describe(
            '块级富文本 JSON 串（可选，≤200000 字符）；null 或空串清空正文；优先于 description'
          )
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'create_plot_scene', args, extra.signal)
  )

  server.registerTool(
    'update_plot_scene',
    {
      title: '更新剧情场景',
      description: `写入：更新指定剧情场景的字段，至少提供一项，返回更新后的场景行。timeText ≤${MAX_TIME_TEXT_CHARS}、timeDesc ≤${MAX_TIME_DESC_CHARS}、title ≤${MAX_TITLE_CHARS}、description ≤${RICH_TEXT_JSON_MAX_CHARS} 字符；timeYear 为整数或 null（null=未定年）；descriptionJson 须为合法块级富文本 JSON（≤${RICH_TEXT_JSON_MAX_CHARS} 字符）或 null，提供时优先作为正文真源并同步派生 description（null / 空串清空）；仅 description 时按纯文本包成富文本。场景不存在或已软删返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        sceneId: z.number().int().positive().describe('剧情场景 id（正整数）'),
        timeText: z
          .string()
          .max(MAX_TIME_TEXT_CHARS)
          .optional()
          .describe('时间原文（可选，≤1000 字符）'),
        timeYear: z
          .number()
          .int()
          .nullable()
          .optional()
          .describe('结构化年份（整数或 null；可选）'),
        timeDesc: z
          .string()
          .max(MAX_TIME_DESC_CHARS)
          .optional()
          .describe('时间说明（可选，≤2000 字符）'),
        title: z.string().max(MAX_TITLE_CHARS).optional().describe('场景标题（可选，≤200 字符）'),
        description: z
          .string()
          .max(RICH_TEXT_JSON_MAX_CHARS)
          .optional()
          .describe('纯文本正文（可选，≤200000 字符）'),
        descriptionJson: z
          .string()
          .max(RICH_TEXT_JSON_MAX_CHARS)
          .nullable()
          .optional()
          .describe(
            '块级富文本 JSON 串（可选，≤200000 字符）；null 或空串清空正文；优先于 description'
          )
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'update_plot_scene', args, extra.signal)
  )

  server.registerTool(
    'delete_plot_scene',
    {
      title: '软删除剧情场景',
      description: `写入：软删除指定剧情场景，返回 { ok: true }。本域无回收站 / 恢复工具，删除后无法经 MCP 恢复（请确认）。场景不存在或已软删返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        sceneId: z.number().int().positive().describe('剧情场景 id（正整数）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'delete_plot_scene', args, extra.signal)
  )

  server.registerTool(
    'set_plot_scene_entities',
    {
      title: '整体替换场景关联实体',
      description: `写入：整体替换指定剧情场景的手动关联设定（单事务先删后插），返回实际生效的关联行列表（含 entityId / role / sortOrder / entityName / entityType）。rows 须为数组且最多 ${SCENE_ENTITY_MAX} 条，可为空数组清空关联；每项 entityId 为正整数，role 为可选字符串（超过 80 字符截断），sortOrder 为可选非负整数（缺省按数组下标）。数据层会过滤非法 / 跨书 / 已软删实体并去重；场景不存在或已软删返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        sceneId: z.number().int().positive().describe('剧情场景 id（正整数）'),
        rows: z
          .array(
            z.object({
              entityId: z.number().int().positive().describe('世界设定实体 id（正整数）'),
              role: z.string().optional().describe('角色说明（可选；超过 80 字符截断）'),
              sortOrder: z
                .number()
                .int()
                .min(0)
                .optional()
                .describe('排序序号（可选非负整数，缺省按数组下标）')
            })
          )
          .max(SCENE_ENTITY_MAX)
          .describe('关联设定数组（整体替换；最多 500 条）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'set_plot_scene_entities', args, extra.signal)
  )

  server.registerTool(
    'create_timeline',
    {
      title: '创建时间线',
      description: `写入：在指定书籍新建时间线并自动选中，返回 { timeline, activeId }。name 须为非空字符串（trim 后）且 ≤${MAX_TIMELINE_NAME_CHARS} 字符；新条目 origin 固定空串、originName 空串。description 为纯文本（≤${MAX_TIMELINE_DESCRIPTION_CHARS} 字符）；descriptionJson 为合法块级富文本 JSON 串（≤${MAX_TIMELINE_DESCRIPTION_CHARS} 字符）或 null。descriptionJson 提供时作为富文本真源并派生 description；仅 description 时写入纯文本并清空 descriptionJson。description 与 descriptionJson 均省略时写入空串。列表序列化后超过 settings 上限（2 MiB）返回 INVALID_PARAMS；书籍不存在返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        name: z
          .string()
          .min(1)
          .max(MAX_TIMELINE_NAME_CHARS)
          .describe('时间线名称（非空，≤200 字符）'),
        description: z
          .string()
          .max(MAX_TIMELINE_DESCRIPTION_CHARS)
          .optional()
          .describe('起点描述纯文本（可选，≤200000 字符）'),
        descriptionJson: z
          .string()
          .max(MAX_TIMELINE_DESCRIPTION_CHARS)
          .nullable()
          .optional()
          .describe(
            '起点描述块级富文本 JSON 串（可选，≤200000 字符）；优先并派生 description；null 清空'
          )
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'create_timeline', args, extra.signal)
  )

  server.registerTool(
    'update_timeline',
    {
      title: '更新时间线',
      description: `写入：更新指定时间线的名称 / 起点标题 / 起点描述，至少提供一项，返回更新后的时间线条目（其余字段与其它条目原样保留）。origin 固定不可修改。name 空白归空串（≤${MAX_TIMELINE_NAME_CHARS} 字符，展示层兜底）；originName trim 后落库（≤${MAX_TIMELINE_ORIGIN_NAME_CHARS} 字符，可为空）；description 为纯文本，descriptionJson 为合法块级富文本 JSON 串（均 ≤${MAX_TIMELINE_DESCRIPTION_CHARS} 字符）。descriptionJson 提供（含 null）时作为富文本真源并派生 description；仅 description 时写入纯文本并清空 descriptionJson。时间线不存在返回 NOT_FOUND；列表超 settings 上限（2 MiB）返回 INVALID_PARAMS。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        timelineId: z
          .string()
          .min(1)
          .max(MAX_TIMELINE_ID_CHARS)
          .describe('时间线 id（非空，≤200 字符）'),
        name: z
          .string()
          .max(MAX_TIMELINE_NAME_CHARS)
          .optional()
          .describe('新名称（可选，≤200 字符；空白归空串）'),
        originName: z
          .string()
          .max(MAX_TIMELINE_ORIGIN_NAME_CHARS)
          .optional()
          .describe('起点卡片标题（可选，≤200 字符，可为空串）'),
        description: z
          .string()
          .max(MAX_TIMELINE_DESCRIPTION_CHARS)
          .optional()
          .describe('起点描述纯文本（可选，≤200000 字符）'),
        descriptionJson: z
          .string()
          .max(MAX_TIMELINE_DESCRIPTION_CHARS)
          .nullable()
          .optional()
          .describe(
            '起点描述块级富文本 JSON 串（可选，≤200000 字符）；优先并派生 description；null 清空'
          )
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'update_timeline', args, extra.signal)
  )

  server.registerTool(
    'select_timeline',
    {
      title: '切换当前时间线',
      description: `写入：将指定时间线设为该书的当前选中项（仅写 timeline:active），返回 { activeId }。目标时间线须存在于该书时间线列表，否则返回 NOT_FOUND；书籍不存在返回 NOT_FOUND。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        timelineId: z
          .string()
          .min(1)
          .max(MAX_TIMELINE_ID_CHARS)
          .describe('目标时间线 id（非空，≤200 字符）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'select_timeline', args, extra.signal)
  )

  server.registerTool(
    'delete_timeline',
    {
      title: '删除时间线',
      description: `写入：删除指定书籍的指定时间线，返回 { ok: true, activeId }（删除当前选中项时自动切换到剩余第一条并写回 active）。时间线不存在返回 NOT_FOUND；仅剩最后一条时间线返回 CONFLICT；该时间线仍被未删除剧情线引用（timelineId 匹配）返回 CONFLICT；删除不可恢复（无回收站）。${WRITE_NOTICE}`,
      inputSchema: {
        bookId: z.string().min(1).describe('书籍 id'),
        timelineId: z
          .string()
          .min(1)
          .max(MAX_TIMELINE_ID_CHARS)
          .describe('待删除时间线 id（非空，≤200 字符）')
      },
      annotations: WRITE_ANNOTATIONS
    },
    (args, extra) => forwardWriteOp(client, 'delete_timeline', args, extra.signal)
  )
}
