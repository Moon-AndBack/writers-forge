import { ipcRenderer } from 'electron'
import type { Api } from '../types/window'

/**
 * preload · 设置域通道（`settings:*`）。
 *
 * 自 `index.ts` 拆出（§3 单文件 ≤500 行）。签名真源为 `types/window.d.ts` 的
 * `Api['settings']`，此处以 `satisfies` 结构校验。
 */
export const settingsApi = {
  get: (key: string): Promise<string | null> => ipcRenderer.invoke('settings:get', key),
  set: (key: string, value: string): Promise<boolean> =>
    ipcRenderer.invoke('settings:set', key, value),
  getMany: (keys: string[]): Promise<Record<string, string | null>> =>
    ipcRenderer.invoke('settings:getMany', keys),
  all: (): Promise<Record<string, string>> => ipcRenderer.invoke('settings:all'),
  remove: (key: string): Promise<boolean> => ipcRenderer.invoke('settings:delete', key)
} satisfies Api['settings']
