import { ipcRenderer } from 'electron'
import type { Api } from '../types/window'

/**
 * preload · 应用核心通道（`app:*`）。
 *
 * 自 `index.ts` 拆出（§3 单文件 ≤500 行）。签名真源为 `types/window.d.ts` 的
 * `Api['app']`。
 */

/** 应用级通道：版本号读取与关闭前落盘流程 */
export const appApi = {
  /** 应用版本号（主进程 `app.getVersion()`，不硬编码） */
  getVersion: (): Promise<string> => ipcRenderer.invoke('app:getVersion'),
  /** 订阅「即将关闭」通知，返回取消订阅函数（内部 removeListener，不暴露 ipcRenderer） */
  onBeforeClose: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('app:before-close', listener)
    return () => {
      ipcRenderer.removeListener('app:before-close', listener)
    }
  },
  /** 落盘完成回执；主进程收到后才关窗（约 3 秒未回执则超时强制关闭） */
  notifyCloseReady: (): void => {
    ipcRenderer.send('app:close-ready')
  },
  /** 订阅「MCP 写前统一落盘」请求（参数为请求 id），返回取消订阅函数 */
  onMcpFlush: (callback: (requestId: string) => void): (() => void) => {
    const listener = (_event: unknown, requestId: unknown): void => {
      if (typeof requestId === 'string') callback(requestId)
    }
    ipcRenderer.on('app:mcp-flush', listener)
    return () => {
      ipcRenderer.removeListener('app:mcp-flush', listener)
    }
  },
  /** MCP 写前落盘完成回执（带回请求 id 与是否成功） */
  notifyMcpFlushReady: (requestId: string, ok: boolean): void => {
    ipcRenderer.send('app:mcp-flush-ready', requestId, ok)
  }
} satisfies Api['app']
