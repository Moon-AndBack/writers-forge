import { MAX_SEGMENT_CHARS, type Segment, type SegmentChunk, type SegmentPlan } from './types'

/**
 * 章节正文分段计划（纯函数，跨层共享）。
 *
 * 口径：
 * - 段落快照是简单的 `{ index, text }`（不依赖 ProseMirror / renderer 类型）；空段
 *   （trim 后为空）由调用方跳过，但 index 仍保留全局段号（编辑器 `doc.child(i)` 或数据库 `idx`）；
 * - 按整段累计约 5000 字装一次请求，不设段数上限；单个超过 5000 字的段落不切分，
 *   独占一次请求（前后未满的请求各自落盘）。
 */

/** 顶层段落快照（保留全局下标）。 */
export interface ParagraphSnapshot {
  index: number
  text: string
}

/**
 * 段落快照 → 请求分段方案。
 *
 * 贪心装填：当前请求非空且再加入会超过 5000 字时先落盘；单个超过 5000 字的
 * 段落不切分，独占一次请求（前后未满的请求各自落盘），故请求数不再有段数上限。
 */
export function buildSegmentPlan(paragraphs: readonly ParagraphSnapshot[]): SegmentPlan {
  const segments: Segment[] = []
  let current: SegmentChunk[] = []
  let currentChars = 0

  const flush = (): void => {
    if (current.length === 0) return
    segments.push({ index: segments.length, paragraphs: current, chars: currentChars })
    current = []
    currentChars = 0
  }

  for (const paragraph of paragraphs) {
    if (paragraph.text.length > MAX_SEGMENT_CHARS) {
      flush()
      segments.push({
        index: segments.length,
        paragraphs: [{ paragraphIndex: paragraph.index, text: paragraph.text, offset: 0 }],
        chars: paragraph.text.length
      })
      continue
    }

    if (current.length > 0 && currentChars + paragraph.text.length > MAX_SEGMENT_CHARS) flush()
    current.push({ paragraphIndex: paragraph.index, text: paragraph.text, offset: 0 })
    currentChars += paragraph.text.length
  }
  flush()

  return {
    segments,
    paragraphCount: paragraphs.length,
    totalChars: paragraphs.reduce((sum, paragraph) => sum + paragraph.text.length, 0)
  }
}
