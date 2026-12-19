import { BrowserWindow, ipcMain, type IpcMainEvent } from 'electron'
import { randomBytes } from 'node:crypto'
import { logger } from './logger'

/**
 * MCP 写操作专用窗口配合：
 * - 写前向渲染层发统一落盘请求并等回执（复用渲染层既有 `flushAll` 注册表）；
 * - 写后刷新渲染层（`webContents.reload()`）并等待 `did-finish-load`。
 *
 * 与窗口关闭握手（`window.ts` 的 `app:before-close` / `app:close-ready`）完全独立：
 * 使用专用通道，不影响关闭流程。
 */

const log = logger.scope('window')

/** 主进程 → 渲染层：「MCP 写前请统一落盘」，参数为请求 id。 */
const MCP_FLUSH_REQUEST_CHANNEL = 'app:mcp-flush'

/** 渲染层 → 主进程：「MCP 写前落盘完成」，参数为请求 id。 */
const MCP_FLUSH_READY_CHANNEL = 'app:mcp-flush-ready'

/** 选择存活窗口：优先聚焦窗口，否则首个未销毁窗口；无则 null。 */
export function findLiveMainWindow(): BrowserWindow | null {
  const focused = BrowserWindow.getFocusedWindow()
  if (focused && !focused.isDestroyed()) return focused
  return BrowserWindow.getAllWindows().find((win) => !win.isDestroyed()) ?? null
}

/**
 * 通知渲染层执行既有 `flushAll` 并等待回执。
 * 超时 / 渲染层发送失败 / 被中止 → 返回 false（调用方拒绝本次写操作，映射 `RENDERER_BUSY`）。
 * 窗口 / webContents 已销毁 → 视为无需落盘，返回 true。
 */
export function flushRendererForMcpWrite(
  win: BrowserWindow,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<boolean> {
  if (win.isDestroyed() || win.webContents.isDestroyed()) return Promise.resolve(true)
  if (signal?.aborted) return Promise.resolve(false)

  const contents = win.webContents
  const requestId = randomBytes(8).toString('hex')

  return new Promise<boolean>((resolve) => {
    let settled = false
    let timer: NodeJS.Timeout | null = null

    const cleanup = (): void => {
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      ipcMain.removeListener(MCP_FLUSH_READY_CHANNEL, onReady)
      signal?.removeEventListener('abort', onAbort)
    }

    const finish = (ok: boolean): void => {
      if (settled) return
      settled = true
      cleanup()
      resolve(ok)
    }

    const onReady = (event: IpcMainEvent, readyId: unknown, ok: unknown): void => {
      if (event.sender !== contents) return
      if (readyId !== requestId) return
      if (ok === false) {
        log.warn('渲染层 MCP 写前落盘报错', { requestId })
        finish(false)
        return
      }
      finish(true)
    }

    const onAbort = (): void => {
      log.warn('MCP 写前落盘等待被取消', { requestId })
      finish(false)
    }

    ipcMain.on(MCP_FLUSH_READY_CHANNEL, onReady)
    signal?.addEventListener('abort', onAbort, { once: true })
    timer = setTimeout(() => {
      log.warn('MCP 写前等待渲染层落盘超时', { timeoutMs })
      finish(false)
    }, timeoutMs)

    try {
      contents.send(MCP_FLUSH_REQUEST_CHANNEL, requestId)
    } catch (error) {
      log.warn('通知渲染层 MCP 写前落盘失败', { error })
      finish(false)
    }
  })
}

/**
 * 写后刷新渲染层并等待 `did-finish-load`；超时 / 失败只记日志并 resolve，
 * 不推翻已成功的写结果。窗口已销毁时直接跳过。
 */
export function reloadRendererForMcpWrite(win: BrowserWindow, timeoutMs: number): Promise<void> {
  if (win.isDestroyed()) return Promise.resolve()
  const contents = win.webContents
  if (contents.isDestroyed()) return Promise.resolve()

  return new Promise<void>((resolve) => {
    let settled = false
    let timer: NodeJS.Timeout | null = null

    const finish = (): void => {
      if (settled) return
      settled = true
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      contents.removeListener('did-finish-load', onLoaded)
      resolve()
    }

    const onLoaded = (): void => finish()

    contents.once('did-finish-load', onLoaded)
    timer = setTimeout(() => {
      log.warn('MCP 写后等待渲染层刷新超时', { timeoutMs })
      finish()
    }, timeoutMs)

    try {
      contents.reload()
    } catch (error) {
      log.warn('MCP 写后刷新渲染层失败', { error })
      finish()
    }
  })
}
