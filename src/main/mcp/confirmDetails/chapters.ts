import { listSkippedDoneChapterIds } from '../../services/chapterReplaceService'
import type { ChaptersWriteOp } from '../../../shared/mcp/ops/chapters'
import { clipText, formatNumber, isRecord, type ConfirmDetailBuilder } from './shared'

const VOLUME_KIND_LABELS: Record<string, string> = {
  normal: '正文卷（normal）',
  custom: '自定义卷（custom）',
  group: '分组容器（group）'
}

const PIN_LABELS: Record<string, string> = {
  top: '置顶（top）',
  bottom: '置底（bottom）'
}

function volumeKindLabel(value: unknown): string {
  if (value === undefined) return '正文卷（normal，默认）'
  if (typeof value === 'string' && VOLUME_KIND_LABELS[value]) return VOLUME_KIND_LABELS[value]
  return '非法值'
}

function pinLabel(value: unknown): string {
  if (typeof value === 'string' && PIN_LABELS[value]) return PIN_LABELS[value]
  return '非法值'
}

function chapterStatusLabel(value: unknown): string {
  if (value === 'done') return '定稿（done）'
  if (value === 'draft') return '草稿（draft）'
  return '草稿（默认）'
}

/** 查找 / 替换内容仅展示长度与截断预览（≤40 字符，压缩换行），绝不放入全文。 */
function pushReplacePreview(raw: Record<string, unknown>, lines: string[]): void {
  const query = typeof raw.query === 'string' ? raw.query : null
  const replacement = typeof raw.replacement === 'string' ? raw.replacement : null
  lines.push(
    `查找内容（${query === null ? '—' : query.length} 字符）：${clipText(raw.query, 40)}`,
    `替换为（${replacement === null ? '—' : replacement.length} 字符）：${clipText(raw.replacement, 40)}`
  )
}

/** 计算批量替换范围内将被跳过的定稿章数量；入参非法 / 查询失败降级返回 null。 */
function skippedDoneCount(raw: Record<string, unknown>): number | null {
  if (typeof raw.bookId !== 'string' || raw.bookId.trim() === '' || raw.bookId.length > 200) {
    return null
  }
  const scope = raw.scope
  if (scope !== 'book' && scope !== 'chapter') return null
  if (scope === 'chapter') {
    if (
      typeof raw.chapterId !== 'number' ||
      !Number.isInteger(raw.chapterId) ||
      raw.chapterId <= 0
    ) {
      return null
    }
  } else if (
    raw.chapterId !== undefined &&
    (typeof raw.chapterId !== 'number' || !Number.isInteger(raw.chapterId) || raw.chapterId <= 0)
  ) {
    return null
  }
  try {
    return listSkippedDoneChapterIds(
      raw.bookId,
      scope,
      scope === 'chapter' ? (raw.chapterId as number) : null
    ).length
  } catch {
    return null
  }
}

const buildCreateChapter: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    `卷 id：${formatNumber(raw.volumeId)}`,
    `标题：${raw.title === undefined ? '（自动命名）' : clipText(raw.title, 80)}`,
    `类型：${raw.isSpecial === true ? '特殊章' : '普通章'}`,
    `状态：${chapterStatusLabel(raw.status)}`
  )
  if (raw.isSpecial === true) {
    lines.push(`置顶 / 置底：${raw.pin === 'bottom' ? '置底（bottom）' : '置顶（top，默认）'}`)
  }
}

const buildRenameChapter: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(`章节 id：${formatNumber(raw.chapterId)}`, `新标题：${clipText(raw.title, 80)}`)
}

const buildSetChapterStatus: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `章节 id：${formatNumber(raw.chapterId)}`,
    `目标状态：${raw.status === 'done' ? '定稿' : '草稿'}`
  )
}

const buildWriteChapterContent: ConfirmDetailBuilder = (raw, lines) => {
  const paragraphs = Array.isArray(raw.paragraphs) ? raw.paragraphs : []
  let chars = 0
  let richParagraphs = 0
  let richChars = 0
  for (const item of paragraphs) {
    if (typeof item === 'string') {
      chars += item.length
      continue
    }
    if (!isRecord(item)) continue
    if (typeof item.text === 'string') chars += item.text.length
    if (typeof item.contentJson === 'string' && item.contentJson.trim() !== '') {
      richParagraphs += 1
      richChars += item.contentJson.length
    }
  }
  lines.push(
    `章节 id：${formatNumber(raw.chapterId)}`,
    `模式：${raw.mode === 'append' ? '追加' : '整章替换'}`,
    `新段落：${paragraphs.length} 段（约 ${chars} 字符）`,
    `富文本 JSON 段落：${richParagraphs} 段（JSON 共 ${richChars} 字符）`
  )
}

const buildCreateVolume: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    `卷类型：${volumeKindLabel(raw.kind)}`,
    `标题：${raw.title === undefined ? '（自动命名）' : clipText(raw.title, 80)}`
  )
}

const buildRenameVolume: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(`卷 id：${formatNumber(raw.volumeId)}`, `新标题：${clipText(raw.title, 80)}`)
}

const buildDeleteVolume: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `卷 id：${formatNumber(raw.volumeId)}`,
    '注意：软删除卷（进入回收站，可还原）；其下章节与大纲条目 / 卷纲行一并软删除'
  )
}

const buildReorderVolume: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `卷 id：${formatNumber(raw.volumeId)}`,
    `目标位置：${formatNumber(raw.index)}（同 kind 段内，0 起，越界自动收敛）`
  )
}

const buildSetChapterPin: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `章节 id：${formatNumber(raw.chapterId)}`,
    `置顶 / 置底：${pinLabel(raw.pin)}（仅特殊章）`
  )
}

const buildDeleteChapter: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `章节 id：${formatNumber(raw.chapterId)}`,
    '注意：软删除章节（进入回收站，可还原）；同组剩余章节自动重排'
  )
}

const buildReorderChapter: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `章节 id：${formatNumber(raw.chapterId)}`,
    `目标位置：${formatNumber(raw.index)}（同卷同 pin 段内，0 起，越界自动收敛）`
  )
}

const buildMoveChapter: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `章节 id：${formatNumber(raw.chapterId)}`,
    `目标卷 id：${formatNumber(raw.volumeId)}`,
    '说明：移至目标卷末尾，源 / 目标组重新排序'
  )
}

const buildRestoreChapter: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `章节 id：${formatNumber(raw.chapterId)}`,
    '说明：从回收站还原（原卷可用则回原卷末尾，否则回未分卷卷末尾）'
  )
}

const buildRestoreChapterVolume: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `卷 id：${formatNumber(raw.volumeId)}`,
    '说明：从回收站还原卷及其下章节与大纲条目，并失效章节搜索缓存'
  )
}

const buildPurgeChapter: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `章节 id：${formatNumber(raw.chapterId)}`,
    '注意：物理彻底删除回收站中的章节及其段落，不可恢复'
  )
}

const buildPurgeChapterVolume: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `卷 id：${formatNumber(raw.volumeId)}`,
    '注意：物理彻底删除回收站中的卷及其下章节 / 段落 / 大纲条目，不可恢复'
  )
}

const buildPurgeAllDeletedChapters: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    '注意：清空该书章节回收站（物理彻底删除全部回收站卷 / 章及段落），不可恢复'
  )
}

const buildReplaceChapterText: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    `章节 id：${formatNumber(raw.chapterId)}`,
    `段落 idx：${formatNumber(raw.paragraphIdx)}`,
    `区间：[${formatNumber(raw.start)}, ${formatNumber(raw.end)})`
  )
  pushReplacePreview(raw, lines)
  lines.push('注意：将直接改写章节正文；过期命中返回 replaced:0，定稿章拒绝修改')
}

const buildReplaceTextInChapters: ConfirmDetailBuilder = (raw, lines) => {
  const scope = raw.scope === 'chapter' ? '仅指定章节' : raw.scope === 'book' ? '全书' : '非法值'
  const skipped = skippedDoneCount(raw)
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    `范围：${scope}${raw.scope === 'chapter' ? `（章节 id：${formatNumber(raw.chapterId)}）` : ''}`
  )
  pushReplacePreview(raw, lines)
  lines.push(
    `注意：批量替换正文，同步单事务，可能耗时，不可恢复；跳过定稿章 ${formatNumber(skipped)} 个`
  )
}

/** chapters 域写操作确认摘要构建表。 */
export const CHAPTERS_CONFIRM_DETAIL_BUILDERS: Record<ChaptersWriteOp, ConfirmDetailBuilder> = {
  create_chapter: buildCreateChapter,
  rename_chapter: buildRenameChapter,
  set_chapter_status: buildSetChapterStatus,
  write_chapter_content: buildWriteChapterContent,
  create_volume: buildCreateVolume,
  rename_volume: buildRenameVolume,
  delete_volume: buildDeleteVolume,
  reorder_volume: buildReorderVolume,
  set_chapter_pin: buildSetChapterPin,
  delete_chapter: buildDeleteChapter,
  reorder_chapter: buildReorderChapter,
  move_chapter: buildMoveChapter,
  restore_chapter: buildRestoreChapter,
  restore_chapter_volume: buildRestoreChapterVolume,
  purge_chapter: buildPurgeChapter,
  purge_chapter_volume: buildPurgeChapterVolume,
  purge_all_deleted_chapters: buildPurgeAllDeletedChapters,
  replace_chapter_text: buildReplaceChapterText,
  replace_text_in_chapters: buildReplaceTextInChapters
}
