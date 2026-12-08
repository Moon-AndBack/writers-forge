/**
 * 悬停卡正文分段（HoverCard 专用小工具）。
 *
 * 拆出本文件的理由：`HoverCard.tsx` 已接近 500 行硬上限，纯函数外置后组件只留调用点。
 * 入参用最小结构而非 `EntityDetail`，避免与 `HoverCard.tsx` 形成循环引用。
 */

import { docJsonToParagraphs } from '../../../../../shared/richTextDoc'

/** 正文解析入参：只依赖卡片展示所需的两列正文。 */
export interface EntityCardBodySource {
  /** 纯文本摘要（`world_texts.body`，无段落边界）。 */
  body: string
  /** 富文本正文 JSON（`world_texts.body_json`，空串 = 尚未富文本化）。 */
  bodyJson: string
}

/**
 * 悬停卡正文上限：最多渲染 6 段 / 1200 字符，超出部分以省略号收尾。
 *
 * 悬停卡只是「扫一眼」的浮层，完整正文应进详情页；不设上限时长正文会把卡片撑得
 * 很高，并在悬停首帧承担不必要的排版成本（P0：悬停详情 18ms / 首帧 24ms）。
 */
export const HOVER_CARD_BODY_MAX_PARAGRAPHS = 6
export const HOVER_CARD_BODY_MAX_CHARS = 1_200

const ELLIPSIS = '…'

/**
 * 按段数 / 字符双上限截断：命中任一上限即停；仍有未渲染内容时给末段补省略号。
 *
 * 字符数按段落文本累计（不含渲染后的缩进 / 行距），只影响展示，不改动数据真源。
 */
function truncateParagraphs(paragraphs: string[]): string[] {
  const visible: string[] = []
  let remaining = HOVER_CARD_BODY_MAX_CHARS

  for (const paragraph of paragraphs) {
    if (remaining <= 0 || visible.length >= HOVER_CARD_BODY_MAX_PARAGRAPHS) break
    if (paragraph.length <= remaining) {
      visible.push(paragraph)
      remaining -= paragraph.length
      continue
    }
    visible.push(`${paragraph.slice(0, remaining)}${ELLIPSIS}`)
    remaining = 0
  }

  const last = visible[visible.length - 1]
  if (last !== undefined && !last.endsWith(ELLIPSIS) && visible.length < paragraphs.length) {
    visible[visible.length - 1] = `${last}${ELLIPSIS}`
  }
  return visible
}

/** 优先按 bodyJson 分段；未富文本化（空串 / 解析失败）时回退为单段 body。 */
export function resolveBodyParagraphs(detail: EntityCardBodySource): string[] {
  const paragraphs = docJsonToParagraphs(detail.bodyJson)
  if (paragraphs.length > 0) return truncateParagraphs(paragraphs)
  const fallback = detail.body.trim()
  return fallback === '' ? [] : truncateParagraphs([fallback])
}
