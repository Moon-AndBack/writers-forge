import { handleTrusted } from './trustedSender'
import { logger } from '../logger'
import {
  createWorldSubtype,
  deleteWorldSubtype,
  listWorldSubtypes,
  updateWorldSubtype
} from '../database/worldSubtypes'
import type { WorldSubtypeDeleteOutcome, WorldSubtypeRow } from '../database/worldSubtypes'
import {
  isPositiveInt,
  isWorldEntityType,
  parseCreateInput,
  parseUpdatePatch
} from '../validation/worldSubtypeInput'

/** 子类分类日志 scope。 */
const log = logger.scope('worldSubtypes')

/** 写操作兜底：失败只记日志并返回 fallback，绝不向渲染层抛异常。 */
function runWrite<T>(
  channel: string,
  context: Record<string, unknown>,
  fn: () => T,
  fallback: T
): T {
  try {
    const result = fn()
    log.debug(`${channel} 完成`, context)
    return result
  } catch (error) {
    // 唯一约束冲突（重名）等数据库错误在此收敛为 fallback。
    log.error(`${channel} 失败`, { ...context, error })
    return fallback
  }
}

/**
 * 子类分类 IPC：通道前缀 `worldSubtype:`。
 *
 * - worldSubtype:list          (bookId, entityType?) → WorldSubtypeRow[]
 * - worldSubtype:create        (input)              → WorldSubtypeRow | null
 * - worldSubtype:update        (id, patch)          → WorldSubtypeRow | null
 * - worldSubtype:delete        (id)                 → WorldSubtypeDeleteOutcome
 *   （`{ ok: true }` / `inUse` 占用条数 / `notCustom` / `notFound` / `failed`）
 */
export function registerWorldSubtypesIpc(): void {
  handleTrusted('worldSubtype:list', (_event, bookId: unknown, entityType: unknown) => {
    if (typeof bookId !== 'string' || bookId.trim() === '') return []
    if (entityType !== undefined && !isWorldEntityType(entityType)) return []
    return listWorldSubtypes(bookId, entityType)
  })

  handleTrusted('worldSubtype:create', (_event, input: unknown) => {
    const parsed = parseCreateInput(input)
    if (!parsed) {
      log.warn('worldSubtype:create 入参非法')
      return null
    }
    return runWrite<WorldSubtypeRow | null>(
      'worldSubtype:create',
      { bookId: parsed.bookId, entityType: parsed.entityType },
      () => createWorldSubtype(parsed),
      null
    )
  })

  handleTrusted('worldSubtype:update', (_event, id: unknown, patch: unknown) => {
    if (!isPositiveInt(id)) return null
    const parsed = parseUpdatePatch(patch)
    if (!parsed) {
      log.warn('worldSubtype:update 入参非法', { id })
      return null
    }
    return runWrite<WorldSubtypeRow | null>(
      'worldSubtype:update',
      { id },
      () => updateWorldSubtype(id, parsed),
      null
    )
  })

  handleTrusted('worldSubtype:delete', (_event, id: unknown): WorldSubtypeDeleteOutcome => {
    if (!isPositiveInt(id)) {
      log.warn('worldSubtype:delete 入参非法', { id })
      return { ok: false, reason: 'notFound' }
    }
    try {
      const result = deleteWorldSubtype(id)
      if (result.ok) log.debug('worldSubtype:delete 成功', { id })
      else log.warn('worldSubtype:delete 未删除', { id, reason: result.reason })
      return result
    } catch (error) {
      // 本模块惯例：不向渲染层抛错，未预期异常收敛为 `failed`（渲染层给通用失败提示）。
      log.error('worldSubtype:delete 失败', { id, error })
      return { ok: false, reason: 'failed' }
    }
  })
}
