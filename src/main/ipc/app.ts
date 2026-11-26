import { app, ipcMain } from 'electron'

/** 应用元信息 IPC：通道前缀 `app:`。版本号取自 `app.getVersion()`，不硬编码。 */
export function registerAppIpc(): void {
  ipcMain.handle('app:getVersion', () => app.getVersion())
}
