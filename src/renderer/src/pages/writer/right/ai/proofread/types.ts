/**
 * 章节校对（AI proofread）· 渲染层领域类型。
 *
 * 校对结果只在内存中存活（不落库）：切章 / 切书 / 关闭面板即清理。
 * 本文件只放纯数据类型与常量，不依赖 React / Tiptap。
 */

/** 校对强度：保守只报硬错误；通顺允许调整语序搭配但不改信息。 */
export type ProofreadStrength = 'conservative' | 'fluent'

/** 问题类型（模型输出的枚举，渲染层用于筛选 / 默认勾选）。 */
export type ProofreadIssueType = 'typo' | 'punctuation' | 'grammar' | 'wording' | 'other'

/** 严重度（仅用于排序与展示，不参与可应用判定）。 */
export type ProofreadSeverity = 'high' | 'medium' | 'low'

/**
 * 条目状态：
 * - `ok`：原文在当前段落唯一出现，可定位 / 可应用；
 * - `invalid`：段落或原文已不存在（正文改动 / 段落被删）；
 * - `ambiguous`：同一原文在该段出现多次，无法确定替换哪一处；
 * - `overlap`：同段内与另一条已保留的区间重叠，本轮不应用。
 */
export type ProofreadIssueStatus = 'ok' | 'invalid' | 'ambiguous' | 'overlap'

/** 单条校对建议（`id` 由段落号 + 原文构成，稳定用于列表 key / 勾选集合）。 */
export interface ProofreadIssue {
  id: string
  /** 顶层段落全局下标（含被跳过的空段，与编辑器 `doc.child(i)` 对齐）。 */
  paragraphIndex: number
  /** 段落内原文片段（必须逐字出现）。 */
  original: string
  /** 建议替换文本；空串表示删除原文。 */
  replacement: string
  type: ProofreadIssueType
  /** 简短理由（模型输出，去首尾空白）。 */
  reason: string
  severity: ProofreadSeverity
  status: ProofreadIssueStatus
}

/** 请求分段内的一段（一个顶层段落；超长段落独占请求，不切分）。 */
export interface SegmentChunk {
  /** 原始段落全局下标。 */
  paragraphIndex: number
  /** 段落全文（普通段落 ≤ 5000 字；超长段落保持完整）。 */
  text: string
  /** 段内起始偏移；不再切分后恒为 0，保留以兼容解析层排序。 */
  offset: number
}

/** 一次请求覆盖的段落集合。 */
export interface Segment {
  /** 分段序号（0 起，作为 requestId 后缀）。 */
  index: number
  /** 本请求包含的段落 chunk。 */
  paragraphs: SegmentChunk[]
  /** 本请求字符数（不含段间分隔符）。 */
  chars: number
}

/** 整章分段方案。 */
export interface SegmentPlan {
  segments: Segment[]
  /** 非空段落数（范围说明「N 段」）。 */
  paragraphCount: number
  /** 非空段落字符数（范围说明「X 字」）。 */
  totalChars: number
}

/** 进度快照。 */
export interface ProofreadProgress {
  completed: number
  total: number
  failed: number
}

/** 单次运行的批次状态（requestId 前缀 / 进度口径）。 */
export interface BatchState {
  batchId: string
  total: number
  completed: number
  failed: number
  running: boolean
}

/** 校对视图状态机。 */
export type ProofreadStatus =
  'idle' | 'blocked' | 'ready' | 'preparing' | 'running' | 'review' | 'applying'

/** 前置检查失败原因（渲染层映射到 `panel.proofread.state.*`）。 */
export type ProofreadBlockReason =
  | 'noChapter'
  | 'loading'
  | 'readonly'
  | 'done'
  | 'emptyChapter'
  | 'noKey'
  | 'configError'
  | 'chatBusy'

/** 默认可勾选的类型：只勾硬错误，`wording` 留给用户自行决定。 */
export const DEFAULT_CHECKED_TYPES: ReadonlySet<ProofreadIssueType> = new Set([
  'typo',
  'punctuation',
  'grammar'
])

/** 单请求目标字符数：按整段累计，接近上限即结束当前请求。 */
export const MAX_SEGMENT_CHARS = 5000

/** 长章确认阈值（字数或请求数任一超过即确认）。 */
export const LONG_CHAPTER_CHARS = 50_000
export const LONG_CHAPTER_REQUESTS = 10
