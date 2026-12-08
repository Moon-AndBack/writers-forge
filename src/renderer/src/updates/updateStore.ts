import type { UpdateState } from '../../../shared/update'

/**
 * 应用内更新状态仓（渲染层唯一真源）。
 *
 * 设计要点：
 * - **单一订阅**：模块级只向 preload 注册一次 `onState`，所有组件经
 *   `useSyncExternalStore` 共享同一份快照，避免每个面板各订一份、事件重复触发。
 * - **先订阅后取初始**：先注册推送，再 `getState()` 补当前快照；若推送先到，
 *   忽略迟到的 getState 结果，避免旧快照覆盖新状态。
 * - **无 API 兜底**：纯浏览器预览 / preload 缺失时按 `unsupported` 渲染，不抛错。
 * - 订阅在应用生命周期内保持，不做引用计数；preload 侧已按 Set 去重，不会泄漏。
 */

type StoreListener = () => void

/** 无 preload 时的兜底快照：与 shared 的领域类型保持一致。 */
const FALLBACK_STATE: UpdateState = {
  supported: false,
  status: 'unsupported',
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

let state: UpdateState = FALLBACK_STATE
let started = false
let receivedPush = false

const listeners = new Set<StoreListener>()

function emit(): void {
  for (const listener of [...listeners]) {
    try {
      listener()
    } catch {
      // 单个订阅者异常不得阻断其它视图刷新。
    }
  }
}

/** 应用一份新快照（IPC 动作返回 / 推送 / 初始读取共用）。 */
export function applyUpdateState(next: UpdateState): void {
  state = next
  emit()
}

function start(): void {
  if (started) return
  started = true

  const api = window.api?.update
  if (!api) {
    // 已用 FALLBACK_STATE 初始化，无需再广播。
    return
  }

  api.onState((next) => {
    receivedPush = true
    applyUpdateState(next)
  })

  void api
    .getState()
    .then((next) => {
      // 推送先到时以推送为准；否则用 getState 作为首帧快照。
      if (!receivedPush) applyUpdateState(next)
    })
    .catch(() => {
      // 读取失败保持兜底状态；后续推送仍会更新。
    })
}

/** `useSyncExternalStore` 的 getSnapshot：同一状态对象保持引用稳定。 */
export function getUpdateSnapshot(): UpdateState {
  return state
}

/** 订阅共享状态仓；首个订阅者触发 preload 接线。 */
export function subscribeUpdateStore(listener: StoreListener): () => void {
  listeners.add(listener)
  start()
  return () => {
    listeners.delete(listener)
  }
}
