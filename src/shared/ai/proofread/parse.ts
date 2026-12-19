import {
  type ProofreadIssue,
  type ProofreadIssueType,
  type ProofreadSeverity,
  type Segment
} from './types'

/**
 * 模型输出 → 校对条目（纯函数，跨层共享）。
 *
 * 容错层次：
 * 1. 去 ```json 围栏 → 从首个 `{` 开始做字符串感知的括号平衡扫描，只取第一个完整对象；
 * 2. JSON.parse 后严格校验 schema（字段类型 / 枚举 / 长度 / 段落号范围）；
 * 3. 丢弃「原文不在对应段」与含换行的条目；原文多次出现标 `ambiguous`；
 * 4. 同段同 original 去重（保留 severity 最高），局部段号 → 全局段号；
 * 5. 排序：段落升序 → 段内首次出现位置升序 → severity 降序。
 */

const ISSUE_TYPES: ReadonlySet<ProofreadIssueType> = new Set([
  'typo',
  'punctuation',
  'grammar',
  'wording',
  'other'
])

const SEVERITIES: ReadonlySet<ProofreadSeverity> = new Set(['high', 'medium', 'low'])

const MAX_ORIGINAL_LENGTH = 2000
const MAX_REPLACEMENT_LENGTH = 2000
const MAX_REASON_LENGTH = 500
const MAX_ISSUES_PER_PARAGRAPH = 50

const SEVERITY_RANK: Record<ProofreadSeverity, number> = { high: 3, medium: 2, low: 1 }

/** 输出无法解析 / 结构不合格（runner / 主进程统一映射为 `invalid_response`）。 */
export class ProofreadParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProofreadParseError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 去围栏后从首个 `{` 做平衡扫描，返回第一个完整 JSON 对象文本。 */
function extractJsonObject(raw: string): string {
  let text = raw.trim()
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  if (fence?.[1] !== undefined) text = fence[1].trim()

  const start = text.indexOf('{')
  if (start < 0) throw new ProofreadParseError('missing object')

  let depth = 0
  let inString = false
  let escaped = false
  for (let index = start; index < text.length; index += 1) {
    const char = text[index]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') {
      inString = true
      continue
    }
    if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0) return text.slice(start, index + 1)
    }
  }

  throw new ProofreadParseError('unbalanced object')
}

/** 统计子串出现次数（包含重叠出现，用于判断原文在该段是否唯一）。 */
export function countOccurrences(text: string, needle: string): number {
  if (needle === '') return 0
  let count = 0
  let from = 0
  while (from <= text.length - needle.length) {
    const at = text.indexOf(needle, from)
    if (at < 0) break
    count += 1
    from = at + 1
  }
  return count
}

/** 校验单条原始条目并返回规范化对象（不含全局段号）。 */
function readIssue(
  value: unknown,
  segment: Segment,
  paragraphCounts: Map<number, number>
): {
  localParagraph: number
  original: string
  replacement: string
  type: ProofreadIssueType
  reason: string
  severity: ProofreadSeverity
  position: number
} | null {
  if (!isRecord(value)) throw new ProofreadParseError('issue is not an object')

  const localParagraph = value.paragraph
  if (
    typeof localParagraph !== 'number' ||
    !Number.isInteger(localParagraph) ||
    localParagraph < 0 ||
    localParagraph >= segment.paragraphs.length
  ) {
    throw new ProofreadParseError('invalid paragraph index')
  }

  const count = (paragraphCounts.get(localParagraph) ?? 0) + 1
  if (count > MAX_ISSUES_PER_PARAGRAPH) throw new ProofreadParseError('too many issues')
  paragraphCounts.set(localParagraph, count)

  const original = value.original
  const replacement = value.replacement
  const type = value.type
  const reason = value.reason
  const severity = value.severity

  if (
    typeof original !== 'string' ||
    original.length === 0 ||
    original.length > MAX_ORIGINAL_LENGTH
  ) {
    throw new ProofreadParseError('invalid original')
  }
  if (
    typeof replacement !== 'string' ||
    replacement.length > MAX_REPLACEMENT_LENGTH ||
    replacement === original
  ) {
    throw new ProofreadParseError('invalid replacement')
  }
  if (typeof type !== 'string' || !ISSUE_TYPES.has(type as ProofreadIssueType)) {
    throw new ProofreadParseError('invalid issue type')
  }
  if (typeof reason !== 'string' || reason.length > MAX_REASON_LENGTH) {
    throw new ProofreadParseError('invalid reason')
  }
  if (typeof severity !== 'string' || !SEVERITIES.has(severity as ProofreadSeverity)) {
    throw new ProofreadParseError('invalid severity')
  }

  const chunk = segment.paragraphs[localParagraph]
  // 原文为空白 / 含换行 / 不在本段：丢弃该条（不判整段失败，避免一条幻觉拖垮整段）。
  if (original.trim() === '' || /[\r\n]/.test(original) || /[\r\n]/.test(replacement)) return null
  const at = chunk.text.indexOf(original)
  if (at < 0) return null

  return {
    localParagraph,
    original,
    replacement,
    type: type as ProofreadIssueType,
    reason: reason.trim(),
    severity: severity as ProofreadSeverity,
    // 段内首次出现位置（chunk 偏移 + chunk 内偏移），用于最终排序。
    position: chunk.offset + at
  }
}

/**
 * 解析并规范化一段模型输出。
 *
 * @throws ProofreadParseError 输出不是合法 JSON / 结构不合格（调用方应按 `invalid_response` 重试）。
 */
export function parseSegmentIssues(raw: string, segment: Segment): ProofreadIssue[] {
  if (raw.trim() === '') throw new ProofreadParseError('empty response')

  let parsed: unknown
  try {
    parsed = JSON.parse(extractJsonObject(raw))
  } catch (error) {
    if (error instanceof ProofreadParseError) throw error
    throw new ProofreadParseError('invalid json')
  }

  if (!isRecord(parsed) || !Array.isArray(parsed.issues)) {
    throw new ProofreadParseError('missing issues array')
  }

  const paragraphCounts = new Map<number, number>()
  const byKey = new Map<string, ProofreadIssue>()
  const positionById = new Map<string, number>()

  for (const value of parsed.issues) {
    const issue = readIssue(value, segment, paragraphCounts)
    if (issue === null) continue

    const paragraphIndex = segment.paragraphs[issue.localParagraph].paragraphIndex
    const id = `${paragraphIndex}:${issue.original}`
    const occurrences = countOccurrences(
      segment.paragraphs[issue.localParagraph].text,
      issue.original
    )
    const next: ProofreadIssue = {
      id,
      paragraphIndex,
      original: issue.original,
      replacement: issue.replacement,
      type: issue.type,
      reason: issue.reason,
      severity: issue.severity,
      status: occurrences > 1 ? 'ambiguous' : 'ok'
    }

    const previous = byKey.get(id)
    if (previous === undefined || SEVERITY_RANK[next.severity] > SEVERITY_RANK[previous.severity]) {
      byKey.set(id, next)
      positionById.set(id, issue.position)
    }
  }

  return [...byKey.values()].sort((a, b) => {
    if (a.paragraphIndex !== b.paragraphIndex) return a.paragraphIndex - b.paragraphIndex
    const positionDiff = (positionById.get(a.id) ?? 0) - (positionById.get(b.id) ?? 0)
    if (positionDiff !== 0) return positionDiff
    return SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]
  })
}

/** 计算默认应勾选的条目（仅 `ok` + 硬错误类型）。 */
export function defaultCheckedIds(
  issues: readonly ProofreadIssue[],
  allowedTypes: ReadonlySet<ProofreadIssueType>
): Set<string> {
  return new Set(
    issues
      .filter((issue) => issue.status === 'ok' && allowedTypes.has(issue.type))
      .map((issue) => issue.id)
  )
}
