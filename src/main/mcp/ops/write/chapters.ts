import {
  createChapter,
  deleteChapter,
  getChapter,
  moveChapter,
  renameChapter,
  reorderChapter,
  setChapterPin,
  setChapterStatus
} from '../../../database/chapters'
import { purgeChapter, restoreChapter } from '../../../database/chapterTrash'
import { getParagraphs, type ParagraphInput } from '../../../database/paragraphs'
import { getVolume } from '../../../database/volumes'
import { invalidateChapterSearchCache } from '../../../database/chapterSearch'
import { saveChapterContent } from '../../../services/chapterContentService'
import {
  isChapterPin,
  isChapterStatus,
  isCreateChapterInput,
  isOrderIndex,
  isRenameChapterPatch,
  mapCreateChapterInput,
  normalizeChapterParagraphs
} from '../../../validation/chapterInput'
import { MAX_DOC_CHARS } from '../../../../shared/wordCount'
import type { ChaptersWriteOp } from '../../../../shared/mcp/ops/chapters'
import { BridgeOpError } from '../../errors'
import {
  requireBookExists,
  requireBookId,
  requireLiveChapter,
  requireParams,
  requirePositiveInt
} from '../shared'
import type { OpHandler } from '../types'
import { CHAPTER_REPLACE_WRITE_HANDLERS, type ChapterReplaceWriteOp } from './chapterReplace'
import { CHAPTER_VOLUME_WRITE_HANDLERS, type ChapterVolumeWriteOp } from './chapterVolumes'

/** 数据层章节写业务错误 → 协议错误码（固定安全文案，不外泄原始异常）。 */
function rethrowChapterWriteError(scope: 'createChapter' | 'renameChapter', error: unknown): never {
  if (error instanceof Error && error.message.startsWith(`${scope}:`)) {
    if (scope === 'createChapter' && error.message.includes('卷不存在')) {
      throw new BridgeOpError('NOT_FOUND', '卷不存在')
    }
    throw new BridgeOpError(
      'INVALID_PARAMS',
      scope === 'createChapter'
        ? '无法在该卷创建章节（卷类型不允许或卷内章节数量已达上限）'
        : '无法重命名章节（特殊章须保留前段与名段）'
    )
  }
  throw error
}

function opCreateChapter(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  const candidate = {
    volumeId: raw.volumeId,
    title: raw.title,
    status: raw.status,
    isSpecial: raw.isSpecial,
    specialPrefix: raw.specialPrefix,
    pin: raw.pin
  }
  if (!isCreateChapterInput(candidate)) {
    throw new BridgeOpError('INVALID_PARAMS', '创建章节参数非法')
  }
  requireBookExists(bookId)
  let created
  try {
    created = createChapter(bookId, mapCreateChapterInput(candidate))
  } catch (error) {
    rethrowChapterWriteError('createChapter', error)
  }
  invalidateChapterSearchCache()
  return created
}

function opRenameChapter(params: unknown): unknown {
  const raw = requireParams(params)
  const chapterId = requirePositiveInt(raw.chapterId, 'chapterId')
  const candidate = {
    title: raw.title,
    ...(raw.specialPrefix !== undefined ? { specialPrefix: raw.specialPrefix } : {})
  }
  if (!isRenameChapterPatch(candidate)) {
    throw new BridgeOpError('INVALID_PARAMS', '重命名章节参数非法')
  }
  requireLiveChapter(chapterId)
  let updated
  try {
    updated = renameChapter(chapterId, candidate)
  } catch (error) {
    rethrowChapterWriteError('renameChapter', error)
  }
  if (!updated) throw new BridgeOpError('NOT_FOUND', '章节不存在')
  invalidateChapterSearchCache()
  return updated
}

function opSetChapterStatus(params: unknown): unknown {
  const raw = requireParams(params)
  const chapterId = requirePositiveInt(raw.chapterId, 'chapterId')
  if (!isChapterStatus(raw.status)) {
    throw new BridgeOpError('INVALID_PARAMS', "参数 status 须为 'draft' 或 'done'")
  }
  requireLiveChapter(chapterId)
  const updated = setChapterStatus(chapterId, raw.status)
  if (!updated) throw new BridgeOpError('NOT_FOUND', '章节不存在')
  invalidateChapterSearchCache()
  return updated
}

function opWriteChapterContent(params: unknown): unknown {
  const raw = requireParams(params)
  const chapterId = requirePositiveInt(raw.chapterId, 'chapterId')
  if (raw.mode !== 'replace' && raw.mode !== 'append') {
    throw new BridgeOpError('INVALID_PARAMS', "参数 mode 须为 'replace' 或 'append'")
  }
  const newParagraphs = normalizeChapterParagraphs(raw.paragraphs)
  if (!newParagraphs) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      '参数 paragraphs 须为字符串数组或 { text, contentJson? } 对象数组（contentJson 须为合法 JSON 且不超上限）'
    )
  }
  const chapter = requireLiveChapter(chapterId)
  if (chapter.status === 'done') {
    throw new BridgeOpError('CHAPTER_DONE', '章节已定稿，不能通过 MCP 修改正文')
  }

  let target: ParagraphInput[]
  if (raw.mode === 'replace') {
    target = newParagraphs
  } else {
    const existing = getParagraphs(chapterId)
      .slice()
      .sort((a, b) => a.idx - b.idx)
      .map((row) => ({ text: row.text, contentJson: row.contentJson }))
    target = [...existing, ...newParagraphs]
  }

  const result = saveChapterContent(chapterId, target)
  if (!result.ok) {
    if (result.reason === 'invalid_params') {
      throw new BridgeOpError('INVALID_PARAMS', '正文参数非法')
    }
    if (result.reason === 'limit_exceeded') {
      throw new BridgeOpError('INVALID_PARAMS', `正文超出单篇上限 ${MAX_DOC_CHARS} 字`)
    }
    throw result.error ?? new Error('saveChapterContent failed')
  }
  return {
    ok: true,
    count: result.count,
    wordCount: result.wordCount,
    delta: result.delta
  }
}

function opSetChapterPin(params: unknown): unknown {
  const raw = requireParams(params)
  const chapterId = requirePositiveInt(raw.chapterId, 'chapterId')
  if (!isChapterPin(raw.pin)) {
    throw new BridgeOpError('INVALID_PARAMS', "参数 pin 须为 'top' 或 'bottom'")
  }
  const chapter = getChapter(chapterId)
  if (!chapter || chapter.deletedAt !== null) {
    throw new BridgeOpError('NOT_FOUND', '章节不存在')
  }
  if (chapter.kind !== 'special') {
    throw new BridgeOpError('CONFLICT', '仅特殊章可设置置顶 / 置底')
  }
  const updated = setChapterPin(chapterId, raw.pin)
  if (!updated) throw new BridgeOpError('CONFLICT', '无法设置章节置顶 / 置底')
  invalidateChapterSearchCache()
  return updated
}

function opDeleteChapter(params: unknown): unknown {
  const raw = requireParams(params)
  const chapterId = requirePositiveInt(raw.chapterId, 'chapterId')
  const chapter = getChapter(chapterId)
  if (!chapter) throw new BridgeOpError('NOT_FOUND', '章节不存在')
  if (chapter.deletedAt !== null) throw new BridgeOpError('CONFLICT', '章节已在回收站中')
  if (!deleteChapter(chapterId)) throw new BridgeOpError('CONFLICT', '无法删除章节')
  invalidateChapterSearchCache()
  return { ok: true }
}

function opReorderChapter(params: unknown): unknown {
  const raw = requireParams(params)
  const chapterId = requirePositiveInt(raw.chapterId, 'chapterId')
  if (!isOrderIndex(raw.index)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 index 须为非负整数')
  }
  const chapter = getChapter(chapterId)
  if (!chapter || chapter.deletedAt !== null) {
    throw new BridgeOpError('NOT_FOUND', '章节不存在')
  }
  if (!reorderChapter(chapterId, raw.index)) {
    throw new BridgeOpError('CONFLICT', '无法重排章节')
  }
  invalidateChapterSearchCache()
  return { ok: true }
}

function opMoveChapter(params: unknown): unknown {
  const raw = requireParams(params)
  const chapterId = requirePositiveInt(raw.chapterId, 'chapterId')
  const volumeId = requirePositiveInt(raw.volumeId, 'volumeId')
  const chapter = getChapter(chapterId)
  if (!chapter || chapter.deletedAt !== null) {
    throw new BridgeOpError('NOT_FOUND', '章节不存在')
  }
  const target = getVolume(volumeId)
  if (!target || target.deletedAt !== null || target.bookId !== chapter.bookId) {
    throw new BridgeOpError('NOT_FOUND', '目标卷不存在')
  }
  if (target.kind === 'group') {
    throw new BridgeOpError('CONFLICT', '分组容器卷不允许挂章节')
  }
  if (chapter.kind === 'special' && target.kind === 'custom' && !target.isUnfiled) {
    throw new BridgeOpError('CONFLICT', '特殊章不可移入自定义卷')
  }
  if (!moveChapter(chapterId, volumeId)) {
    throw new BridgeOpError('CONFLICT', '无法移动章节')
  }
  invalidateChapterSearchCache()
  return { ok: true }
}

function opRestoreChapter(params: unknown): unknown {
  const raw = requireParams(params)
  const chapterId = requirePositiveInt(raw.chapterId, 'chapterId')
  const chapter = getChapter(chapterId)
  if (!chapter) throw new BridgeOpError('NOT_FOUND', '章节不存在')
  if (chapter.deletedAt === null) throw new BridgeOpError('CONFLICT', '章节不在回收站中')
  if (!restoreChapter(chapterId)) throw new BridgeOpError('CONFLICT', '无法还原章节')
  invalidateChapterSearchCache()
  return { ok: true }
}

function opPurgeChapter(params: unknown): unknown {
  const raw = requireParams(params)
  const chapterId = requirePositiveInt(raw.chapterId, 'chapterId')
  const chapter = getChapter(chapterId)
  if (!chapter) throw new BridgeOpError('NOT_FOUND', '章节不存在')
  if (chapter.deletedAt === null) throw new BridgeOpError('CONFLICT', '章节不在回收站中')
  if (!purgeChapter(chapterId)) throw new BridgeOpError('CONFLICT', '无法彻底删除章节')
  invalidateChapterSearchCache()
  return { ok: true }
}

type ChapterCoreWriteOp = Exclude<ChaptersWriteOp, ChapterVolumeWriteOp | ChapterReplaceWriteOp>

const CHAPTER_CORE_WRITE_HANDLERS: Record<ChapterCoreWriteOp, OpHandler> = {
  create_chapter: opCreateChapter,
  rename_chapter: opRenameChapter,
  set_chapter_status: opSetChapterStatus,
  write_chapter_content: opWriteChapterContent,
  set_chapter_pin: opSetChapterPin,
  delete_chapter: opDeleteChapter,
  reorder_chapter: opReorderChapter,
  move_chapter: opMoveChapter,
  restore_chapter: opRestoreChapter,
  purge_chapter: opPurgeChapter
}

/** chapters 域写操作处理表（章节核心 + 卷结构 + 替换子模块自动合并）。 */
export const CHAPTERS_WRITE_HANDLERS: Record<ChaptersWriteOp, OpHandler> = {
  ...CHAPTER_CORE_WRITE_HANDLERS,
  ...CHAPTER_VOLUME_WRITE_HANDLERS,
  ...CHAPTER_REPLACE_WRITE_HANDLERS
}
