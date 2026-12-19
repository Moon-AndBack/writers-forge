import { derivePlainText, normalizeRichTextJson } from '../database/richText'
import {
  MAX_TIMELINE_DESCRIPTION_CHARS,
  MAX_TIMELINE_ID_CHARS,
  MAX_TIMELINE_NAME_CHARS,
  MAX_TIMELINE_ORIGIN_NAME_CHARS
} from '../../shared/timeline'

/**
 * 时间线入参校验 / 归一（MCP 写操作与 `services/timelineService.ts` 共用）。
 *
 * 口径对齐渲染层 `useTimelineWorkspace`：
 * - `name` / `originName` trim 后落库，空白 `name` 归空串（展示层 i18n 兜底）；
 * - 描述双字段同步：`descriptionJson` 优先（须为合法块级富文本文档 JSON，
 *   同步派生纯文本 `description`）；仅 `description` 时按纯文本写入并清空 `descriptionJson`；
 * - 全部函数纯校验 / 归一，不访问数据库。
 */

/** 解析时间线 id：去空白非空字符串且不超上限。 */
export function parseTimelineId(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > MAX_TIMELINE_ID_CHARS) return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/** 解析新建时间线名称：去空白后非空且不超上限。 */
export function parseTimelineCreateName(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > MAX_TIMELINE_NAME_CHARS) return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/** 解析更新时间线名称：允许空白（归一为空串）；超长 / 非字符串非法。 */
export function parseTimelineUpdateName(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > MAX_TIMELINE_NAME_CHARS) return null
  return value.trim()
}

/** 解析起点卡片自定义标题：trim 后落库（允许空串）；超长 / 非字符串非法。 */
export function parseTimelineOriginName(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > MAX_TIMELINE_ORIGIN_NAME_CHARS) return null
  return value.trim()
}

/** 描述双字段解析结果。 */
export type TimelineDescriptionParseResult =
  | { kind: 'absent' }
  | { kind: 'invalid' }
  | { kind: 'ok'; description: string; descriptionJson: string }

/**
 * 解析时间线描述双字段（`description` / `descriptionJson`）。
 *
 * - `descriptionJson` 提供（含 `null`）时作为富文本真源：校验字符上限 + 合法块级文档 JSON，
 *   空文档 / 空串 / `null` 归一为 `descriptionJson: ''` 与 `description: ''`，非空时
 *   `description` 由派生纯文本 trim 得到；
 * - 仅 `description` 时写入 trim 后纯文本并清空 `descriptionJson`（避免读侧优先旧富文本）；
 * - 两字段均未提供返回 `absent`；任一字段类型 / 长度 / JSON 非法返回 `invalid`。
 */
export function parseTimelineDescription(
  raw: Record<string, unknown>
): TimelineDescriptionParseResult {
  if (raw.description !== undefined) {
    if (
      typeof raw.description !== 'string' ||
      raw.description.length > MAX_TIMELINE_DESCRIPTION_CHARS
    ) {
      return { kind: 'invalid' }
    }
  }
  if (raw.descriptionJson !== undefined) {
    const value = raw.descriptionJson
    if (value !== null && typeof value !== 'string') return { kind: 'invalid' }
    if (typeof value === 'string' && value.length > MAX_TIMELINE_DESCRIPTION_CHARS) {
      return { kind: 'invalid' }
    }
    let normalized: string | null = null
    if (typeof value === 'string') {
      try {
        normalized = normalizeRichTextJson(value)
      } catch {
        return { kind: 'invalid' }
      }
    }
    const descriptionJson = normalized === null ? '' : normalized.trim()
    const description = descriptionJson === '' ? '' : derivePlainText(descriptionJson).trim()
    return { kind: 'ok', description, descriptionJson }
  }
  if (raw.description !== undefined) {
    return {
      kind: 'ok',
      description: (raw.description as string).trim(),
      descriptionJson: ''
    }
  }
  return { kind: 'absent' }
}
