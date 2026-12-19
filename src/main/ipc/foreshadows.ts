import { handleTrusted } from './trustedSender'
import { logger } from '../logger'
import {
  attachForeshadowAnchor,
  createForeshadow,
  deleteForeshadow,
  setForeshadowAbandoned,
  updateForeshadow
} from '../database/foreshadows'
import {
  clearForeshadowBodyAnchor,
  clearForeshadowOutlineAnchor,
  clearForeshadowRecoverAnchor
} from '../database/foreshadowsClear'
import {
  listForeshadows,
  listForeshadowsByChapter,
  listForeshadowsByOutlineItem,
  listForeshadowsByRecoverAnchorChapter,
  listForeshadowsByRecoverAnchorOutlineItem,
  type ForeshadowAnchorHit
} from '../database/foreshadowsQuery'
import { createSanitizedIpcError } from './sanitizedError'
import {
  ATTACH_ANCHOR_KINDS,
  isPositiveInt,
  sanitizeAnchor,
  sanitizeCreatePayload,
  sanitizeUpdatePatch
} from '../validation/foreshadowInput'

/** 伏笔域日志 scope。 */
const log = logger.scope('foreshadow')

/** 写操作包装：执行数据库写并统一记录成功（debug）/ 失败（error）；失败抛脱敏异常。 */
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

/** 锚点反查命中（正文埋点 / 大纲埋点）：chapterId 优先；两者都非法 → 空数组。 */
function resolveAnchorHits(chapterId: unknown, outlineItemId: unknown): ForeshadowAnchorHit[] {
  if (isPositiveInt(chapterId)) return listForeshadowsByChapter(chapterId)
  if (isPositiveInt(outlineItemId)) return listForeshadowsByOutlineItem(outlineItemId)
  return []
}

/**
 * 伏笔域 IPC：通道前缀 `foreshadow:`。锚点存快照（章 / 大纲条目 + 段落序号 + 原文摘录
 * + 段内字符区间），**不存 `paragraph_id`**（段落每次保存 id 全变）。
 *
 * 两个埋点槽位**语义固定**：`anchor` = 正文埋点（`body_*`，只收章节锚点）、
 * `anchor2` = 大纲埋点（`outline_*`，只收大纲条目锚点）；跨类型入参在消毒层即拒绝。
 *
 * 通道 → 入参 / 出参（非法入参一律回退安全默认，不抛异常；数据层失败记录日志后抛固定脱敏错误）：
 * - foreshadow:list         (bookId: string)                       → ForeshadowRow[]（`updated_at DESC`）
 * - foreshadow:create       (bookId: string, payload: { title, description?, descriptionJson?,
 *                            status?, anchor?: { kind: 'chapter', chapterId, paragraphIdx?,
 *                            quote?, charStart?, charEnd? },
 *                            anchor2?: { kind: 'outline', outlineItemId, … } })
 *                                                                   → ForeshadowRow | null
 * - foreshadow:update       (id: number, patch?: { title?, description?, descriptionJson?,
 *                            recoveryNote?, anchor?: … | null, anchor2?: … | null,
 *                            recoverAnchor?: … | null })         → ForeshadowRow | null
 *   （状态不在此通道写入：废弃 / 恢复走 `foreshadow:setAbandoned`，回收由回收点派生）
 * - foreshadow:delete       (id: number)                           → boolean（永久删除）
 * - foreshadow:attachAnchor (id: number, anchor: { kind, … })      → AttachForeshadowAnchorResult
 *   （按锚点 `kind` 补对应槽位：目标槽位已占用 → `full`，`none` / 畸形 → `invalid`，
 *    不存在 → `notFound`；以 `{ ok: false, reason }` 返回，不抛错）
 * - foreshadow:clearBodyAnchor    (id: number)                     → ClearForeshadowAnchorResult
 * - foreshadow:clearOutlineAnchor (id: number)                     → ClearForeshadowAnchorResult
 * - foreshadow:clearRecoverAnchor (id: number)                     → ForeshadowRow | null
 *   （清空正文埋点 / 大纲埋点 / 回收点：对应 `kind` 置 `none`、其余列置空，刷新 `updated_at`；
 *    已回收的伏笔不可移除埋点 → `{ ok: false, reason: 'recovered' }`，不存在 → `notFound`；
 *    回收点自身不受限——撤销回收后即可移除埋点）
 * - foreshadow:setAbandoned (id: number, abandoned: boolean)       → SetForeshadowAbandonedResult
 *   （废弃 toggle：`true` 置 `'abandoned'`、`false` 恢复 `'planted'`；有回收点的行
 *    拒绝废弃 → `{ ok: false, reason: 'recovered' }`；畸形入参 → `invalid`）
 * - foreshadow:listByAnchor (chapterId?: number, outlineItemId?: number) → ForeshadowRow[]
 *   （兼容通道：章节反查命中正文埋点、大纲反查命中大纲埋点；
 *    两者都给时优先 chapterId；都非法 → 空数组）
 * - foreshadow:listByAnchorHit (chapterId?: number, outlineItemId?: number)
 *   → ForeshadowAnchorHit[]（同上匹配，并回传 `slot`（`body` / `outline`），
 *    供标记层按槽位取快照字段）
 * - foreshadow:listByRecoverAnchor (chapterId?: number, outlineItemId?: number) → ForeshadowRow[]
 *   （**回收点**锚点反查；独立通道而非给 listByAnchor 加参数：正文里埋设处与回收处是
 *    两套互不替代的标记，调用方通常只查其中一类，独立通道语义清晰、无判别参数）
 */
export function registerForeshadowsIpc(): void {
  handleTrusted('foreshadow:list', (_event, bookId: unknown) => {
    if (typeof bookId !== 'string' || bookId === '') return []
    return listForeshadows(bookId)
  })

  handleTrusted('foreshadow:create', (_event, bookId: unknown, payload: unknown) => {
    if (typeof bookId !== 'string' || bookId === '') return null
    const parsed = sanitizeCreatePayload(payload)
    if (parsed === undefined) {
      log.warn('foreshadow:create 入参消毒失败回 null', { bookId })
      return null
    }
    return runWrite('foreshadow:create', { bookId }, () => createForeshadow(bookId, parsed))
  })

  handleTrusted('foreshadow:update', (_event, id: unknown, patch: unknown) => {
    if (!isPositiveInt(id)) return null
    const parsed = sanitizeUpdatePatch(patch)
    if (parsed === undefined) {
      log.warn('foreshadow:update 入参消毒失败回 null', { id })
      return null
    }
    return runWrite('foreshadow:update', { id }, () => updateForeshadow(id, parsed))
  })

  handleTrusted('foreshadow:delete', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('foreshadow:delete', { id }, () => deleteForeshadow(id))
  })

  handleTrusted('foreshadow:attachAnchor', (_event, id: unknown, anchor: unknown) => {
    if (!isPositiveInt(id)) return { ok: false, reason: 'invalid' }
    const parsed = sanitizeAnchor(anchor, ATTACH_ANCHOR_KINDS)
    if (parsed === undefined || parsed === null || parsed.kind === 'none') {
      log.warn('foreshadow:attachAnchor 入参消毒失败回 invalid', { id })
      return { ok: false, reason: 'invalid' }
    }
    return runWrite('foreshadow:attachAnchor', { id }, () => attachForeshadowAnchor(id, parsed))
  })

  handleTrusted('foreshadow:clearBodyAnchor', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return { ok: false, reason: 'notFound' }
    return runWrite('foreshadow:clearBodyAnchor', { id }, () => clearForeshadowBodyAnchor(id))
  })

  handleTrusted('foreshadow:clearOutlineAnchor', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return { ok: false, reason: 'notFound' }
    return runWrite('foreshadow:clearOutlineAnchor', { id }, () => clearForeshadowOutlineAnchor(id))
  })

  handleTrusted('foreshadow:clearRecoverAnchor', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return null
    return runWrite('foreshadow:clearRecoverAnchor', { id }, () => clearForeshadowRecoverAnchor(id))
  })

  handleTrusted('foreshadow:setAbandoned', (_event, id: unknown, abandoned: unknown) => {
    if (!isPositiveInt(id) || typeof abandoned !== 'boolean') {
      log.warn('foreshadow:setAbandoned 入参消毒失败回 invalid', { id })
      return { ok: false, reason: 'invalid' }
    }
    return runWrite('foreshadow:setAbandoned', { id, abandoned }, () =>
      setForeshadowAbandoned(id, abandoned)
    )
  })

  handleTrusted('foreshadow:listByAnchor', (_event, chapterId: unknown, outlineItemId: unknown) => {
    // 兼容通道：语义固定后章节反查只命中正文埋点、大纲反查只命中大纲埋点，
    // 故不再按槽位过滤（渲染层已改用 `listByAnchorHit`）。
    return resolveAnchorHits(chapterId, outlineItemId).map((hit) => hit.row)
  })

  handleTrusted(
    'foreshadow:listByAnchorHit',
    (_event, chapterId: unknown, outlineItemId: unknown) =>
      resolveAnchorHits(chapterId, outlineItemId)
  )

  handleTrusted(
    'foreshadow:listByRecoverAnchor',
    (_event, chapterId: unknown, outlineItemId: unknown) => {
      if (isPositiveInt(chapterId)) return listForeshadowsByRecoverAnchorChapter(chapterId)
      if (isPositiveInt(outlineItemId)) {
        return listForeshadowsByRecoverAnchorOutlineItem(outlineItemId)
      }
      return []
    }
  )
}
