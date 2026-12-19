import { handleTrusted } from './trustedSender'
import { logger } from '../logger'
import {
  checkForUpdates,
  clearSkippedVersion,
  downloadUpdate,
  getUpdateState,
  installUpdate,
  skipVersion
} from '../updater'

/**
 * 应用内更新 IPC（通道前缀 `update:`）。
 *
 * - update:getState   ()            → UpdateState
 * - update:check      ()            → UpdateState（手动检查；失败写入 errorCode）
 * - update:download   ()            → UpdateState（手动下载；差量优先，自动整包回退）
 * - update:install    ()            → boolean（仅在 update-downloaded 后为 true）
 * - update:skip       (version?)    → UpdateState（跳过当前可用版本）
 * - update:clearSkip  ()            → UpdateState
 * 推送（主进程 → 渲染层）：
 * - update:state      UpdateState   （由 `main/updater` 广播；进度约 150ms 节流）
 *
 * 所有通道在「不支持 / 状态不满足」时返回当前状态或 false，不抛错，避免 UI 需区分异常。
 */

const log = logger.scope('update:ipc')

/** 注册更新域 IPC。 */
export function registerUpdateIpc(): void {
  handleTrusted('update:getState', () => getUpdateState())

  handleTrusted('update:check', async () => {
    const state = await checkForUpdates()
    log.info('手动检查更新完成', { status: state.status, version: state.availableVersion })
    return state
  })

  handleTrusted('update:download', async () => {
    const state = await downloadUpdate()
    log.info('手动下载更新完成', { status: state.status, version: state.availableVersion })
    return state
  })

  handleTrusted('update:install', () => {
    const accepted = installUpdate()
    log.info('安装更新请求', { accepted })
    return accepted
  })

  handleTrusted('update:skip', (_event, version: unknown) => skipVersion(version))

  handleTrusted('update:clearSkip', () => clearSkippedVersion())
}
