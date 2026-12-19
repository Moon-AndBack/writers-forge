import { handleTrusted } from './trustedSender'
import { logger } from '../logger'
import { MAX_DOC_CHARS, docEffectiveChars } from './docLimit'
import {
  createOutlineGroup,
  createOutlineItem,
  createOutlineVolume,
  deleteOutlineItem,
  deleteOutlineVolume,
  deriveOutlineText,
  getOutlineContent,
  getOutlineVolumeContent,
  listDeletedOutline,
  listOutlineItems,
  listOutlineVolumes,
  listOutlineVolumeContentRefs,
  moveOutlineItem,
  purgeAllDeletedOutline,
  purgeOutlineItem,
  purgeOutlineVolume,
  renameOutlineItem,
  renameOutlineVolume,
  reorderOutlineItem,
  reorderOutlineVolume,
  restoreOutlineItem,
  restoreOutlineVolume,
  saveOutlineContent
} from '../database/outline'
import { createSanitizedIpcError } from './sanitizedError'
import {
  isNonEmptyString,
  isOptionalString,
  isOrderIndex,
  isPositiveInt,
  parseOutlineContent
} from '../validation/outlineInput'

/** 大纲域日志 scope。 */
const log = logger.scope('outline')

/** 写操作包装：执行数据库写并统一记录成功（debug）/ 失败（error）；失败只对外抛固定脱敏错误。 */
function runWrite<T>(channel: string, context: Record<string, unknown>, fn: () => T): T {
  try {
    const result = fn()
    log.debug(`${channel} 完成`, context)
    return result
  } catch (error) {
    log.error(`${channel} 失败`, { ...context, error })
    throw createSanitizedIpcError()
  }
}

/**
 * 大纲域 IPC：通道前缀 `outline:`。复用章节域**统一卷池**（`volumes.kind ∈ ('normal','group')`），
 * 条目结构为 `outline_items`（无 `parent_id`；分组 = `kind='group'` 的卷行，其下条目挂 `volume_id`），
 * 正文**整条内联**在 `outline_items.content_json`。
 *
 * 通道 → 入参 / 出参（非法入参一律回退安全默认，不抛异常；写通道数据层失败记录日志后抛固定脱敏错误）：
 * - outline:listVolumes    (bookId: string)                     → OutlineVolumeRow[]（未删除；附 numberIndex）
 * - outline:list           (bookId: string)                     → OutlineItemRow[]（未删除 `scope='entry'`）
 * - outline:createVolume   (bookId: string, name?: string)      → OutlineVolumeRow | null（正文卷；缺名自动编号）
 * - outline:renameVolume   (id: number, name: string)           → OutlineVolumeRow | null（改 title 名段）
 * - outline:deleteVolume   (id: number)                         → boolean（软删除，级联软删其下条目 + 卷纲行）
 * - outline:reorderVolume  (id: number, index: number)          → boolean
 * - outline:create         (bookId: string, volumeId: number | null, title?: string) → OutlineItemRow | null
 *     （volumeId 为数字 = 挂到该书正文卷或分组卷（`kind ∈ ('normal','group')`）下；null = 独立条目，列表置顶）
 * - outline:createGroup    (bookId: string, title?: string)     → OutlineVolumeRow | null
 *     （创建分组容器：落一行 `volumes.kind='group'`，其下不产生条目行）
 * - outline:rename         (id: number, title: string)          → OutlineItemRow | null（改 title）
 * - outline:delete         (id: number)                         → boolean（软删除）
 * - outline:reorder        (id: number, index: number)          → boolean（同组内移动）
 * - outline:move           (id: number, volumeId: number)       → boolean（跨卷，移至目标卷末尾）
 * - outline:getContent     (itemId: number)                     → OutlineContentPayload | null（条目 / 卷纲通用）
 * - outline:getVolumeOutline (volumeId: number)                 → OutlineContentPayload | null（按卷 id 取卷纲行）
 * - outline:listVolumeContentRefs (bookId: string)              → OutlineVolumeContentRefRow[]（未删卷纲行轻量引用）
 * - outline:saveContent    (itemId: number, contentJson: string | null) → boolean
 *     （contentJson 非空须为合法 JSON 且字符数不超过 RICH_TEXT_JSON_MAX_CHARS；纯文本由主进程
 *       从 contentJson 派生；超限 / 非法 / 超过单篇有效字数上限 / 行不存在 / 已软删 → false）
 * - outline:listDeleted    (bookId: string)                     → DeletedOutlineContent（软删卷 / 未删收拢卷 + 软删条目）
 * - outline:restore        (id: number)                         → boolean（还原条目；父卷须存在且未删）
 * - outline:restoreVolume  (id: number)                         → boolean（还原卷及其下软删条目）
 * - outline:purge          (id: number)                         → boolean（彻底删除条目）
 * - outline:purgeVolume    (id: number)                         → boolean（彻底删除卷 + 其下条目）
 * - outline:purgeAllDeleted (bookId: string)                    → OutlinePurgeCounts（清空 normal/group 软删卷 + 残留条目）
 */
export function registerOutlineIpc(): void {
  handleTrusted('outline:listVolumes', (_event, bookId: unknown) => {
    if (typeof bookId !== 'string' || bookId === '') return []
    return listOutlineVolumes(bookId)
  })

  handleTrusted('outline:list', (_event, bookId: unknown) => {
    if (typeof bookId !== 'string' || bookId === '') return []
    return listOutlineItems(bookId)
  })

  handleTrusted('outline:createVolume', (_event, bookId: unknown, name: unknown) => {
    if (typeof bookId !== 'string' || bookId === '') return null
    if (name !== undefined && !isOptionalString(name)) return null
    return runWrite('outline:createVolume', { bookId }, () =>
      createOutlineVolume(bookId, (name as string | null | undefined) ?? undefined)
    )
  })

  handleTrusted('outline:renameVolume', (_event, id: unknown, name: unknown) => {
    if (!isPositiveInt(id) || !isNonEmptyString(name)) return null
    return runWrite('outline:renameVolume', { id }, () => renameOutlineVolume(id, name))
  })

  handleTrusted('outline:deleteVolume', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('outline:deleteVolume', { id }, () => deleteOutlineVolume(id))
  })

  handleTrusted('outline:reorderVolume', (_event, id: unknown, index: unknown) => {
    if (!isPositiveInt(id) || !isOrderIndex(index)) return false
    return runWrite('outline:reorderVolume', { id, index }, () => reorderOutlineVolume(id, index))
  })

  handleTrusted('outline:create', (_event, bookId: unknown, volumeId: unknown, title: unknown) => {
    // volumeId 可为 null（独立条目，列表置顶）或正整数（须为该书未删除可见卷：正文卷 / 分组卷）。
    if (typeof bookId !== 'string' || bookId === '') return null
    if (volumeId !== null && !isPositiveInt(volumeId)) return null
    if (title !== undefined && typeof title !== 'string') return null
    return runWrite('outline:create', { bookId, volumeId }, () =>
      createOutlineItem(bookId, volumeId as number | null, title as string | undefined)
    )
  })

  handleTrusted('outline:createGroup', (_event, bookId: unknown, title: unknown) => {
    if (typeof bookId !== 'string' || bookId === '') return null
    if (title !== undefined && typeof title !== 'string') return null
    return runWrite('outline:createGroup', { bookId }, () =>
      createOutlineGroup(bookId, title as string | undefined)
    )
  })

  handleTrusted('outline:rename', (_event, id: unknown, title: unknown) => {
    if (!isPositiveInt(id) || typeof title !== 'string') return null
    return runWrite('outline:rename', { id }, () => renameOutlineItem(id, title))
  })

  handleTrusted('outline:delete', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('outline:delete', { id }, () => deleteOutlineItem(id))
  })

  handleTrusted('outline:reorder', (_event, id: unknown, index: unknown) => {
    if (!isPositiveInt(id) || !isOrderIndex(index)) return false
    return runWrite('outline:reorder', { id, index }, () => reorderOutlineItem(id, index))
  })

  handleTrusted('outline:move', (_event, id: unknown, volumeId: unknown) => {
    if (!isPositiveInt(id) || !isPositiveInt(volumeId)) return false
    return runWrite('outline:move', { id, volumeId }, () => moveOutlineItem(id, volumeId))
  })

  handleTrusted('outline:getContent', (_event, itemId: unknown) => {
    if (!isPositiveInt(itemId)) return null
    return getOutlineContent(itemId)
  })

  handleTrusted('outline:getVolumeOutline', (_event, volumeId: unknown) => {
    if (!isPositiveInt(volumeId)) return null
    return getOutlineVolumeContent(volumeId)
  })

  handleTrusted('outline:listVolumeContentRefs', (_event, bookId: unknown) => {
    if (typeof bookId !== 'string' || bookId === '') return []
    return listOutlineVolumeContentRefs(bookId)
  })

  handleTrusted('outline:saveContent', (_event, itemId: unknown, contentJson: unknown) => {
    const parsedContent = parseOutlineContent(contentJson)
    if (!isPositiveInt(itemId) || !parsedContent.ok) {
      log.warn('outline:saveContent 入参非法', {
        itemId,
        contentJsonLength: typeof contentJson === 'string' ? contentJson.length : typeof contentJson
      })
      return false
    }
    const { contentJson: validContentJson, parsed } = parsedContent
    // 纯文本单一真源：与迁移 / 种子同口径（`derivePlainText`，块级之间 `\n` 分隔）。
    const derivedText = validContentJson === null ? '' : deriveOutlineText(validContentJson)
    // 单篇有效字数上限：与 chapters:saveParagraphs 同一常量与统计工具。
    const effectiveChars = docEffectiveChars([derivedText])
    if (effectiveChars > MAX_DOC_CHARS) {
      log.warn('outline:saveContent 超出单篇上限', {
        itemId,
        effectiveChars,
        limit: MAX_DOC_CHARS
      })
      return false
    }
    return runWrite('outline:saveContent', { itemId }, () =>
      saveOutlineContent(itemId, validContentJson, undefined, { parsed, derivedText })
    )
  })

  handleTrusted('outline:listDeleted', (_event, bookId: unknown) => {
    if (typeof bookId !== 'string' || bookId === '') return { volumes: [], items: [] }
    return listDeletedOutline(bookId)
  })

  handleTrusted('outline:restore', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('outline:restore', { id }, () => restoreOutlineItem(id))
  })

  handleTrusted('outline:restoreVolume', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('outline:restoreVolume', { id }, () => restoreOutlineVolume(id))
  })

  handleTrusted('outline:purge', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('outline:purge', { id }, () => purgeOutlineItem(id))
  })

  handleTrusted('outline:purgeVolume', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('outline:purgeVolume', { id }, () => purgeOutlineVolume(id))
  })

  handleTrusted('outline:purgeAllDeleted', (_event, bookId: unknown) => {
    if (typeof bookId !== 'string' || bookId === '') return { volumes: 0, items: 0 }
    return runWrite('outline:purgeAllDeleted', { bookId }, () => purgeAllDeletedOutline(bookId))
  })
}
