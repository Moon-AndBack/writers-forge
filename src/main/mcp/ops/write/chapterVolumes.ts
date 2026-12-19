import { reorderVolume } from '../../../database/chapters'
import { purgeAllDeleted, purgeVolume, restoreVolume } from '../../../database/chapterTrash'
import { invalidateChapterSearchCache } from '../../../database/chapterSearch'
import { createVolume, deleteVolume, getVolume, renameVolume } from '../../../database/volumes'
import { isCreateVolumeMcpInput, isOrderIndex } from '../../../validation/chapterInput'
import { BridgeOpError } from '../../errors'
import { requireBookExists, requireBookId, requireParams, requirePositiveInt } from '../shared'
import type { OpHandler } from '../types'

/** chapterVolumes 子模块写操作名联合（卷结构 + 卷回收站）。 */
export type ChapterVolumeWriteOp =
  | 'create_volume'
  | 'rename_volume'
  | 'delete_volume'
  | 'reorder_volume'
  | 'restore_chapter_volume'
  | 'purge_chapter_volume'
  | 'purge_all_deleted_chapters'

function opCreateVolume(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  const candidate: unknown = {
    ...(raw.kind !== undefined ? { kind: raw.kind } : {}),
    ...(raw.title !== undefined ? { title: raw.title } : {})
  }
  if (!isCreateVolumeMcpInput(candidate)) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      '创建卷参数非法（kind 须为 normal/custom/group；title 须为字符串；custom 卷须提供非空 title）'
    )
  }
  requireBookExists(bookId)
  const created = createVolume(bookId, candidate)
  invalidateChapterSearchCache()
  return created
}

function opRenameVolume(params: unknown): unknown {
  const raw = requireParams(params)
  const volumeId = requirePositiveInt(raw.volumeId, 'volumeId')
  if (typeof raw.title !== 'string') {
    throw new BridgeOpError('INVALID_PARAMS', '参数 title 须为字符串')
  }
  const volume = getVolume(volumeId)
  if (!volume || volume.deletedAt !== null) throw new BridgeOpError('NOT_FOUND', '卷不存在')
  if (volume.isUnfiled) throw new BridgeOpError('CONFLICT', '系统未分卷卷不允许改名')
  const updated = renameVolume(volumeId, raw.title)
  if (!updated) throw new BridgeOpError('CONFLICT', '无法重命名卷')
  invalidateChapterSearchCache()
  return updated
}

function opDeleteVolume(params: unknown): unknown {
  const raw = requireParams(params)
  const volumeId = requirePositiveInt(raw.volumeId, 'volumeId')
  const volume = getVolume(volumeId)
  if (!volume || volume.deletedAt !== null) {
    throw new BridgeOpError('NOT_FOUND', '卷不存在')
  }
  if (volume.isUnfiled) throw new BridgeOpError('CONFLICT', '系统未分卷卷不可删除')
  if (!deleteVolume(volumeId)) throw new BridgeOpError('CONFLICT', '无法删除卷')
  return { ok: true }
}

function opReorderVolume(params: unknown): unknown {
  const raw = requireParams(params)
  const volumeId = requirePositiveInt(raw.volumeId, 'volumeId')
  if (!isOrderIndex(raw.index)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 index 须为非负整数')
  }
  const volume = getVolume(volumeId)
  if (!volume || volume.deletedAt !== null) {
    throw new BridgeOpError('NOT_FOUND', '卷不存在')
  }
  if (volume.isUnfiled) throw new BridgeOpError('CONFLICT', '系统未分卷卷不可重排')
  if (!reorderVolume(volumeId, raw.index)) throw new BridgeOpError('CONFLICT', '无法重排卷')
  invalidateChapterSearchCache()
  return { ok: true }
}

function opRestoreChapterVolume(params: unknown): unknown {
  const raw = requireParams(params)
  const volumeId = requirePositiveInt(raw.volumeId, 'volumeId')
  const volume = getVolume(volumeId)
  if (!volume) throw new BridgeOpError('NOT_FOUND', '卷不存在')
  if (volume.isUnfiled) throw new BridgeOpError('CONFLICT', '系统未分卷卷不可还原')
  if (volume.deletedAt === null) throw new BridgeOpError('CONFLICT', '卷不在回收站中')
  if (!restoreVolume(volumeId)) throw new BridgeOpError('CONFLICT', '无法还原卷')
  invalidateChapterSearchCache()
  return { ok: true }
}

function opPurgeChapterVolume(params: unknown): unknown {
  const raw = requireParams(params)
  const volumeId = requirePositiveInt(raw.volumeId, 'volumeId')
  const volume = getVolume(volumeId)
  if (!volume) throw new BridgeOpError('NOT_FOUND', '卷不存在')
  if (volume.isUnfiled) throw new BridgeOpError('CONFLICT', '系统未分卷卷不可彻底删除')
  if (volume.deletedAt === null) throw new BridgeOpError('CONFLICT', '卷不在回收站中')
  if (!purgeVolume(volumeId)) throw new BridgeOpError('CONFLICT', '无法彻底删除卷')
  invalidateChapterSearchCache()
  return { ok: true }
}

function opPurgeAllDeletedChapters(params: unknown): unknown {
  const bookId = requireBookId(requireParams(params))
  requireBookExists(bookId)
  const counts = purgeAllDeleted(bookId)
  invalidateChapterSearchCache()
  return counts
}

/** chapterVolumes 子模块写操作处理表。 */
export const CHAPTER_VOLUME_WRITE_HANDLERS: Record<ChapterVolumeWriteOp, OpHandler> = {
  create_volume: opCreateVolume,
  rename_volume: opRenameVolume,
  delete_volume: opDeleteVolume,
  reorder_volume: opReorderVolume,
  restore_chapter_volume: opRestoreChapterVolume,
  purge_chapter_volume: opPurgeChapterVolume,
  purge_all_deleted_chapters: opPurgeAllDeletedChapters
}
