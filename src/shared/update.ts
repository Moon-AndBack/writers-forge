/**
 * 应用内更新域跨进程契约（主进程 / preload / 渲染层共用）。
 *
 * - settings 键名在此收口，避免主进程与渲染层各写一份字符串；
 * - 状态 / 错误码为 IPC 与 UI 的唯一枚举真源；
 * - `UPDATE_RELEASES_URL` 为「手动下载」回退入口（差量下载失败或用户主动前往发布页）。
 */

/** 启动自动检查开关（渲染层可写；缺省开启）。 */
export const UPDATE_AUTO_CHECK_KEY = 'update:autoCheck'

/** 自动下载开关（预留；当前版本固定手动下载，不消费该键）。 */
export const UPDATE_AUTO_DOWNLOAD_KEY = 'update:autoDownload'

/** 用户跳过的版本号（仅主进程写；渲染层经更新状态读取）。 */
export const UPDATE_SKIPPED_VERSION_KEY = 'update:skippedVersion'

/** 发布页：整包手动下载 / 更新日志入口。 */
export const UPDATE_RELEASES_URL = 'https://github.com/Moon-AndBack/writers-forge/releases'

/** 更新流程状态。`skipped` 表示发现新版本但用户已跳过该版本。 */
export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'skipped'
  | 'downloading'
  | 'downloaded'
  | 'up-to-date'
  | 'error'
  | 'unsupported'

/**
 * 可预期错误的归一化错误码（英文技术 message 不进渲染层，由 UI 走 i18n 映射）。
 *
 * - `network`：断网 / DNS / 超时 / 连接重置；
 * - `http`：非 404 的 HTTP 状态（401 / 403 / 429 / 5xx 等）；
 * - `not-found`：发布物或 latest.yml 404；
 * - `checksum`：sha512 校验失败；
 * - `signature`：安装包签名校验失败；
 * - `disk`：磁盘空间 / 文件权限；
 * - `unknown`：未归类的意外异常。
 */
export type UpdateErrorCode =
  'network' | 'http' | 'not-found' | 'checksum' | 'signature' | 'disk' | 'unknown'

/** 下载进度快照（节流后推送，约 150ms 一次）。 */
export interface UpdateProgress {
  /** 0–100。 */
  percent: number
  /** 已传输字节。 */
  transferred: number
  /** 总字节；未知时为 0。 */
  total: number
  /** 瞬时速度（字节 / 秒）。 */
  bytesPerSecond: number
}

/** 更新服务完整状态（`update:getState` 返回值 / `update:state` 推送载荷）。 */
export interface UpdateState {
  /** 仅打包态且 `resources/app-update.yml` 存在时为 true。 */
  supported: boolean
  status: UpdateStatus
  /** 当前应用版本（`app.getVersion()`）。 */
  currentVersion: string
  /** 发现的新版本号；无更新时为 null。 */
  availableVersion: string | null
  releaseName: string | null
  /** 发布说明原文为 Markdown（由 latest.yml 的 releaseNotes 提供；Atom 回退可能为 HTML），数组拼接、超长截断。 */
  releaseNotes: string | null
  releaseDate: string | null
  progress: UpdateProgress | null
  errorCode: UpdateErrorCode | null
  /** 用户跳过的版本（持久化于 settings；仅主进程可写）。 */
  skippedVersion: string | null
  /** 启动自动检查开关（来自 settings，缺省 true）。 */
  autoCheck: boolean
  /** 自动下载开关（预留字段；当前实现固定 false，始终手动下载）。 */
  autoDownload: boolean
}
