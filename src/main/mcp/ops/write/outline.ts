import {
  OUTLINE_VISIBLE_VOLUME_KINDS,
  createOutlineItem,
  deleteOutlineItem,
  getOutlineItem,
  moveOutlineItem,
  purgeAllDeletedOutline,
  purgeOutlineItem,
  purgeOutlineVolume,
  renameOutlineItem,
  reorderOutlineItem,
  restoreOutlineItem,
  restoreOutlineVolume
} from '../../../database/outline'
import { getVolume } from '../../../database/volumes'
import {
  saveOutlineContentForMcp,
  type SaveOutlineContentForMcpInput
} from '../../../services/outlineContentService'
import { isOrderIndex, isPositiveInt } from '../../../validation/chapterInput'
import { MAX_DOC_CHARS, RICH_TEXT_JSON_MAX_CHARS } from '../../../../shared/wordCount'
import type { OutlineWriteOp } from '../../../../shared/mcp/ops/outline'
import { BridgeOpError } from '../../errors'
import { requireBookExists, requireBookId, requireParams, requirePositiveInt } from '../shared'
import type { OpHandler } from '../types'

/** 读取未软删大纲条目（含卷纲行；需要区分 scope 的调用方另行判断）。 */
function requireLiveOutlineItem(itemId: number): NonNullable<ReturnType<typeof getOutlineItem>> {
  const item = getOutlineItem(itemId)
  if (!item || item.deletedAt !== null) {
    throw new BridgeOpError('NOT_FOUND', '大纲条目不存在或已删除')
  }
  return item
}

function opCreateOutlineItem(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  const volumeId = raw.volumeId
  if (volumeId !== null && !isPositiveInt(volumeId)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 volumeId 须为正整数或 null')
  }
  if (raw.title !== undefined && typeof raw.title !== 'string') {
    throw new BridgeOpError('INVALID_PARAMS', '参数 title 须为字符串')
  }
  requireBookExists(bookId)
  if (volumeId !== null) {
    const volume = getVolume(volumeId)
    if (!volume || volume.deletedAt !== null || volume.bookId !== bookId) {
      throw new BridgeOpError('NOT_FOUND', '目标卷不存在')
    }
    if (!OUTLINE_VISIBLE_VOLUME_KINDS.includes(volume.kind)) {
      throw new BridgeOpError('INVALID_PARAMS', '目标卷类型不允许挂大纲条目（仅 normal / group）')
    }
  }
  return createOutlineItem(bookId, volumeId, raw.title)
}

function opRenameOutlineItem(params: unknown): unknown {
  const raw = requireParams(params)
  const itemId = requirePositiveInt(raw.itemId, 'itemId')
  if (typeof raw.title !== 'string') {
    throw new BridgeOpError('INVALID_PARAMS', '参数 title 须为字符串')
  }
  requireLiveOutlineItem(itemId)
  const updated = renameOutlineItem(itemId, raw.title)
  if (!updated) throw new BridgeOpError('NOT_FOUND', '大纲条目不存在或已删除')
  return updated
}

function opDeleteOutlineItem(params: unknown): unknown {
  const itemId = requirePositiveInt(requireParams(params).itemId, 'itemId')
  const item = getOutlineItem(itemId)
  if (!item) throw new BridgeOpError('NOT_FOUND', '大纲条目不存在')
  if (item.scope !== 'entry') {
    throw new BridgeOpError('CONFLICT', '卷纲行不支持经条目接口删除（随所属卷删除）')
  }
  if (item.deletedAt !== null) throw new BridgeOpError('CONFLICT', '条目已在回收站中')
  if (!deleteOutlineItem(itemId)) throw new BridgeOpError('CONFLICT', '无法删除条目')
  return { ok: true }
}

function opReorderOutlineItem(params: unknown): unknown {
  const raw = requireParams(params)
  const itemId = requirePositiveInt(raw.itemId, 'itemId')
  if (!isOrderIndex(raw.index)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 index 须为非负整数')
  }
  const item = requireLiveOutlineItem(itemId)
  if (item.scope !== 'entry') throw new BridgeOpError('CONFLICT', '卷纲行不支持重排')
  if (!reorderOutlineItem(itemId, raw.index)) {
    throw new BridgeOpError('CONFLICT', '无法重排条目')
  }
  return { ok: true }
}

function opMoveOutlineItem(params: unknown): unknown {
  const raw = requireParams(params)
  const itemId = requirePositiveInt(raw.itemId, 'itemId')
  const volumeId = requirePositiveInt(raw.volumeId, 'volumeId')
  const item = requireLiveOutlineItem(itemId)
  if (item.scope !== 'entry') throw new BridgeOpError('CONFLICT', '卷纲行不支持移动')
  const target = getVolume(volumeId)
  if (!target || target.deletedAt !== null || target.bookId !== item.bookId) {
    throw new BridgeOpError('NOT_FOUND', '目标卷不存在')
  }
  if (!OUTLINE_VISIBLE_VOLUME_KINDS.includes(target.kind)) {
    throw new BridgeOpError('CONFLICT', '目标卷不是大纲可见卷（仅 normal / group）')
  }
  if (!moveOutlineItem(itemId, volumeId)) {
    throw new BridgeOpError('CONFLICT', '无法移动条目')
  }
  return { ok: true }
}

function opSaveOutlineContent(params: unknown): unknown {
  const raw = requireParams(params)
  const itemId = requirePositiveInt(raw.itemId, 'itemId')
  const hasContentJson = raw.contentJson !== undefined
  const hasText = raw.text !== undefined
  if (hasContentJson === hasText) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      'contentJson 与 text 须二选一（至少提供其一，不可同时提供）'
    )
  }

  let input: SaveOutlineContentForMcpInput
  if (hasContentJson) {
    const contentJson = raw.contentJson
    if (contentJson !== null && typeof contentJson !== 'string') {
      throw new BridgeOpError('INVALID_PARAMS', '参数 contentJson 须为字符串或 null')
    }
    input = { itemId, contentJson }
  } else {
    const text = raw.text
    if (typeof text !== 'string') {
      throw new BridgeOpError('INVALID_PARAMS', '参数 text 须为字符串')
    }
    input = { itemId, text }
  }

  const result = saveOutlineContentForMcp(input)
  if (!result.ok) {
    if (result.reason === 'not_found') {
      throw new BridgeOpError('NOT_FOUND', '大纲条目不存在或已删除')
    }
    if (result.reason === 'limit_exceeded') {
      throw new BridgeOpError(
        'INVALID_PARAMS',
        `正文超出上限（富文本 JSON ≤ ${RICH_TEXT_JSON_MAX_CHARS} 字符，有效字数 ≤ ${MAX_DOC_CHARS}）`
      )
    }
    throw new BridgeOpError('INVALID_PARAMS', '大纲正文格式非法（须为块级富文本文档 JSON）')
  }
  return { ok: true }
}

function opRestoreOutlineItem(params: unknown): unknown {
  const itemId = requirePositiveInt(requireParams(params).itemId, 'itemId')
  const item = getOutlineItem(itemId)
  if (!item) throw new BridgeOpError('NOT_FOUND', '大纲条目不存在')
  if (item.scope !== 'entry') {
    throw new BridgeOpError('CONFLICT', '仅普通条目支持还原（卷纲行随所属卷还原）')
  }
  if (item.deletedAt === null) throw new BridgeOpError('CONFLICT', '条目不在回收站中')
  if (!restoreOutlineItem(itemId)) {
    throw new BridgeOpError('CONFLICT', '无法还原条目（父卷不存在、已删除或不可见）')
  }
  return { ok: true }
}

function opRestoreOutlineVolume(params: unknown): unknown {
  const volumeId = requirePositiveInt(requireParams(params).volumeId, 'volumeId')
  const volume = getVolume(volumeId)
  if (!volume) throw new BridgeOpError('NOT_FOUND', '卷不存在')
  if (!OUTLINE_VISIBLE_VOLUME_KINDS.includes(volume.kind)) {
    throw new BridgeOpError('CONFLICT', '仅大纲可见卷（normal / group）支持经大纲回收站还原')
  }
  if (volume.deletedAt === null) throw new BridgeOpError('CONFLICT', '卷不在回收站中')
  if (!restoreOutlineVolume(volumeId)) throw new BridgeOpError('CONFLICT', '无法还原卷')
  return { ok: true }
}

function opPurgeOutlineItem(params: unknown): unknown {
  const itemId = requirePositiveInt(requireParams(params).itemId, 'itemId')
  const item = getOutlineItem(itemId)
  if (!item) throw new BridgeOpError('NOT_FOUND', '大纲条目不存在')
  if (item.scope !== 'entry') {
    throw new BridgeOpError('CONFLICT', '仅普通条目支持彻底删除（卷纲行随所属卷彻底删除）')
  }
  if (item.deletedAt === null) throw new BridgeOpError('CONFLICT', '条目不在回收站中')
  if (!purgeOutlineItem(itemId)) throw new BridgeOpError('CONFLICT', '无法彻底删除条目')
  return { ok: true }
}

function opPurgeOutlineVolume(params: unknown): unknown {
  const volumeId = requirePositiveInt(requireParams(params).volumeId, 'volumeId')
  const volume = getVolume(volumeId)
  if (!volume) throw new BridgeOpError('NOT_FOUND', '卷不存在')
  if (!OUTLINE_VISIBLE_VOLUME_KINDS.includes(volume.kind)) {
    throw new BridgeOpError('CONFLICT', '仅大纲可见卷（normal / group）支持经大纲回收站彻底删除')
  }
  if (volume.deletedAt === null) throw new BridgeOpError('CONFLICT', '卷不在回收站中')
  if (!purgeOutlineVolume(volumeId)) throw new BridgeOpError('CONFLICT', '无法彻底删除卷')
  return { ok: true }
}

function opPurgeAllDeletedOutline(params: unknown): unknown {
  const bookId = requireBookId(requireParams(params))
  requireBookExists(bookId)
  return purgeAllDeletedOutline(bookId)
}

/** outline 域写操作处理表。 */
export const OUTLINE_WRITE_HANDLERS: Record<OutlineWriteOp, OpHandler> = {
  create_outline_item: opCreateOutlineItem,
  rename_outline_item: opRenameOutlineItem,
  delete_outline_item: opDeleteOutlineItem,
  reorder_outline_item: opReorderOutlineItem,
  move_outline_item: opMoveOutlineItem,
  save_outline_content: opSaveOutlineContent,
  restore_outline_item: opRestoreOutlineItem,
  restore_outline_volume: opRestoreOutlineVolume,
  purge_outline_item: opPurgeOutlineItem,
  purge_outline_volume: opPurgeOutlineVolume,
  purge_all_deleted_outline: opPurgeAllDeletedOutline
}
