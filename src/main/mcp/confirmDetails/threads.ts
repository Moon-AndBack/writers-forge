import { getForeshadow } from '../../database/foreshadowsQuery'
import type { ThreadsWriteOp } from '../../../shared/mcp/ops/threads'
import {
  clipText,
  formatCount,
  formatLength,
  formatNumber,
  isRecord,
  type ConfirmDetailBuilder
} from './shared'

/** 查询伏笔标题用于摘要；不存在或异常时降级（确认流程不阻断、不泄漏原文）。 */
function lookupForeshadowTitle(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) return null
  try {
    return getForeshadow(value)?.title ?? null
  } catch {
    return null
  }
}

/** 伏笔标题摘要行（查名称失败降级 —）。 */
function foreshadowTitleLine(raw: Record<string, unknown>): string {
  const title = lookupForeshadowTitle(raw.id)
  return title === null ? '标题：—（未找到或查询失败）' : `标题：${clipText(title, 80)}`
}

/** 富文本描述 JSON 摘要：只展示是否提供与长度，绝不输出 JSON 原文。 */
function describeDescriptionJson(value: unknown): string {
  if (value === undefined) return '未提供'
  if (value === null) return '清空（null）'
  if (typeof value !== 'string') return '非法值'
  if (value.trim() === '') return '提供空串（清空）'
  return `提供（${value.length} 字符，优先并派生 description）`
}

/** 灵感富文本正文 JSON 摘要：只展示是否提供与长度，绝不输出 JSON 原文。 */
function describeContentJson(value: unknown): string {
  if (value === undefined) return '未提供'
  if (value === null) return '清空（null）'
  if (typeof value !== 'string') return '非法值'
  if (value.trim() === '') return '提供空串（清空）'
  return `提供（${value.length} 字符，优先并派生 content）`
}

/** 锚点摘要：仅 kind / 目标 id / 段落 / 字符区间 / 摘录长度，绝不输出 quote 原文。 */
function describeAnchor(value: unknown): string {
  if (value === undefined) return '未提供'
  if (value === null) return '清空（null）'
  if (!isRecord(value)) return '非法值'
  if (value.kind === 'none') return '清空（none）'
  const paragraphIdx = value.paragraphIdx === undefined ? '—' : formatNumber(value.paragraphIdx)
  const charStart = value.charStart === undefined ? '—' : formatNumber(value.charStart)
  const charEnd = value.charEnd === undefined ? '—' : formatNumber(value.charEnd)
  const quoteLength = typeof value.quote === 'string' ? `${value.quote.length} 字符` : '未提供'
  const common = `段落 ${paragraphIdx}，字符区间 [${charStart}, ${charEnd})，摘录长度 ${quoteLength}`
  if (value.kind === 'chapter') {
    return `chapter（章节 id ${formatNumber(value.chapterId)}，${common}）`
  }
  if (value.kind === 'outline') {
    return `outline（大纲条目 id ${formatNumber(value.outlineItemId)}，${common}）`
  }
  return '非法值'
}

function hasAnchorTarget(value: unknown): boolean {
  return isRecord(value) && (value.kind === 'chapter' || value.kind === 'outline')
}

function abandonedTargetLabel(value: unknown): string {
  if (value === true) return '废弃（abandoned）'
  if (value === false) return '恢复（planted）'
  return '非法值'
}

const buildCreateForeshadow: ConfirmDetailBuilder = (raw, lines) => {
  const slotCount = (hasAnchorTarget(raw.anchor) ? 1 : 0) + (hasAnchorTarget(raw.anchor2) ? 1 : 0)
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    `标题：${clipText(raw.title, 80)}`,
    `描述：${formatLength(raw.description)}`,
    `描述富文本 JSON：${describeDescriptionJson(raw.descriptionJson)}`,
    `状态：${raw.status === 'abandoned' ? '已废弃（abandoned）' : '未废弃（planted）'}`,
    `正文埋点（anchor，仅 chapter）：${describeAnchor(raw.anchor)}`,
    `大纲埋点（anchor2，仅 outline）：${describeAnchor(raw.anchor2)}`,
    `埋点槽数量：${slotCount}/2`
  )
}

const buildUpdateForeshadow: ConfirmDetailBuilder = (raw, lines) => {
  const changed: string[] = []
  if (raw.title !== undefined) changed.push(`标题（${formatLength(raw.title)}）`)
  if (raw.description !== undefined) {
    changed.push(`描述纯文本（${formatLength(raw.description)}）`)
  }
  if (raw.descriptionJson !== undefined) {
    changed.push(`描述富文本 JSON（${describeDescriptionJson(raw.descriptionJson)}）`)
  }
  if (raw.recoveryNote !== undefined) {
    changed.push(`回收备注（${formatLength(raw.recoveryNote)}）`)
  }
  if (raw.anchor !== undefined) changed.push(`正文埋点 anchor（${describeAnchor(raw.anchor)}）`)
  if (raw.anchor2 !== undefined) changed.push(`大纲埋点 anchor2（${describeAnchor(raw.anchor2)}）`)
  if (raw.recoverAnchor !== undefined) {
    changed.push(`回收点 recoverAnchor（${describeAnchor(raw.recoverAnchor)}）`)
  }
  lines.push(
    `伏笔 id：${formatNumber(raw.id)}`,
    foreshadowTitleLine(raw),
    `变更字段：${changed.length > 0 ? changed.join('、') : '—'}`,
    '说明：不提供 status；anchor / anchor2 / recoverAnchor 传 null 或 { kind: "none" } 清空；recoverAnchor 非 none 即回收、清空回收点等于撤销回收；已回收伏笔移除埋点将返回 CONFLICT'
  )
}

const buildAttachForeshadowAnchor: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `伏笔 id：${formatNumber(raw.id)}`,
    foreshadowTitleLine(raw),
    `锚点：${describeAnchor(raw.anchor)}`,
    '说明：按 kind 补对应埋点槽（chapter→正文槽，outline→大纲槽）；目标槽已占用返回 CONFLICT；摘要不含摘录原文'
  )
}

const buildClearForeshadowAnchor: ConfirmDetailBuilder = (raw, lines) => {
  const slotLabel =
    raw.slot === 'body'
      ? '正文埋点（body）'
      : raw.slot === 'outline'
        ? '大纲埋点（outline）'
        : raw.slot === 'recover'
          ? '回收点（recover）'
          : '非法值'
  const note =
    raw.slot === 'recover'
      ? '注意：清空回收点（清除快照不可恢复；清回收点等于撤销回收）'
      : '注意：清空锚点（清除快照不可恢复；已回收的伏笔不可移除埋点，将返回 CONFLICT）'
  lines.push(
    `伏笔 id：${formatNumber(raw.id)}`,
    foreshadowTitleLine(raw),
    `槽位：${slotLabel}`,
    note
  )
}

const buildSetForeshadowAbandoned: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `伏笔 id：${formatNumber(raw.id)}`,
    foreshadowTitleLine(raw),
    `目标：${abandonedTargetLabel(raw.abandoned)}`,
    '说明：已回收的伏笔不可废弃（返回 CONFLICT）；恢复不做回收限制'
  )
}

const buildDeleteForeshadow: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `伏笔 id：${formatNumber(raw.id)}`,
    foreshadowTitleLine(raw),
    '注意：永久删除伏笔及全部锚点 / 描述 / 备注，不可恢复'
  )
}

const buildCreateInspiration: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `书籍：${clipText(raw.bookId, 64)}`,
    `标题：${clipText(raw.title, 80)}`,
    `正文纯文本：${formatLength(raw.content)}`,
    `正文富文本 JSON：${describeContentJson(raw.contentJson)}`,
    `标签：${formatCount(raw.tags)}`,
    '说明：contentJson 提供时优先并派生 content；仅 content 时 content_json 置空；title 超 200 字符截断'
  )
}

const buildUpdateInspiration: ConfirmDetailBuilder = (raw, lines) => {
  const changed: string[] = []
  if (raw.title !== undefined) {
    changed.push(`标题（${formatLength(raw.title)}，超 200 字符截断）`)
  }
  if (raw.content !== undefined) {
    changed.push(`正文纯文本（${formatLength(raw.content)}）`)
  }
  if (raw.contentJson !== undefined) {
    changed.push(`正文富文本 JSON（${describeContentJson(raw.contentJson)}）`)
  }
  if (raw.tags !== undefined) changed.push(`标签（${formatCount(raw.tags)}）`)
  lines.push(
    `灵感 id：${formatNumber(raw.id)}`,
    `更新字段：${changed.length > 0 ? changed.join('、') : '—'}`,
    '说明：contentJson 提供时优先并派生 content；仅 content 时清空 content_json；tags 去空白 / 截断 40 / 去重 / 最多 20 个；摘要不含正文原文'
  )
}

const buildDeleteInspiration: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(`灵感 id：${formatNumber(raw.id)}`, '注意：永久删除灵感，不可恢复；摘要不含正文原文')
}

/** threads 域（伏笔 + 灵感）写操作确认摘要构建表。 */
export const THREADS_CONFIRM_DETAIL_BUILDERS: Record<ThreadsWriteOp, ConfirmDetailBuilder> = {
  create_foreshadow: buildCreateForeshadow,
  create_inspiration: buildCreateInspiration,
  update_foreshadow: buildUpdateForeshadow,
  attach_foreshadow_anchor: buildAttachForeshadowAnchor,
  clear_foreshadow_anchor: buildClearForeshadowAnchor,
  set_foreshadow_abandoned: buildSetForeshadowAbandoned,
  delete_foreshadow: buildDeleteForeshadow,
  update_inspiration: buildUpdateInspiration,
  delete_inspiration: buildDeleteInspiration
}
