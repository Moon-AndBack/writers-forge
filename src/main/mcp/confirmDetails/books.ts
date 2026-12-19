import { getBook } from '../../database/books'
import { bookChapterStats } from '../../database/chapters'
import { listVolumes } from '../../database/volumes'
import { MAX_BOOK_ID_CHARS } from '../../validation/bookInput'
import { estimateBase64DecodedBytes } from '../../validation/base64Input'
import { COVER_COLORS } from '../../../shared/coverColors'
import { GUIDE_BOOK_ID } from '../../../shared/guideBook'
import type { BooksWriteOp } from '../../../shared/mcp/ops/books'
import {
  clipText,
  formatCount,
  formatLength,
  formatNumber,
  isRecord,
  type ConfirmDetailBuilder
} from './shared'

const STATUS_LABELS: Record<string, string> = {
  writing: '连载中（writing）',
  done: '已完结（done）',
  draft: '草稿（draft）',
  paused: '暂停（paused）',
  dropped: '太监（dropped）',
  revising: '修订中（revising）'
}

const CHANNEL_LABELS: Record<string, string> = {
  male: '男频（male）',
  female: '女频（female）',
  publish: '出版（publish）'
}

const LENGTH_LABELS: Record<string, string> = {
  long: '长篇（long）',
  medium: '中篇（medium）',
  short: '短篇（short）'
}

/** 仅信任可查询长度的 bookId（与主进程校验上限对齐，避免确认摘要对异常入参查库）。 */
function queryableBookId(raw: Record<string, unknown>): string | null {
  return typeof raw.bookId === 'string' &&
    raw.bookId.trim() !== '' &&
    raw.bookId.length <= MAX_BOOK_ID_CHARS
    ? raw.bookId
    : null
}

/** 查询书名用于摘要；不存在或异常时降级（仅展示 id）。 */
function lookupBookTitle(bookId: string): string | null {
  try {
    const book = getBook(bookId)
    return book ? book.title : null
  } catch {
    return null
  }
}

/** 追加「书籍：书名（id：…）」摘要行（查询失败降级为 id，不阻断确认流程）。 */
function pushBookLine(
  raw: Record<string, unknown>,
  lines: string[],
  preferredTitle?: unknown
): void {
  const bookId = queryableBookId(raw)
  const idText = clipText(raw.bookId, 80)
  const rawTitle =
    typeof preferredTitle === 'string' && preferredTitle.trim() !== ''
      ? preferredTitle
      : bookId !== null
        ? lookupBookTitle(bookId)
        : null
  const titleText = rawTitle !== null ? clipText(rawTitle, 80) : '—'
  lines.push(`书籍：${titleText}（id：${idText}）`)
}

/** 与 `database/images.ts` 白名单对齐的确认摘要 mime 展示（只展示枚举，不展示任意字符串）。 */
const COVER_MIME_VALUES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const
const THUMB_MIME_VALUES = ['image/webp', 'image/png'] as const

function mimeLabel(value: unknown, allowed: readonly string[]): string {
  return typeof value === 'string' && allowed.includes(value) ? value : '非法值'
}

function coverColorLabel(value: unknown): string {
  return typeof value === 'string' && COVER_COLORS.some((option) => option.key === value)
    ? value
    : '未设置（默认）'
}

function statusLabel(value: unknown): string {
  return typeof value === 'string' && STATUS_LABELS[value] ? STATUS_LABELS[value] : '非法值'
}

function channelLabel(value: unknown): string {
  if (value === undefined || value === null) return '未设置'
  return typeof value === 'string' && CHANNEL_LABELS[value] ? CHANNEL_LABELS[value] : '非法值'
}

function lengthLabel(value: unknown): string {
  if (value === undefined || value === null) return '未设置'
  return typeof value === 'string' && LENGTH_LABELS[value] ? LENGTH_LABELS[value] : '非法值'
}

const buildCreateBook: ConfirmDetailBuilder = (raw, lines) => {
  const coverCharSummary =
    typeof raw.coverChar === 'string' && raw.coverChar.length > 0
      ? `有（${raw.coverChar.length} 字符）`
      : '未设置（默认书名首字）'
  const categoriesSummary = Array.isArray(raw.categories) ? `${raw.categories.length} 项` : '0 项'
  lines.push(
    `标题：${clipText(raw.title, 80)}`,
    `简介：${formatLength(raw.intro)}`,
    `状态：${raw.status === undefined ? 'writing（默认）' : statusLabel(raw.status)}`,
    `频道：${channelLabel(raw.channel)}`,
    `篇幅：${lengthLabel(raw.lengthType)}`,
    `分类：${categoriesSummary}`,
    `封面文字：${coverCharSummary}`,
    `封面色：${raw.coverColor === undefined ? '未设置（默认）' : coverColorLabel(raw.coverColor)}`
  )
}

const buildUpdateBook: ConfirmDetailBuilder = (raw, lines) => {
  pushBookLine(raw, lines, raw.title)
  const changed: string[] = []
  if (raw.title !== undefined) changed.push(`标题（${formatLength(raw.title)}）`)
  if (raw.intro !== undefined) changed.push(`简介（${formatLength(raw.intro)}）`)
  if (raw.categories !== undefined) changed.push(`分类（${formatCount(raw.categories)}）`)
  if (raw.status !== undefined) changed.push(`状态（${statusLabel(raw.status)}）`)
  if (raw.channel !== undefined) {
    changed.push(`频道（${raw.channel === null ? '清空' : channelLabel(raw.channel)}）`)
  }
  if (raw.lengthType !== undefined) {
    changed.push(`篇幅（${raw.lengthType === null ? '清空' : lengthLabel(raw.lengthType)}）`)
  }
  if (raw.coverChar !== undefined) changed.push(`封面文字（${formatLength(raw.coverChar)}）`)
  if (raw.coverColor !== undefined) changed.push(`封面色（${coverColorLabel(raw.coverColor)}）`)
  lines.push(`变更字段：${changed.length > 0 ? changed.join('、') : '—'}`)
}

const buildDeleteBook: ConfirmDetailBuilder = (raw, lines) => {
  pushBookLine(raw, lines)
  if (raw.bookId === GUIDE_BOOK_ID) {
    lines.push("教学书：是（教学书「Writer's Forge · 使用指南」）")
  }
  let volumes: number | null = null
  let chapters: number | null = null
  let words: number | null = null
  const bookId = queryableBookId(raw)
  if (bookId !== null) {
    try {
      const stats = bookChapterStats(bookId)
      chapters = stats.chapters
      words = stats.words
    } catch {
      // 摘要统计查询失败降级显示 —，不阻断删除确认流程。
    }
    try {
      volumes = listVolumes(bookId).length
    } catch {
      // 摘要统计查询失败降级显示 —，不阻断删除确认流程。
    }
  }
  lines.push(
    `卷数：${formatNumber(volumes)}`,
    `章数：${formatNumber(chapters)}`,
    `字数：${formatNumber(words)}`,
    '注意：删除后不可恢复（书籍及其章节、卷、大纲、剧情、设定、伏笔、灵感、图片与封面一并删除），建议先备份'
  )
}

const buildRestoreGuideBook: ConfirmDetailBuilder = (_raw, lines) => {
  lines.push(
    "操作：恢复教学书「Writer's Forge · 使用指南」",
    '说明：若教学书已存在则不会覆盖恢复；否则将重建教学书数据（幂等）'
  )
}

const buildSetBookCover: ConfirmDetailBuilder = (raw, lines) => {
  pushBookLine(raw, lines)
  lines.push(
    `MIME：${mimeLabel(raw.mime, COVER_MIME_VALUES)}`,
    `封面大小：${formatNumber(estimateBase64DecodedBytes(raw.dataBase64))} 字节`
  )
  if (isRecord(raw.thumb)) {
    lines.push(
      `缩略图：${mimeLabel(raw.thumb.mime, THUMB_MIME_VALUES)}（${formatNumber(
        estimateBase64DecodedBytes(raw.thumb.dataBase64)
      )} 字节）`
    )
  } else {
    lines.push('缩略图：未提供（将清除旧缩略图）')
  }
}

const buildSetBookCoverThumb: ConfirmDetailBuilder = (raw, lines) => {
  pushBookLine(raw, lines)
  lines.push(
    `MIME：${mimeLabel(raw.mime, THUMB_MIME_VALUES)}`,
    `缩略图大小：${formatNumber(estimateBase64DecodedBytes(raw.dataBase64))} 字节`,
    '说明：主进程不生成缩略图（调用方须提供 webp / png 缩略图）；已有缩略图不会被覆盖'
  )
}

const buildDeleteBookCover: ConfirmDetailBuilder = (raw, lines) => {
  pushBookLine(raw, lines)
  lines.push('操作：永久删除封面与缩略图（不可恢复）')
}

/** books 域写操作确认摘要构建表。 */
export const BOOKS_CONFIRM_DETAIL_BUILDERS: Record<BooksWriteOp, ConfirmDetailBuilder> = {
  create_book: buildCreateBook,
  update_book: buildUpdateBook,
  delete_book: buildDeleteBook,
  restore_guide_book: buildRestoreGuideBook,
  set_book_cover: buildSetBookCover,
  set_book_cover_thumb: buildSetBookCoverThumb,
  delete_book_cover: buildDeleteBookCover
}
