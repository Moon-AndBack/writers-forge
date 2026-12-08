/**
 * preload 类型域 · **应用内更新**（`update:*` 通道 + `update:state` 订阅）。
 *
 * 状态 / 错误码的单一真源为 `src/shared/update.ts`；此处只组装 preload 暴露面，
 * 经 `import type` 复用，不镜像字段。UI 批次可直接从 shared 取 `UPDATE_RELEASES_URL`
 * 作为「手动下载」回退入口。
 */

import type {
  UpdateErrorCode,
  UpdateProgress,
  UpdateState,
  UpdateStatus
} from '../../shared/update'

export type { UpdateErrorCode, UpdateProgress, UpdateState, UpdateStatus }

/** 状态订阅退订函数（组件卸载时必调）。 */
export type UpdateStateUnsubscribe = () => void

/**
 * 更新域 preload 暴露面（挂载于 `window.api.update`）。
 *
 * 通道对应关系见 `main/ipc/update.ts` 文件头注释，两侧须同步。
 */
export interface UpdateApi {
  /** 读取当前完整状态（同时刷新 settings 中的 autoCheck / autoDownload / skippedVersion）。 */
  getState: () => Promise<UpdateState>
  /** 手动检查更新；失败写入 `status='error'` + `errorCode`，不抛异常。 */
  check: () => Promise<UpdateState>
  /** 手动下载已发现的新版本；差量优先，electron-updater 自动整包回退。 */
  download: () => Promise<UpdateState>
  /** 安装已下载更新（应用会退出并重启）；仅 `status='downloaded'` 时返回 true。 */
  install: () => Promise<boolean>
  /** 跳过当前可用版本；`version` 省略时取 `availableVersion`，不匹配则忽略。 */
  skip: (version?: string) => Promise<UpdateState>
  /** 清除已跳过版本（恢复可更新提示）。 */
  clearSkip: () => Promise<UpdateState>
  /** 订阅状态推送（检查 / 下载进度 / 完成 / 错误），返回退订函数。 */
  onState: (callback: (state: UpdateState) => void) => UpdateStateUnsubscribe
}
