import type { OutlineWriteOp } from '../../../shared/mcp/ops/outline'
import { clipText, formatLength, formatNumber, type ConfirmDetailBuilder } from './shared'

/** 挂载目标描述：null = 独立条目（置顶）；其余展示目标卷 id。 */
function volumeTargetLabel(value: unknown): string {
  if (value === null) return '挂载：独立条目（volumeId=null，置顶）'
  return `目标卷 id：${formatNumber(value)}`
}

const buildCreateOutlineItem: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    volumeTargetLabel(raw.volumeId),
    `标题：${raw.title === undefined ? '（空标题）' : formatLength(raw.title)}`
  )
}

const buildRenameOutlineItem: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(`条目 id：${formatNumber(raw.itemId)}`, `新标题长度：${formatLength(raw.title)}`)
}

const buildDeleteOutlineItem: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `条目 id：${formatNumber(raw.itemId)}`,
    '注意：软删除条目（进入回收站，可还原）；同组剩余条目自动重排'
  )
}

const buildReorderOutlineItem: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `条目 id：${formatNumber(raw.itemId)}`,
    `目标位置：${formatNumber(raw.index)}（同组内，0 起，越界自动收敛）`
  )
}

const buildMoveOutlineItem: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `条目 id：${formatNumber(raw.itemId)}`,
    `目标卷 id：${formatNumber(raw.volumeId)}`,
    '说明：移至目标卷末尾（独立条目→卷下条目），源 / 目标组重新排序'
  )
}

const buildSaveOutlineContent: ConfirmDetailBuilder = (raw, lines) => {
  const hasContentJson = raw.contentJson !== undefined
  const hasText = raw.text !== undefined
  let modeLine: string
  let lengthLine: string
  if (hasContentJson && hasText) {
    modeLine = '模式：非法（contentJson 与 text 不可同时提供）'
    lengthLine = '长度：—'
  } else if (hasContentJson) {
    if (raw.contentJson === null) {
      modeLine = '模式：清空正文（contentJson=null）'
      lengthLine = 'JSON 长度：0 字符'
    } else {
      modeLine = '模式：富文本 JSON 覆盖'
      lengthLine = `JSON 长度：${formatLength(raw.contentJson)}`
    }
  } else if (hasText) {
    modeLine = '模式：纯文本（按行转为富文本 JSON）'
    lengthLine = `文本长度：${formatLength(raw.text)}`
  } else {
    modeLine = '模式：非法（须提供 contentJson 或 text 之一）'
    lengthLine = '长度：—'
  }
  lines.push(
    `条目 / 卷纲载体行 id：${formatNumber(raw.itemId)}`,
    modeLine,
    lengthLine,
    '注意：将覆盖该行现有正文（null / 空白串为空正文）；超限或格式非法将拒绝'
  )
}

const buildRestoreOutlineItem: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `条目 id：${formatNumber(raw.itemId)}`,
    '说明：从回收站还原条目并追加到原组末尾（挂卷时要求父卷可用且为大纲可见卷）'
  )
}

const buildRestoreOutlineVolume: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `卷 id：${formatNumber(raw.volumeId)}`,
    '说明：从回收站还原卷，并还原其下章节与大纲条目 / 卷纲行，失效章节搜索缓存'
  )
}

const buildPurgeOutlineItem: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `条目 id：${formatNumber(raw.itemId)}`,
    '注意：物理彻底删除回收站中的条目（正文一并删除），不可恢复'
  )
}

const buildPurgeOutlineVolume: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `卷 id：${formatNumber(raw.volumeId)}`,
    '注意：物理彻底删除回收站中的卷及其下章节 / 段落 / 大纲条目 / 卷纲行，不可恢复'
  )
}

const buildPurgeAllDeletedOutline: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    '注意：清空该书大纲回收站（物理彻底删除全部软删的大纲可见卷 / 条目 / 卷纲行及其下章节），不可恢复'
  )
}

/** outline 域写操作确认摘要构建表。 */
export const OUTLINE_CONFIRM_DETAIL_BUILDERS: Record<OutlineWriteOp, ConfirmDetailBuilder> = {
  create_outline_item: buildCreateOutlineItem,
  rename_outline_item: buildRenameOutlineItem,
  delete_outline_item: buildDeleteOutlineItem,
  reorder_outline_item: buildReorderOutlineItem,
  move_outline_item: buildMoveOutlineItem,
  save_outline_content: buildSaveOutlineContent,
  restore_outline_item: buildRestoreOutlineItem,
  restore_outline_volume: buildRestoreOutlineVolume,
  purge_outline_item: buildPurgeOutlineItem,
  purge_outline_volume: buildPurgeOutlineVolume,
  purge_all_deleted_outline: buildPurgeAllDeletedOutline
}
