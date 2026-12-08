import { ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'
import type { UpdateApi, UpdateState, UpdateStatus } from '../types/update'

/**
 * preload · 应用内更新通道（`update:*`）。
 *
 * 签名真源为 `types/update.d.ts` 的 `UpdateApi`，此处以 `satisfies` 结构校验。
 *
 * `update:state` 订阅沿用 `api/onedrive.ts` 范式：`ipcRenderer.on` 只在模块顶层注册一次，
 * 用 `Set` 向多个订阅者分发，避免重复注册 / 无法退订。
 */

const UPDATE_STATE_CHANNEL = 'update:state'

const VALID_STATUSES: ReadonlySet<string> = new Set<UpdateStatus>([
  'idle',
  'checking',
  'available',
  'skipped',
  'downloading',
  'downloaded',
  'up-to-date',
  'error',
  'unsupported'
])

/** 订阅者集合（模块单例；`onState` 只做 add / delete）。 */
const stateListeners = new Set<(state: UpdateState) => void>()

/** 主进程载荷校验：状态枚举与最小字段不合法即丢弃。 */
function readUpdateState(value: unknown): UpdateState | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (typeof record.supported !== 'boolean') return null
  if (typeof record.status !== 'string' || !VALID_STATUSES.has(record.status)) return null
  if (typeof record.currentVersion !== 'string') return null
  return value as UpdateState
}

ipcRenderer.on(UPDATE_STATE_CHANNEL, (_event: IpcRendererEvent, payload: unknown) => {
  const state = readUpdateState(payload)
  if (state === null) return
  // 复制再遍历：允许订阅者回调内部退订 / 新增订阅。
  for (const listener of [...stateListeners]) {
    try {
      listener(state)
    } catch {
      // preload 无日志落盘通道；单个订阅者异常不得阻断其它订阅者。
    }
  }
})

export const updateApi = {
  getState: () => ipcRenderer.invoke('update:getState'),
  check: () => ipcRenderer.invoke('update:check'),
  download: () => ipcRenderer.invoke('update:download'),
  install: () => ipcRenderer.invoke('update:install'),
  skip: (version) => ipcRenderer.invoke('update:skip', version),
  clearSkip: () => ipcRenderer.invoke('update:clearSkip'),
  onState: (callback) => {
    stateListeners.add(callback)
    return () => {
      stateListeners.delete(callback)
    }
  }
} satisfies UpdateApi
