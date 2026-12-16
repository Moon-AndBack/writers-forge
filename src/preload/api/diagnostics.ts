import { ipcRenderer } from 'electron'
import type { DiagnosticsReport } from '../../main/database/diagnostics'
import type { Api } from '../types/window'

/**
 * preload · 数据健康自检通道（`diagnostics:*`）。
 *
 * 自 `index.ts` 拆出（§3 单文件 ≤500 行）。签名真源为 `types/window.d.ts` 的
 * `Api['diagnostics']`，此处以 `satisfies` 结构校验。
 */
export const diagnosticsApi = {
  get: (): Promise<DiagnosticsReport> => ipcRenderer.invoke('diagnostics:get')
} satisfies Api['diagnostics']
