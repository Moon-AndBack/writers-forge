import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { logger } from '../logger'
import { isAppNavigation } from '../security'

/** IPC 来源校验日志 scope。 */
const log = logger.scope('ipc')

/** 读取发送方帧 URL；帧已销毁等异常场景回退 null（仅用于日志）。 */
function senderUrl(event: IpcMainInvokeEvent | IpcMainEvent): string | null {
  try {
    return event.senderFrame?.url ?? null
  } catch {
    return null
  }
}

/**
 * 判定 IPC 事件是否来自应用自身的可信来源。三条同时满足才放行：
 *
 * 1. `event.sender` 存在且未销毁；
 * 2. `event.senderFrame` 存在且就是 `event.sender.mainFrame`（拒绝 iframe / 子帧调用）；
 * 3. 主框架 URL 属于应用自身来源——复用导航守卫的 `isAppNavigation`：开发态为
 *    dev server 同源，生产态为打包入口 `renderer/index.html`，不另立一套规则。
 *
 * `senderFrame` 在 webContents 销毁等场景可能为 null，一律按不可信拒绝。
 */
export function isTrustedSender(event: IpcMainInvokeEvent | IpcMainEvent): boolean {
  try {
    const sender = event.sender
    if (!sender || sender.isDestroyed()) return false

    const frame = event.senderFrame
    if (!frame || frame !== sender.mainFrame) return false

    return isAppNavigation(frame.url, process.env['ELECTRON_RENDERER_URL'])
  } catch {
    // 访问已销毁帧的属性可能抛错：安全侧一律拒绝。
    return false
  }
}

/**
 * `ipcMain.handle` 的可信来源包装：来源不可信时记日志并直接返回 undefined
 * （不执行原 listener）；可信时以原参数调用 listener。
 */
export function handleTrusted<TArgs extends unknown[], TResult>(
  channel: string,
  listener: (event: IpcMainInvokeEvent, ...args: TArgs) => TResult
): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedSender(event)) {
      log.warn('已拒绝不可信来源的 IPC 调用', { channel, senderUrl: senderUrl(event) })
      return undefined
    }
    return listener(event, ...(args as TArgs))
  })
}

/**
 * `ipcMain.on` 的可信来源包装：来源不可信时记日志并丢弃消息；
 * 可信时以原参数调用 listener。
 */
export function onTrusted<TArgs extends unknown[]>(
  channel: string,
  listener: (event: IpcMainEvent, ...args: TArgs) => void
): void {
  ipcMain.on(channel, (event, ...args) => {
    if (!isTrustedSender(event)) {
      log.warn('已拒绝不可信来源的 IPC 消息', { channel, senderUrl: senderUrl(event) })
      return
    }
    listener(event, ...(args as TArgs))
  })
}
