import {
  CHAPTER_STATUSES,
  type ChapterPin,
  type ChapterStatus,
  type CreateChapterInput,
  type CreateVolumeInput,
  type RenameChapterPatch,
  type VolumeKind
} from '../database/chapters'
import type { ParagraphInput } from '../database/paragraphs'
import { isValidRichTextJson } from '../database/richText'
import { RICH_TEXT_JSON_MAX_CHARS } from '../../shared/wordCount'

/**
 * 章节域入参校验（自 `ipc/chapters.ts` 抽取，IPC 与 MCP 写操作共用）。
 *
 * 全部函数均为纯校验 / 映射，不访问数据库；错误口径由调用方决定
 *（IPC 回退安全默认 `null`，MCP 映射为 `INVALID_PARAMS`）。
 */

/** 校验正整数 id。 */
export function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

/** 校验非空字符串（去空白后）。 */
export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

/** 校验章节状态枚举。 */
export function isChapterStatus(value: unknown): value is ChapterStatus {
  return typeof value === 'string' && CHAPTER_STATUSES.includes(value as ChapterStatus)
}

/** 校验 pin 枚举（'top' | 'bottom'）。 */
export function isChapterPin(value: unknown): value is ChapterPin {
  return value === 'top' || value === 'bottom'
}

/** 校验可选字符串：undefined / null / 字符串。 */
export function isOptionalString(value: unknown): value is string | null | undefined {
  return value === undefined || value === null || typeof value === 'string'
}

/** 校验排序序号：非负整数（自 `ipc/chapters.ts` 抽取，IPC 与 MCP 共用）。 */
export function isOrderIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

/** 校验卷判别枚举（`normal` / `custom` / `group`）。 */
export function isVolumeKind(value: unknown): value is VolumeKind {
  return value === 'normal' || value === 'custom' || value === 'group'
}

/**
 * 校验创建卷 IPC 入参（自 `ipc/chapters.ts` 抽取，保持既有行为不变）：
 * `kind` 仅允许缺省 / `'custom'` / `'normal'`（`group` 分组容器由大纲域创建）；
 * `title` 缺省或字符串。
 */
export function isCreateVolumeInput(value: unknown): value is CreateVolumeInput {
  if (typeof value !== 'object' || value === null) return false
  const input = value as Record<string, unknown>
  if (input.kind !== undefined && input.kind !== 'custom' && input.kind !== 'normal') return false
  if (input.title !== undefined && typeof input.title !== 'string') return false
  return true
}

/**
 * 校验 MCP 创建卷入参（允许 `group` 供大纲分组；`custom` 须非空 `title`）。
 * `normal` / `group` 的 `title` 可省略（数据层回落自动命名）。
 */
export function isCreateVolumeMcpInput(value: unknown): value is CreateVolumeInput {
  if (typeof value !== 'object' || value === null) return false
  const input = value as Record<string, unknown>
  if (input.kind !== undefined && !isVolumeKind(input.kind)) return false
  if (input.title !== undefined && typeof input.title !== 'string') return false
  if (input.kind === 'custom' && !isNonEmptyString(input.title)) return false
  return true
}

/**
 * 校验并归一化 MCP `write_chapter_content` 段落入参：
 * - `string` → `{ text, contentJson: null }`；
 * - `{ text: string, contentJson?: string | null }` → `contentJson` 缺省 / null 归一为 null；
 *   非空字符串须为合法 JSON 且字符数不超过 `RICH_TEXT_JSON_MAX_CHARS`；
 * - 任一项非法整包返回 null（不写入）。
 */
export function normalizeChapterParagraphs(value: unknown): ParagraphInput[] | null {
  if (!Array.isArray(value)) return null
  const result: ParagraphInput[] = []
  for (const item of value) {
    if (typeof item === 'string') {
      result.push({ text: item, contentJson: null })
      continue
    }
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return null
    const record = item as Record<string, unknown>
    if (typeof record.text !== 'string') return null
    const contentJson = record.contentJson
    if (contentJson !== undefined && contentJson !== null && typeof contentJson !== 'string') {
      return null
    }
    if (
      typeof contentJson === 'string' &&
      (contentJson.length > RICH_TEXT_JSON_MAX_CHARS || !isValidRichTextJson(contentJson))
    ) {
      return null
    }
    result.push({ text: record.text, contentJson: contentJson ?? null })
  }
  return result
}

/**
 * 创建章 IPC 入参：对外用 `isSpecial` 布尔表达章判别（渲染层「新建特殊章」按钮），
 * 与数据层 `CreateChapterInput` 的 `kind` 一一映射（`true` → `'special'`，否则 `'normal'`）。
 */
export type CreateChapterIpcInput = Omit<CreateChapterInput, 'kind'> & { isSpecial?: boolean }

/**
 * 校验创建章入参（v2）。
 * - `volumeId` **必填**正整数（未分卷语义已移除）；
 * - 特殊章（`isSpecial === true`）：须有非空前段（specialPrefix）+ 非空名段（title 两段齐全）；
 * - 普通章：名段可空（自动编号）。
 */
export function isCreateChapterInput(value: unknown): value is CreateChapterIpcInput {
  if (typeof value !== 'object' || value === null) return false
  const input = value as Record<string, unknown>
  if (!isPositiveInt(input.volumeId)) return false
  if (input.title !== undefined && typeof input.title !== 'string') return false
  if (input.status !== undefined && !isChapterStatus(input.status)) return false
  if (input.isSpecial !== undefined && typeof input.isSpecial !== 'boolean') return false
  if (input.specialPrefix !== undefined && !isOptionalString(input.specialPrefix)) return false
  if (input.pin !== undefined && !isChapterPin(input.pin)) return false
  if (input.isSpecial === true) {
    if (!isNonEmptyString(input.specialPrefix)) return false
    if (!isNonEmptyString(input.title)) return false
  }
  return true
}

/** 对外 `isSpecial` 布尔 → 数据层 `kind` 判别（'special' | 'normal'）。 */
export function mapCreateChapterInput(input: CreateChapterIpcInput): CreateChapterInput {
  return {
    volumeId: input.volumeId,
    title: input.title,
    status: input.status,
    specialPrefix: input.specialPrefix,
    pin: input.pin,
    kind: input.isSpecial === true ? 'special' : 'normal'
  }
}

/**
 * 校验重命名章补丁（v2）：`title` 必填字符串（可为空串 = 无自定义名）；
 * **`kind` 仅允许缺省或 `'special'`**（`'normal'` = 特殊章转普通，运行时拒绝）；
 * `specialPrefix` 仅特殊章生效。
 */
export function isRenameChapterPatch(value: unknown): value is RenameChapterPatch {
  if (typeof value !== 'object' || value === null) return false
  const input = value as Record<string, unknown>
  if (typeof input.title !== 'string') return false
  if (input.kind !== undefined && input.kind !== 'normal' && input.kind !== 'special') return false
  if (input.kind === 'normal') return false
  if (input.specialPrefix !== undefined && !isOptionalString(input.specialPrefix)) return false
  return true
}
