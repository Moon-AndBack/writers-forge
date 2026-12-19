import { handleTrusted } from './trustedSender'
import { logger } from '../logger'
import {
  createWorldEntity,
  deleteWorldEntity,
  getWorldEntity,
  listWorldEntities,
  updateWorldEntity
} from '../database/worldEntities'
import { getEntityAppearances } from '../match/entityAppearances'
import { registerWorldRefsIpc } from './worldRefs'
import { createSanitizedIpcError } from './sanitizedError'
import {
  prepareCreateWorldEntity,
  prepareUpdateWorldEntity
} from '../services/worldEntityWriteService'
import { isEntityType, isPositiveInt } from '../validation/worldEntityInput'

/** 统一设定库日志 scope。 */
const log = logger.scope('worldEntities')

/** 写操作包装：统一记录成功（debug）/ 失败（error），失败抛脱敏异常。 */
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
 * 统一设定库 IPC：通道前缀 `worldEntity:`。
 *
 * 主表：
 * - worldEntity:list              (bookId, type?, subtypeId?) → WorldEntityRow[]
 * - worldEntity:get               (id)                     → WorldEntityDetail | null
 * - worldEntity:create            (input)                  → WorldEntityDetail | null
 * - worldEntity:update            (id, patch)              → WorldEntityDetail | null
 * - worldEntity:delete            (id)                     → boolean（软删）
 * 通用引用（第 7 批拆至 `ipc/worldRefs.ts`；关系类型取语义码字典）：
 * - worldEntity:listRefs          (id, semanticCode?)       → WorldRefRow[]（出边）
 * - worldEntity:listIncomingRefs  (id, semanticCode?)       → WorldRefRow[]（入边）
 * - worldEntity:listSemanticCodes ()                        → WorldSemanticCodeRow[]
 * - worldEntity:addRef            (input)                   → WorldRefRow | null
 * - worldEntity:updateRef         (id, patch)               → WorldRefRow | null
 * - worldEntity:removeRef         (id)                      → boolean
 * 登场位置（实体卡关联展示，数据层见 `match/entityAppearances.ts`）：
 * - worldEntity:appearances       (bookId)                 → EntityAppearances（首次 + 最后）
 */
export function registerWorldEntitiesIpc(): void {
  handleTrusted(
    'worldEntity:list',
    (_event, bookId: unknown, type: unknown, subtypeId: unknown) => {
      if (typeof bookId !== 'string') return []
      if (type !== undefined && !isEntityType(type)) return []
      if (subtypeId !== undefined && !isPositiveInt(subtypeId)) return []
      return listWorldEntities(bookId, type, subtypeId)
    }
  )

  handleTrusted('worldEntity:get', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return null
    return getWorldEntity(id)
  })

  handleTrusted('worldEntity:create', (_event, input: unknown) => {
    const parsed = prepareCreateWorldEntity(input)
    if (!parsed) {
      log.warn('worldEntity:create 入参非法')
      return null
    }
    return runWrite('worldEntity:create', { bookId: parsed.bookId }, () =>
      createWorldEntity(parsed)
    )
  })

  handleTrusted('worldEntity:update', (_event, id: unknown, patch: unknown) => {
    if (!isPositiveInt(id)) return null
    const parsed = prepareUpdateWorldEntity(id, patch)
    if (!parsed) {
      log.warn('worldEntity:update 入参非法', { id })
      return null
    }
    return runWrite('worldEntity:update', { id }, () => updateWorldEntity(id, parsed))
  })

  handleTrusted('worldEntity:delete', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('worldEntity:delete', { id }, () => deleteWorldEntity(id))
  })

  // 实体登场位置：按阅读序扫描章节正文（只读、按书缓存），一次返回首次 + 最后；
  // 失败不抛给渲染层，回空对象（渲染层归一化为空映射）。
  handleTrusted('worldEntity:appearances', async (_event, bookId: unknown) => {
    if (typeof bookId !== 'string' || bookId === '') return {}
    try {
      return await getEntityAppearances(bookId)
    } catch (error) {
      log.error('worldEntity:appearances 失败', { bookId, error })
      return {}
    }
  })

  // 通用引用通道（出 / 入边、语义码字典、增 / 改 / 删）独立成文件，避免本文件超过 500 行。
  registerWorldRefsIpc()
}
