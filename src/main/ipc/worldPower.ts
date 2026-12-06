import { ipcMain } from 'electron'
import { logger } from '../logger'
import { getWorldPowerStructure } from '../database/worldPowerStructureRead'
import { saveWorldPowerStructure } from '../database/worldPowerStructureWrite'
import {
  isWorldPowerMainType,
  isWorldPowerPlugin,
  isWorldPowerRealmType,
  type WorldPowerPlugin,
  type WorldPowerRealmInput,
  type WorldPowerSaveResult,
  type WorldPowerStructureInput
} from '../../shared/powerSystem'
import { isRecord } from './worldSubtypeFields'

/**
 * 境界体系结构 IPC：通道前缀 `worldPower:`。
 *
 * - `worldPower:getStructure`  (entityId)          → WorldPowerStructure | null
 *   （实体不存在 / 非境界体系返回 null；未配置返回 configured=false 的空结构）
 * - `worldPower:saveStructure` (entityId, input)   → WorldPowerSaveResult
 *   （整体替换；父环 / 唯一名额 / 名称等校验失败返回 issues，不抛异常）
 *
 * 体系与角色 / 势力等其它实体的关系仍走 `worldEntity:*Refs`；本通道只处理
 * 体系自身的「主大类 + 附加机制 + 境界列表」。渲染层 UI 由后续批次接入。
 */

const log = logger.scope('worldPower')

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

function readRealmInput(value: unknown): WorldPowerRealmInput | null {
  if (!isRecord(value) || typeof value.name !== 'string') return null
  const realm: WorldPowerRealmInput = { name: value.name }

  if (value.sortOrder !== undefined) {
    if (!Number.isInteger(value.sortOrder) || (value.sortOrder as number) < 0) return null
    realm.sortOrder = value.sortOrder as number
  }
  if (value.realmType !== undefined) {
    if (!isWorldPowerRealmType(value.realmType)) return null
    realm.realmType = value.realmType
  }
  if (value.parentIndex !== undefined) {
    if (value.parentIndex !== null && !Number.isInteger(value.parentIndex)) return null
    realm.parentIndex = value.parentIndex as number | null
  }
  if (value.requirements !== undefined) {
    if (typeof value.requirements !== 'string') return null
    realm.requirements = value.requirements
  }
  if (value.cost !== undefined) {
    if (typeof value.cost !== 'string') return null
    realm.cost = value.cost
  }
  if (value.uniqueSlot !== undefined) {
    if (typeof value.uniqueSlot !== 'boolean') return null
    realm.uniqueSlot = value.uniqueSlot
  }
  return realm
}

function parseStructureInput(value: unknown): WorldPowerStructureInput | null {
  if (!isRecord(value)) return null
  if (!isWorldPowerMainType(value.mainType)) return null
  if (!Array.isArray(value.plugins)) return null
  if (!value.plugins.every((plugin) => isWorldPowerPlugin(plugin))) return null
  const plugins = value.plugins as WorldPowerPlugin[]
  if (!Array.isArray(value.realms)) return null

  const realms: WorldPowerRealmInput[] = []
  for (const item of value.realms) {
    const realm = readRealmInput(item)
    if (!realm) return null
    realms.push(realm)
  }

  return {
    mainType: value.mainType,
    plugins,
    realms
  }
}

export function registerWorldPowerIpc(): void {
  ipcMain.handle('worldPower:getStructure', (_event, entityId: unknown) => {
    if (!isPositiveInt(entityId)) return null
    return getWorldPowerStructure(entityId)
  })

  ipcMain.handle('worldPower:saveStructure', (_event, entityId: unknown, input: unknown) => {
    if (!isPositiveInt(entityId)) {
      return {
        ok: false,
        structure: null,
        issues: [{ code: 'entityNotFound' }]
      } satisfies WorldPowerSaveResult
    }
    const parsed = parseStructureInput(input)
    if (!parsed) {
      log.warn('worldPower:saveStructure 入参非法', { entityId })
      return {
        ok: false,
        structure: null,
        issues: [{ code: 'inputInvalid' }]
      } satisfies WorldPowerSaveResult
    }
    try {
      const result = saveWorldPowerStructure(entityId, parsed)
      if (result.ok) {
        log.debug('worldPower:saveStructure 完成', {
          entityId,
          realmCount: result.structure?.realms.length ?? 0
        })
      } else {
        log.warn('worldPower:saveStructure 校验失败', {
          entityId,
          issues: result.issues.map((issue) => issue.code)
        })
      }
      return result
    } catch (error) {
      log.error('worldPower:saveStructure 失败', { entityId, error })
      throw error
    }
  })
}
