import { app } from 'electron'
import { handleTrusted } from './trustedSender'

/** 应用元信息 IPC：通道前缀 `app:`。版本号取自 `app.getVersion()`，不硬编码。 */
export function registerAppIpc(): void {
  handleTrusted('app:getVersion', () => app.getVersion())
}
