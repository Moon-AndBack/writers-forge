/**
 * 写作页模块激活状态 hook：
 * - 结算启动首屏模块（`initialModule`）：首帧即按 `initialModule ?? active` 计算，避免先以
 *   活动栏默认 `chapters` 挂载 / 触发读取；挂载后经 effect 把目标同步给活动栏（`setActive`）
 *   并消费待结算值，外部行为与原先 effect 一次性同步一致；
 * - 维护本会话已访问模块集合：当前模块恒视为已访问，历史访问过的模块保持已访问，供中栏
 *   视图首次激活时懒挂载、之后保活（不卸载）。
 */
import { useCallback, useEffect, useReducer, useRef } from 'react'
import type { WriterModule } from '../../shell/activityBarModules'

export interface WriterModuleActivation {
  /** 结算后的当前写作模块（首帧起即生效）。 */
  module: WriterModule
  /** 模块在本会话内是否已访问（当前模块恒 true；引用仅在模块变化时更新）。 */
  isModuleVisited: (module: WriterModule) => boolean
}

export function useWriterModuleActivation(
  active: WriterModule,
  setActive: (module: WriterModule) => void,
  initialModule?: WriterModule
): WriterModuleActivation {
  // 待结算的首屏模块：只取首次挂载传入值；effect 中消费清空后不再覆盖后续模块切换。
  const [pendingInitial, consumeInitial] = useReducer<WriterModule | undefined, []>(
    () => undefined,
    initialModule
  )
  const module = pendingInitial ?? active

  useEffect(() => {
    if (pendingInitial === undefined) return
    consumeInitial()
    setActive(pendingInitial)
  }, [pendingInitial, setActive])

  // 已访问模块历史：仅新增不删除；当前模块由下方判定直接视为已访问（无需等待 effect）。
  const visitedRef = useRef<Set<WriterModule>>(new Set())
  useEffect(() => {
    visitedRef.current.add(module)
  }, [module])

  const isModuleVisited = useCallback(
    (candidate: WriterModule): boolean => candidate === module || visitedRef.current.has(candidate),
    [module]
  )

  return { module, isModuleVisited }
}
