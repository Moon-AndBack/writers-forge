import type {
  ChapterReplaceAllInput,
  ChapterReplaceInput,
  ChapterSearchInput,
  ChapterSearchScope
} from '../database/chapterSearchTypes'

/**
 * 章节搜索 / 替换域入参校验（自 `ipc/chapterSearch.ts` 抽取，IPC 与 MCP 共用）。
 *
 * 保持 IPC 既有宽容口径不变（非法入参回退空结果 / null，由调用方决定安全默认）；
 * MCP 层在 handler 中另做严格校验（正整数、非负整数、query 去空白非空等）。
 */

/** 校验搜索范围（book / chapter）。 */
export function isChapterSearchScope(value: unknown): value is ChapterSearchScope {
  return value === 'chapter' || value === 'book'
}

/** 校验可选整数（undefined / 整数）；与 IPC 既有口径一致，不限制范围。 */
export function isOptionalInt(value: unknown): value is number | undefined {
  return value === undefined || (typeof value === 'number' && Number.isInteger(value))
}

/** 解析章节搜索 IPC 入参；结构非法返回 null（调用方回退空页）。 */
export function parseChapterSearchIpcInput(value: unknown): ChapterSearchInput | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  if (typeof raw.query !== 'string' || !isChapterSearchScope(raw.scope)) return null
  const currentChapterId = raw.currentChapterId
  if (currentChapterId !== null && !isOptionalInt(currentChapterId)) return null
  const offset = raw.offset
  const limit = raw.limit
  if (!isOptionalInt(offset) || !isOptionalInt(limit)) return null
  return {
    query: raw.query,
    scope: raw.scope,
    currentChapterId: (currentChapterId as number | null | undefined) ?? null,
    offset,
    limit
  }
}

/** 校验单条替换入参（结构与整数类型；范围 / 正数由数据层与 MCP 严格层另行校验）。 */
export function isReplaceInput(value: unknown): value is ChapterReplaceInput {
  if (typeof value !== 'object' || value === null) return false
  const input = value as Record<string, unknown>
  return (
    typeof input.query === 'string' &&
    typeof input.replacement === 'string' &&
    typeof input.chapterId === 'number' &&
    Number.isInteger(input.chapterId) &&
    typeof input.paragraphIdx === 'number' &&
    Number.isInteger(input.paragraphIdx) &&
    typeof input.start === 'number' &&
    Number.isInteger(input.start) &&
    typeof input.end === 'number' &&
    Number.isInteger(input.end)
  )
}

/** 解析替换全部 IPC 入参；结构非法返回 null（调用方回退安全默认）。 */
export function parseChapterReplaceAllIpcInput(value: unknown): ChapterReplaceAllInput | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  if (
    typeof raw.query !== 'string' ||
    typeof raw.replacement !== 'string' ||
    !isChapterSearchScope(raw.scope)
  ) {
    return null
  }
  return {
    query: raw.query,
    replacement: raw.replacement,
    scope: raw.scope,
    currentChapterId: (raw.currentChapterId as number | null | undefined) ?? null
  }
}
