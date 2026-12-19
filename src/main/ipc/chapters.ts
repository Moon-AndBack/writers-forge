import { handleTrusted } from './trustedSender'
import { logger } from '../logger'
import { invalidateChapterSearchCache } from '../database/chapterSearch'
import { getParagraphs } from '../database/paragraphs'
import { MAX_DOC_CHARS } from './docLimit'
import { createSanitizedIpcError } from './sanitizedError'
import {
  createChapter,
  createVolume,
  deleteChapter,
  deleteVolume,
  getVolumeDeleteImpact,
  listChapters,
  listVolumes,
  moveChapter,
  renameChapter,
  renameVolume,
  reorderChapter,
  reorderVolume,
  setChapterPin,
  setChapterStatus
} from '../database/chapters'
import {
  listDeleted,
  purgeAllDeleted,
  purgeChapter,
  purgeVolume,
  restoreChapter,
  restoreVolume
} from '../database/chapterTrash'
import { saveChapterContent } from '../services/chapterContentService'
import {
  isChapterPin,
  isChapterStatus,
  isCreateChapterInput,
  isCreateVolumeInput,
  isOrderIndex,
  isPositiveInt,
  isRenameChapterPatch,
  mapCreateChapterInput
} from '../validation/chapterInput'

/** 章节域日志 scope。 */
const log = logger.scope('chapters')

/**
 * 写操作包装：执行数据库写并统一记录成功（debug）/ 失败（error）。
 * 失败时记录原始异常并抛固定脱敏错误，不向渲染层外泄内部信息。
 */
function runWrite<T>(channel: string, context: Record<string, unknown>, fn: () => T): T {
  try {
    const result = fn()
    // 章节结构写操作（增删改 / 重排 / 状态 / pin）可能影响搜索范围，成功后失效搜索缓存。
    invalidateChapterSearchCache()
    log.debug(`${channel} 完成`, context)
    return result
  } catch (error) {
    log.error(`${channel} 失败`, { ...context, error })
    throw createSanitizedIpcError()
  }
}

/**
 * 章节域 IPC（v2）：通道前缀 `chapters:`。
 *
 * 通道 → 入参 / 出参（非法入参一律回退安全默认，不抛异常；数据层失败记录日志后抛固定脱敏错误）：
 * - chapters:listVolumes      (bookId: string)                → VolumeRow[]（未删除；附 numberIndex）
 * - chapters:list             (bookId: string)                → ChapterRow[]（未删除，组内 pin 段序；附 numberIndex）
 * - chapters:createVolume     (bookId: string, input: { kind?: 'custom'|'normal', title?: string }) → VolumeRow | null
 *     （同事务建卷纲行；`kind` 缺省 `normal` 自动「卷X」）
 * - chapters:renameVolume     (id: number, title: string)     → VolumeRow | null（仅写名段；空白归空串）
 * - chapters:deleteVolume     (id: number)                    → boolean（软删除，整卷入回收站）
 * - chapters:volumeDeleteImpact (id: number)                  → VolumeDeleteImpact | null（删除前跨域影响预检）
 * - chapters:reorderVolume    (id: number, index: number)     → boolean
 * - chapters:create           (bookId: string, input: { volumeId, title?, status?, isSpecial?, specialPrefix?, pin? }) → ChapterRow | null
 *     （volumeId 必填；特殊章须前段 + 名段；`isSpecial` 对外映射数据层 `kind`；
 *     特殊章 `pin` 缺省置顶 `'top'`，普通章恒 `null`）
 * - chapters:rename           (id: number, patch: { title, kind?, specialPrefix? }) → ChapterRow | null（kind:'normal' 拒绝）
 * - chapters:setPin           (id: number, 'top'|'bottom')    → ChapterRow | null（仅特殊章）
 * - chapters:setStatus        (id: number, status)            → ChapterRow | null（两态：draft/done，非法 → null）
 * - chapters:delete           (id: number)                    → boolean（软删除）
 * - chapters:reorder          (id: number, index: number)     → boolean（同卷同 pin 段内移动）
 * - chapters:move             (id: number, volumeId: number)  → boolean（跨卷；volumeId 必填）
 * - chapters:getParagraphs    (chapterId: number)             → ParagraphRow[]（非法入参回退 []）
 * - chapters:saveParagraphs   (chapterId: number, paragraphs: { text, contentJson? }[]) → { ok, count? }
 *     （超单篇上限 / contentJson 超限或非法 JSON / 入参非法 / 章不存在 → { ok: false }）
 * - chapters:listDeleted      (bookId: string)                → DeletedContent（软删章 + 软删卷 / 未删收拢卷）
 * - chapters:restore          (id: number)                    → boolean（还原章）
 * - chapters:restoreVolume    (id: number)                    → boolean（还原卷及其下软删章）
 * - chapters:purge            (id: number)                    → boolean（彻底删章 + 段落级联）
 * - chapters:purgeVolume      (id: number)                    → boolean（彻底删卷 + 其下章 + 段落）
 * - chapters:purgeAllDeleted  (bookId: string)                → PurgeCounts（清空：软删卷 + 软删章）
 */
export function registerChaptersIpc(): void {
  handleTrusted('chapters:listVolumes', (_event, bookId: unknown) => {
    if (typeof bookId !== 'string' || bookId === '') return []
    return listVolumes(bookId)
  })

  handleTrusted('chapters:list', (_event, bookId: unknown) => {
    if (typeof bookId !== 'string' || bookId === '') return []
    return listChapters(bookId)
  })

  handleTrusted('chapters:createVolume', (_event, bookId: unknown, input: unknown) => {
    if (typeof bookId !== 'string' || bookId === '') return null
    if (!isCreateVolumeInput(input)) return null
    return runWrite('chapters:createVolume', { bookId }, () => createVolume(bookId, input))
  })

  handleTrusted('chapters:renameVolume', (_event, id: unknown, title: unknown) => {
    if (!isPositiveInt(id) || typeof title !== 'string') return null
    return runWrite('chapters:renameVolume', { id }, () => renameVolume(id, title))
  })

  handleTrusted('chapters:deleteVolume', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('chapters:deleteVolume', { id }, () => deleteVolume(id))
  })

  handleTrusted('chapters:volumeDeleteImpact', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return null
    return getVolumeDeleteImpact(id)
  })

  handleTrusted('chapters:reorderVolume', (_event, id: unknown, index: unknown) => {
    if (!isPositiveInt(id) || !isOrderIndex(index)) return false
    return runWrite('chapters:reorderVolume', { id, index }, () => reorderVolume(id, index))
  })

  handleTrusted('chapters:create', (_event, bookId: unknown, input: unknown) => {
    if (typeof bookId !== 'string' || bookId === '' || !isCreateChapterInput(input)) return null
    // 对外 `isSpecial` 布尔 → 数据层 `kind` 判别（'special' | 'normal'）。
    const mapped = mapCreateChapterInput(input)
    return runWrite('chapters:create', { bookId }, () => createChapter(bookId, mapped))
  })

  handleTrusted('chapters:rename', (_event, id: unknown, patch: unknown) => {
    if (!isPositiveInt(id) || !isRenameChapterPatch(patch)) return null
    return runWrite('chapters:rename', { id }, () => renameChapter(id, patch))
  })

  handleTrusted('chapters:setPin', (_event, id: unknown, pin: unknown) => {
    if (!isPositiveInt(id) || !isChapterPin(pin)) return null
    return runWrite('chapters:setPin', { id, pin }, () => setChapterPin(id, pin))
  })

  handleTrusted('chapters:setStatus', (_event, id: unknown, status: unknown) => {
    if (!isPositiveInt(id) || !isChapterStatus(status)) return null
    return runWrite('chapters:setStatus', { id, status }, () => setChapterStatus(id, status))
  })

  handleTrusted('chapters:delete', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('chapters:delete', { id }, () => deleteChapter(id))
  })

  handleTrusted('chapters:reorder', (_event, id: unknown, index: unknown) => {
    if (!isPositiveInt(id) || !isOrderIndex(index)) return false
    return runWrite('chapters:reorder', { id, index }, () => reorderChapter(id, index))
  })

  handleTrusted('chapters:move', (_event, id: unknown, volumeId: unknown) => {
    if (!isPositiveInt(id) || !isPositiveInt(volumeId)) return false
    return runWrite('chapters:move', { id, volumeId }, () => moveChapter(id, volumeId))
  })

  handleTrusted('chapters:getParagraphs', (_event, chapterId: unknown) => {
    if (!isPositiveInt(chapterId)) return []
    return getParagraphs(chapterId)
  })

  handleTrusted('chapters:saveParagraphs', (_event, chapterId: unknown, paragraphs: unknown) => {
    const result = saveChapterContent(chapterId, paragraphs)
    if (!result.ok) {
      if (result.reason === 'invalid_params') {
        log.warn('chapters:saveParagraphs 入参非法', {
          chapterId,
          paragraphCount: Array.isArray(paragraphs) ? paragraphs.length : typeof paragraphs
        })
      } else if (result.reason === 'limit_exceeded') {
        // 单篇正文上限（有效字数口径）：超限拒绝写入（渲染层输入拦截之外的主进程兜底）。
        log.warn('chapters:saveParagraphs 超出单篇上限', { chapterId, limit: MAX_DOC_CHARS })
      } else {
        // 章不存在（外键失败）等情况：返回失败标记，不向渲染层抛异常。
        log.warn('chapters:saveParagraphs 失败（章不存在 / 外键约束）', {
          chapterId,
          textCount: Array.isArray(paragraphs) ? paragraphs.length : 0,
          error: result.error
        })
      }
      return { ok: false }
    }
    log.debug('chapters:saveParagraphs 成功', {
      chapterId,
      count: result.count,
      delta: result.delta
    })
    return { ok: true, count: result.count }
  })

  handleTrusted('chapters:listDeleted', (_event, bookId: unknown) => {
    if (typeof bookId !== 'string' || bookId === '') return { chapters: [] }
    return listDeleted(bookId)
  })

  handleTrusted('chapters:restore', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('chapters:restore', { id }, () => restoreChapter(id))
  })

  handleTrusted('chapters:restoreVolume', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('chapters:restoreVolume', { id }, () => restoreVolume(id))
  })

  handleTrusted('chapters:purge', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('chapters:purge', { id }, () => purgeChapter(id))
  })

  handleTrusted('chapters:purgeVolume', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('chapters:purgeVolume', { id }, () => purgeVolume(id))
  })

  handleTrusted('chapters:purgeAllDeleted', (_event, bookId: unknown) => {
    if (typeof bookId !== 'string' || bookId === '') return { chapters: 0 }
    return runWrite('chapters:purgeAllDeleted', { bookId }, () => purgeAllDeleted(bookId))
  })
}
