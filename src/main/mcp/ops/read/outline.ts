import {
  OUTLINE_VISIBLE_VOLUME_KINDS,
  getOutlineContent,
  getOutlineItem,
  getOutlineVolumeContent,
  listDeletedOutline,
  listOutlineItems,
  listOutlineVolumeContentRefs,
  listOutlineVolumes
} from '../../../database/outline'
import { getVolume } from '../../../database/volumes'
import type { OutlineReadOp } from '../../../../shared/mcp/ops/outline'
import { BridgeOpError } from '../../errors'
import { optionalPositiveInt, requireBookId, requireParams } from '../shared'
import type { OpHandler } from '../types'

function opReadOutline(params: unknown): unknown {
  const raw = requireParams(params)
  const bookId = requireBookId(raw)
  const itemId = optionalPositiveInt(raw.itemId, 'itemId')
  const volumeId = optionalPositiveInt(raw.volumeId, 'volumeId')

  if (itemId !== undefined && volumeId !== undefined) {
    throw new BridgeOpError('INVALID_PARAMS', 'itemId 与 volumeId 不能同时提供')
  }

  if (itemId !== undefined) {
    const item = getOutlineItem(itemId)
    if (!item || item.deletedAt !== null || item.bookId !== bookId) {
      throw new BridgeOpError('NOT_FOUND', '大纲条目不存在')
    }
    const content = getOutlineContent(itemId)
    if (!content) throw new BridgeOpError('NOT_FOUND', '大纲条目正文不存在')
    return content
  }

  if (volumeId !== undefined) {
    const volume = getVolume(volumeId)
    if (
      !volume ||
      volume.deletedAt !== null ||
      volume.bookId !== bookId ||
      !OUTLINE_VISIBLE_VOLUME_KINDS.includes(volume.kind)
    ) {
      throw new BridgeOpError('NOT_FOUND', '大纲卷不存在')
    }
    // 卷存在但无未删卷纲行时按数据层返回 null（工具描述已说明）。
    return getOutlineVolumeContent(volumeId)
  }

  return {
    volumes: listOutlineVolumes(bookId),
    items: listOutlineItems(bookId),
    volumeContentRefs: listOutlineVolumeContentRefs(bookId)
  }
}

function opListOutlineTrash(params: unknown): unknown {
  const bookId = requireBookId(requireParams(params))
  return listDeletedOutline(bookId)
}

/** outline 域只读操作处理表。 */
export const OUTLINE_READ_HANDLERS: Record<OutlineReadOp, OpHandler> = {
  read_outline: opReadOutline,
  list_outline_trash: opListOutlineTrash
}
