import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import {
  buildSegmentPlan,
  type ParagraphSnapshot
} from '../../../../../../../shared/ai/proofread/segment'
import type { SegmentPlan } from './types'

export { buildSegmentPlan }
export type { ParagraphSnapshot }

/**
 * 章节正文 → 分段快照（渲染层薄包装）。
 *
 * 分段计划核心逻辑（贪心装填 / 超长段落独占 / 5000 字目标）已迁至共享模块
 * `shared/ai/proofread/segment.ts`；本文件只负责从 ProseMirror doc 提取顶层文本块：
 * - 只取 doc 顶层文本块；空段（trim 后为空）跳过，但索引仍按 `doc.child(i)` 计算，
 *   保证 `paragraphIndex` 与编辑器位置一一对应；
 * - 本模块不读 React / 不发 IPC。
 */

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

/** 从编辑器 doc 直接构建分段方案（空文档返回 0 段方案）。 */
export function buildPlanFromDoc(doc: ProseMirrorNode): SegmentPlan {
  return buildSegmentPlan(snapshotParagraphs(doc))
}
