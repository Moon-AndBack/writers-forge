import { handleTrusted } from './trustedSender'
import { logger } from '../logger'
import { getDb } from '../database'
import {
  addWorldRef,
  listRefsByBook,
  listSemanticCodes,
  listWorldRefs,
  listWorldRefsTo,
  removeWorldRef,
  updateWorldRef
} from '../database/worldRefs'
import { isRecord } from './worldSubtypeFields'
import {
  isPositiveInt,
  parseRefInput,
  parseRefPatch,
  readFilterCode,
  readFilterCodes
} from '../validation/worldRefInput'
import { createSanitizedIpcError } from './sanitizedError'

/**
 * 统一设定库 IPC · **通用引用**（第 7 批自 `worldEntities.ts` 拆出，§3 单文件 ≤500 行）。
 *
 * 通道沿用既有 `worldEntity:` 前缀（与 `worldEntity:listRefs` 一致；brief 中写作
 * `worldRef:*`，此处按「现有风格扩展」的要求统一前缀）。
 *
 * - worldEntity:listRefs           (id, semanticCode?)  → WorldRefRow[]（出边）
 * - worldEntity:listIncomingRefs   (id, semanticCode?)  → WorldRefRow[]（入边）
 * - worldEntity:listSemanticCodes  ()                   → WorldSemanticCodeRow[]
 * - worldEntity:listRefsByBook     ({ bookId, codes? }) → BookRefRow[]（refs-only）
 * - worldEntity:addRef             (input)              → WorldRefRow | null
 * - worldEntity:updateRef          (id, patch)          → WorldRefRow | null
 * - worldEntity:removeRef          (id)                 → boolean
 *
 * 入参校验口径：非法一律返回 `[]` / `null` / `false`，**不抛异常**；
 * 语义码是否存在、两端是否同书 / 未软删 / 非自指由数据层复核。
 */

/** 统一设定库日志 scope（与 `worldEntities.ts` 同名，便于日志按域聚类）。 */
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

/** 注册通用引用通道（由 `registerWorldEntitiesIpc` 末尾调用）。 */
export function registerWorldRefsIpc(): void {
  handleTrusted('worldEntity:listRefs', (_event, id: unknown, semanticCode: unknown) => {
    if (!isPositiveInt(id)) return []
    return listWorldRefs(id, readFilterCode(semanticCode))
  })

  handleTrusted('worldEntity:listIncomingRefs', (_event, id: unknown, semanticCode: unknown) => {
    if (!isPositiveInt(id)) return []
    return listWorldRefsTo(id, readFilterCode(semanticCode))
  })

  handleTrusted('worldEntity:listSemanticCodes', () => listSemanticCodes())

  handleTrusted('worldEntity:listRefsByBook', (_event, input: unknown) => {
    if (!isRecord(input)) return []
    const bookId = typeof input.bookId === 'string' ? input.bookId.trim() : ''
    if (bookId === '') return []
    const codes = readFilterCodes(input.codes)
    if (codes === null) return []
    return listRefsByBook(getDb(), bookId, codes)
  })

  handleTrusted('worldEntity:addRef', (_event, input: unknown) => {
    const parsed = parseRefInput(input)
    if (!parsed) {
      log.warn('worldEntity:addRef 入参非法')
      return null
    }
    return runWrite('worldEntity:addRef', { fromId: parsed.fromId }, () => addWorldRef(parsed))
  })

  handleTrusted('worldEntity:updateRef', (_event, id: unknown, patch: unknown) => {
    if (!isPositiveInt(id)) return null
    const parsed = parseRefPatch(patch)
    if (!parsed) {
      log.warn('worldEntity:updateRef 入参非法', { id })
      return null
    }
    return runWrite('worldEntity:updateRef', { id }, () => updateWorldRef(id, parsed))
  })

  handleTrusted('worldEntity:removeRef', (_event, id: unknown) => {
    if (!isPositiveInt(id)) return false
    return runWrite('worldEntity:removeRef', { id }, () => removeWorldRef(id))
  })
}
