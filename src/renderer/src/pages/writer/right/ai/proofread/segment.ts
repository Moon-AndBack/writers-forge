import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { MAX_SEGMENT_CHARS, type Segment, type SegmentChunk, type SegmentPlan } from './types'

/**
 * 章节正文 → 分段快照（纯函数）。
 *
 * 口径：
 * - 只取 doc 顶层文本块；空段（trim 后为空）跳过，但索引仍按 `doc.child(i)` 计算，
 *   保证 `paragraphIndex` 与编辑器位置一一对应；
 * - 按整段累计约 5000 字装一次请求，不设段数上限；单个超过 5000 字的段落不切分，
 *   独占一次请求（前后未满的请求各自落盘）；
 * - 本模块不读 React / 不发 IPC，便于独立复用与推理。
 */

/** 顶层段落快照（保留全局下标）。 */
export interface ParagraphSnapshot {
  index: number
  text: string
}

/** 从编辑器 doc 提取非空顶层文本块。 */
export function snapshotParagraphs(doc: ProseMirrorNode): ParagraphSnapshot[] {
  const paragraphs: ParagraphSnapshot[] = []
  for (let index = 0; index < doc.childCount; index += 1) {
    const node = doc.child(index)
    if (!node.isTextblock) continue
    const text = node.textContent
    if (text.trim() === '') continue
    paragraphs.push({ index, text })
  }
  return paragraphs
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

/** 从编辑器 doc 直接构建分段方案（空文档返回 0 段方案）。 */
export function buildPlanFromDoc(doc: ProseMirrorNode): SegmentPlan {
  return buildSegmentPlan(snapshotParagraphs(doc))
}
