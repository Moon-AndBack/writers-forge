import { app, BrowserWindow } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { ProgressInfo, UpdateDownloadedEvent, UpdateInfo } from 'electron-updater'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  UPDATE_AUTO_CHECK_KEY,
  UPDATE_AUTO_DOWNLOAD_KEY,
  UPDATE_SKIPPED_VERSION_KEY,
  type UpdateErrorCode,
  type UpdateProgress,
  type UpdateState,
  type UpdateStatus
} from '../../shared/update'
import { deleteSetting, getSetting, setSetting } from '../database/settings'
import { logger } from '../logger'

/**
 * 应用内更新服务（electron-updater）。
 *
 * 设计要点：
 * - **差量优先 + 整包回退**：`disableDifferentialDownload = false`（默认值，显式声明契约）。
 *   NSIS 在存在 blockmap 且旧安装包可定位时走差量；任一前提不满足时 electron-updater
 *   自动回退整包下载，不需要业务层分支。
 * - **手动下载**：`autoDownload = false` 固定，`download()` 仅在用户触发时调用。
 * - **仅打包态启用**：`app.isPackaged && resources/app-update.yml` 同时成立才 supported，
 *   开发 / 缺更新配置时所有操作原样返回状态，不抛错。
 * - **状态广播**：任一事件更新内存状态后向全部窗口发 `update:state`；进度按 150ms 节流。
 * - **启动静默检查**：`runAutoUpdateCheck()` 受 `update:autoCheck` 控制，无更新 / 失败
 *   不向 UI 广播错误，只落日志；发现新版本仍正常广播。
 */

/** 主进程 → 渲染层：更新状态快照。 */
const UPDATE_STATE_CHANNEL = 'update:state'

/** electron-builder 生成的更新配置文件名（打包后位于 resources 根目录）。 */
const APP_UPDATE_CONFIG_FILE = 'app-update.yml'

/** 下载进度广播节流窗口（100–250ms 区间内取 150ms）。 */
const PROGRESS_BROADCAST_INTERVAL_MS = 150

/** 窗口 ready-to-show 后启动静默检查的延迟。 */
export const AUTO_UPDATE_CHECK_DELAY_MS = 10_000

/** 发布说明最大长度：异常发布物不得用超长文本撑大 IPC / 渲染层。 */
const MAX_RELEASE_NOTES_CHARS = 20_000

/** 日志 scope。 */
const log = logger.scope('updater')

/** 更新状态单例（主进程唯一真源）。 */
const state: UpdateState = {
  supported: false,
  status: 'idle',
  currentVersion: '',
  availableVersion: null,
  releaseName: null,
  releaseNotes: null,
  releaseDate: null,
  progress: null,
  errorCode: null,
  skippedVersion: null,
  autoCheck: true,
  autoDownload: false
}

let initialized = false
/** 当前自动检查是否处于静默模式（失败 / 无更新不广播）。 */
let silentCheck = false
/** 本轮检查 / 下载是否已由 error 事件处理过（避免 catch 双写）。 */
let errorHandled = false
/** 静默检查前的状态，用于失败回滚。 */
let statusBeforeCheck: UpdateStatus = 'idle'
let lastProgressBroadcastAt = 0
let progressBroadcastTimer: NodeJS.Timeout | null = null

/** 读取布尔偏好：缺省按 fallback，仅显式 `'true'` 为真。 */
function readBooleanSetting(key: string, fallback: boolean): boolean {
  const value = getSetting(key)
  return value === null ? fallback : value === 'true'
}

/** 重新读取持久化偏好 / 跳过版本（settings 缺失时保持默认值）。 */
function refreshPreferences(): void {
  try {
    state.autoCheck = readBooleanSetting(UPDATE_AUTO_CHECK_KEY, true)
    state.autoDownload = readBooleanSetting(UPDATE_AUTO_DOWNLOAD_KEY, false)
    state.skippedVersion = getSetting(UPDATE_SKIPPED_VERSION_KEY)
  } catch (error) {
    // 数据库尚未就绪 / 已关闭时不得阻断更新服务：保留内存值。
    log.warn('读取更新偏好失败，沿用内存值', { error: errorText(error) })
  }
}

/** 当前状态快照（进度对象复制，避免调用方改到内部状态）。 */
export function getUpdateState(): UpdateState {
  refreshPreferences()
  return snapshot()
}

/** 内部快照。 */
function snapshot(): UpdateState {
  return {
    ...state,
    progress: state.progress ? { ...state.progress } : null
  }
}

/** 向全部窗口广播当前状态；窗口 / webContents 已销毁时跳过。 */
function broadcast(): void {
  // 状态转移优先：取消挂起的进度尾包，避免「已下载完成」后又被旧进度覆盖。
  if (progressBroadcastTimer) {
    clearTimeout(progressBroadcastTimer)
    progressBroadcastTimer = null
  }

  const payload = snapshot()
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed() || win.webContents.isDestroyed()) continue
    try {
      win.webContents.send(UPDATE_STATE_CHANNEL, payload)
    } catch (error) {
      log.warn('更新状态广播失败', { error: errorText(error) })
    }
  }
}

/** 进度节流广播：窗口内合并，尾包保证最后一次进度可见。 */
function broadcastProgress(): void {
  const now = Date.now()
  const elapsed = now - lastProgressBroadcastAt
  if (elapsed >= PROGRESS_BROADCAST_INTERVAL_MS) {
    lastProgressBroadcastAt = now
    broadcast()
    return
  }
  if (progressBroadcastTimer) return
  progressBroadcastTimer = setTimeout(() => {
    progressBroadcastTimer = null
    lastProgressBroadcastAt = Date.now()
    broadcast()
  }, PROGRESS_BROADCAST_INTERVAL_MS - elapsed)
}

/** 统一错误文本提取（仅落日志，不发给渲染层）。 */
function errorText(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  try {
    return JSON.stringify(error)
  } catch {
    return String(error)
  }
}

/** 将 electron-updater / 网络异常归一化为稳定错误码。 */
function mapUpdateError(error: unknown): UpdateErrorCode {
  const message = errorText(error).toLowerCase()
  if (
    /net::err|enotfound|eai_again|etimedout|econnrefused|econnreset|internet_disconnected|socket hang up|network error/.test(
      message
    )
  ) {
    return 'network'
  }
  if (/404/.test(message) || /latest\.yml.*not found/.test(message)) return 'not-found'
  if (/sha512|checksum|integrity/.test(message)) return 'checksum'
  if (/signature|code sign/.test(message)) return 'signature'
  if (/enospc|eacces|eperm|no space|disk full|permission denied/.test(message)) return 'disk'
  if (/\b(?:401|403|429|5\d\d)\b|http error|status code/.test(message)) return 'http'
  return 'unknown'
}

/** 更新信息 → 状态字段（版本 / 名称 / 说明 / 日期）。 */
function applyUpdateInfo(info: UpdateInfo): void {
  state.availableVersion = info.version
  state.releaseName = info.releaseName ?? null
  state.releaseNotes = normalizeReleaseNotes(info.releaseNotes)
  state.releaseDate = info.releaseDate ?? null
}

/**
 * 发布说明归一化：原文为 Markdown（由 latest.yml 的 releaseNotes 提供；Atom 回退可能为 HTML），
 * 数组拼接，超长截断；此处不改写格式，由渲染层安全渲染。
 */
function normalizeReleaseNotes(notes: UpdateInfo['releaseNotes']): string | null {
  if (notes === null || notes === undefined) return null
  const text =
    typeof notes === 'string'
      ? notes
      : notes
          .map((entry) => [entry.version, entry.note].filter((part) => part !== null).join('\n'))
          .join('\n\n')
  if (text === '') return null
  return text.length > MAX_RELEASE_NOTES_CHARS ? text.slice(0, MAX_RELEASE_NOTES_CHARS) : text
}

/** 清空「可下载」相关字段（无更新 / 重新检查时）。 */
function clearAvailableInfo(): void {
  state.availableVersion = null
  state.releaseName = null
  state.releaseNotes = null
  state.releaseDate = null
  state.progress = null
}

/** 错误处理：静默检查只落日志并回滚状态；手动操作广播错误码。 */
function handleError(error: unknown): void {
  errorHandled = true
  const code = mapUpdateError(error)
  log.warn('更新流程失败', { code, message: errorText(error) })

  if (silentCheck) {
    state.status = statusBeforeCheck
    state.errorCode = null
    state.progress = null
    return
  }

  state.status = 'error'
  state.errorCode = code
  state.progress = null
  broadcast()
}

/** 接线 electron-updater 事件（init 时注册一次）。 */
function registerUpdaterEvents(): void {
  // electron-updater 的事件名为 checking-for-update（任务描述中的 checking）。
  autoUpdater.on('checking-for-update', () => {
    state.status = 'checking'
    state.errorCode = null
    state.progress = null
    if (!silentCheck) broadcast()
  })

  autoUpdater.on('update-available', (info: UpdateInfo) => {
    applyUpdateInfo(info)
    state.errorCode = null
    state.progress = null
    state.status = state.skippedVersion === info.version ? 'skipped' : 'available'
    // 发现新版本始终广播：静默检查只隐藏「无更新 / 失败」，不隐藏可更新提示。
    broadcast()
    log.info('发现新版本', { version: info.version, skipped: state.status === 'skipped' })
  })

  autoUpdater.on('update-not-available', () => {
    clearAvailableInfo()
    state.errorCode = null
    state.status = silentCheck ? statusBeforeCheck : 'up-to-date'
    if (!silentCheck) broadcast()
    log.info('当前已是最新版本', { currentVersion: state.currentVersion })
  })

  autoUpdater.on('download-progress', (progress: ProgressInfo) => {
    state.status = 'downloading'
    const next: UpdateProgress = {
      percent: progress.percent,
      transferred: progress.transferred,
      total: progress.total,
      bytesPerSecond: progress.bytesPerSecond
    }
    state.progress = next
    broadcastProgress()
  })

  autoUpdater.on('update-downloaded', (event: UpdateDownloadedEvent) => {
    applyUpdateInfo(event)
    state.status = 'downloaded'
    state.errorCode = null
    if (state.progress) state.progress = { ...state.progress, percent: 100 }
    broadcast()
    log.info('更新已下载，等待安装', { version: event.version })
  })

  autoUpdater.on('error', (error: Error) => {
    handleError(error)
  })
}

/** 初始化更新服务：配置 autoUpdater、读取 settings、接线事件（幂等）。 */
export function initUpdater(): void {
  if (initialized) return
  initialized = true

  state.currentVersion = app.getVersion()
  state.supported =
    app.isPackaged && existsSync(join(process.resourcesPath, APP_UPDATE_CONFIG_FILE))
  refreshPreferences()
  if (!state.supported) state.status = 'unsupported'

  // 升级方向固定：只升不降、不接收预发布版；禁用 web installer（签名保证弱）。
  autoUpdater.allowDowngrade = false
  autoUpdater.allowPrerelease = false
  autoUpdater.disableWebInstaller = true
  // 手动下载 / 手动安装：不在 check 后自动下载，也不在退出时静默安装。
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  // 差量优先：保留 electron-updater 默认行为，blockmap / 旧包任一不可用时自动整包回退。
  autoUpdater.disableDifferentialDownload = false
  autoUpdater.logger = log

  registerUpdaterEvents()

  log.info('更新服务已初始化', {
    supported: state.supported,
    currentVersion: state.currentVersion,
    autoCheck: state.autoCheck
  })
}

/** 检查更新（手动入口；错误写回状态）。 */
export async function checkForUpdates(): Promise<UpdateState> {
  return runCheck(false)
}

/** 启动静默检查：受 `update:autoCheck` 控制，失败 / 无更新只落日志。 */
export async function runAutoUpdateCheck(): Promise<void> {
  try {
    refreshPreferences()
    if (!state.supported) {
      log.debug('更新检查跳过：当前构建不支持应用内更新')
      return
    }
    if (!state.autoCheck) {
      log.debug('更新检查跳过：update:autoCheck 已关闭')
      return
    }
    if (BrowserWindow.getAllWindows().length === 0) {
      log.debug('更新检查跳过：无可用窗口')
      return
    }
    await runCheck(true)
  } catch (error) {
    // runCheck 内部已兜底；这里只防御 refreshPreferences 等意外异常。
    log.warn('启动自动更新检查失败（静默）', { error: errorText(error) })
  }
}

/** 检查实现：`silent` 为 true 时不广播 checking / up-to-date / error。 */
async function runCheck(silent: boolean): Promise<UpdateState> {
  refreshPreferences()
  if (
    !state.supported ||
    state.status === 'checking' ||
    state.status === 'downloading' ||
    state.status === 'downloaded'
  ) {
    return snapshot()
  }

  statusBeforeCheck = state.status
  silentCheck = silent
  errorHandled = false
  state.status = 'checking'
  state.errorCode = null
  state.progress = null
  if (!silent) broadcast()

  try {
    await autoUpdater.checkForUpdates()
  } catch (error) {
    // error 事件通常已先一步写回状态；仅在事件未触发时兜底，避免双写。
    if (silent) {
      if (!errorHandled) {
        state.status = statusBeforeCheck
        state.errorCode = null
        state.progress = null
      }
    } else if (!errorHandled) {
      handleError(error)
    }
  } finally {
    silentCheck = false
  }

  return snapshot()
}

/** 手动下载更新（差量优先，失败由 electron-updater 自动回退整包）。 */
export async function downloadUpdate(): Promise<UpdateState> {
  refreshPreferences()
  if (
    !state.supported ||
    state.availableVersion === null ||
    state.status === 'downloading' ||
    state.status === 'downloaded'
  ) {
    return snapshot()
  }

  state.status = 'downloading'
  state.errorCode = null
  state.progress = null
  errorHandled = false
  broadcast()

  try {
    await autoUpdater.downloadUpdate()
  } catch (error) {
    if (!errorHandled) handleError(error)
  }
  return snapshot()
}

/** 安装已下载更新：延迟一 tick 让 IPC 先回包，再走 quitAndInstall。 */
export function installUpdate(): boolean {
  if (!state.supported || state.status !== 'downloaded') return false

  log.info('请求退出并安装更新', { version: state.availableVersion })
  // 延迟调用：ipcMain.handle 的返回值需要先发出，否则窗口会先被关闭。
  setTimeout(() => {
    try {
      // isSilent=false（保留 NSIS 安装界面）；isForceRunAfter=true（安装后重启应用）。
      // 关窗仍会经过 window.ts 的落盘闸门，渲染层 flush 完成后才真正退出。
      autoUpdater.quitAndInstall(false, true)
    } catch (error) {
      handleError(error)
    }
  }, 200)
  return true
}

/** 跳过指定版本（仅接受当前可用版本；写入 settings 后同步状态）。 */
export function skipVersion(version?: unknown): UpdateState {
  refreshPreferences()
  if (!state.supported || state.availableVersion === null) return snapshot()

  const target =
    typeof version === 'string' && version.trim() !== '' ? version.trim() : state.availableVersion
  if (target !== state.availableVersion || target.length > 64) {
    log.warn('跳过版本请求被拒绝', { version: target })
    return snapshot()
  }

  try {
    setSetting(UPDATE_SKIPPED_VERSION_KEY, target)
  } catch (error) {
    log.error('写入跳过版本失败', { error: errorText(error) })
    return snapshot()
  }

  state.skippedVersion = target
  if (state.status === 'available') state.status = 'skipped'
  broadcast()
  log.info('已跳过版本', { version: target })
  return snapshot()
}

/** 清除跳过版本；若当前正因跳过而隐藏更新，恢复为 available。 */
export function clearSkippedVersion(): UpdateState {
  refreshPreferences()
  if (state.skippedVersion === null) return snapshot()

  try {
    deleteSetting(UPDATE_SKIPPED_VERSION_KEY)
  } catch (error) {
    log.error('清除跳过版本失败', { error: errorText(error) })
    return snapshot()
  }

  state.skippedVersion = null
  if (state.status === 'skipped' && state.availableVersion !== null) {
    state.status = 'available'
  }
  broadcast()
  log.info('已清除跳过版本')
  return snapshot()
}
