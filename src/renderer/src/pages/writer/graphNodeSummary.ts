/**
 * 关系图节点卡摘要：取正文首个非空段落 / 行，压平空白并截断到固定字数。
 *
 * 人物关系图（`DossierRow.body`）与全书关系大图（`WorldEntityRow.body`）共用同一口径，
 * 避免两处各自 split / trim 导致截取长度漂移。纯函数，无 React / IPC / DOM。
 */

/** 摘要数据上限（含省略号前的主体）；卡面再按单行 CSS 省略。 */
const SUMMARY_MAX_CHARS = 72

export function graphNodeSummary(body: string): string {
  for (const rawLine of body.split('\n')) {
    const line = rawLine.replace(/\s+/g, ' ').trim()
    if (line === '') continue
    const chars = Array.from(line)
    return chars.length > SUMMARY_MAX_CHARS
      ? `${chars.slice(0, SUMMARY_MAX_CHARS).join('')}…`
      : line
  }
  return ''
}
