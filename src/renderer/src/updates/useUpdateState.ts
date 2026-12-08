import { useCallback, useSyncExternalStore } from 'react'
import type { UpdateState } from '../../../shared/update'
import { applyUpdateState, getUpdateSnapshot, subscribeUpdateStore } from './updateStore'

/** 更新面板消费的状态与动作（动作均不抛错，失败由主进程写回 error 状态）。 */
export interface UpdateController {
  /** 当前完整状态（含进度 / 错误码 / 跳过版本）。 */
  state: UpdateState
  /** 手动检查更新。 */
  check: () => Promise<void>
  /** 手动下载已发现的新版本（差量优先，自动整包回退）。 */
  download: () => Promise<void>
  /** 重启并安装已下载更新；仅在 `downloaded` 状态生效。 */
  install: () => Promise<void>
  /** 跳过当前可用版本；省略版本号时主进程取 `availableVersion`。 */
  skip: (version?: string) => Promise<void>
  /** 清除已跳过版本，恢复可更新提示。 */
  clearSkip: () => Promise<void>
}

/**
 * 共享更新状态 hook：一个模块级订阅 + `getState` 初始快照（见 `updateStore`）。
 * 动作把 IPC 返回的状态直接应用，兼顾「主进程已广播」与「未广播」两种实现。
 */
export function useUpdateState(): UpdateController {
  const state = useSyncExternalStore(subscribeUpdateStore, getUpdateSnapshot)

  const check = useCallback(async (): Promise<void> => {
    const api = window.api?.update
    if (!api) return
    try {
      applyUpdateState(await api.check())
    } catch {
      // 主进程约定不抛错；通道缺失时保持当前状态。
    }
  }, [])

  const download = useCallback(async (): Promise<void> => {
    const api = window.api?.update
    if (!api) return
    try {
      applyUpdateState(await api.download())
    } catch {
      /* 同上：失败状态由主进程广播。 */
    }
  }, [])

  const install = useCallback(async (): Promise<void> => {
    const api = window.api?.update
    if (!api) return
    try {
      await api.install()
    } catch {
      /* 应用即将退出；失败也无需在渲染层兜底。 */
    }
  }, [])

  const skip = useCallback(async (version?: string): Promise<void> => {
    const api = window.api?.update
    if (!api) return
    try {
      applyUpdateState(await api.skip(version))
    } catch {
      /* 忽略：状态保持。 */
    }
  }, [])

  const clearSkip = useCallback(async (): Promise<void> => {
    const api = window.api?.update
    if (!api) return
    try {
      applyUpdateState(await api.clearSkip())
    } catch {
      /* 忽略：状态保持。 */
    }
  }, [])

  return { state, check, download, install, skip, clearSkip }
}

export default useUpdateState
