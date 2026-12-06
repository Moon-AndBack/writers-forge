import { ipcRenderer } from 'electron'
import type { Api } from '../types/window'

/**
 * preload · 境界体系结构通道（`worldPower:*`）。
 *
 * 与 `worldEntity` 分离：体系内部结构（主大类 / 附加机制 / 境界列表）走本前缀，
 * 实体本身与通用关系仍走 `worldEntity:*`。签名真源为 `Api['worldPower']`，
 * 此处以 `satisfies` 结构校验。
 */
export const worldPowerApi = {
  getStructure: (entityId) => ipcRenderer.invoke('worldPower:getStructure', entityId),
  saveStructure: (entityId, input) =>
    ipcRenderer.invoke('worldPower:saveStructure', entityId, input)
} satisfies Api['worldPower']
