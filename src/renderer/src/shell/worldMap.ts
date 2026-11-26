import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { WriterModule } from './activityBarModules'

/** 关系大图的 URL 参数：`?map=1` 打开，缺省或其它值视为关闭。 */
const MAP_PARAM = 'map'
const MAP_OPEN_VALUE = '1'

export interface WorldMapRoute {
  /** URL 是否处于打开态（不做 `isWriter` 判断，由消费方决定是否展示）。 */
  open: boolean
  /** 关闭关系大图（`replace`，不新增历史记录）。 */
  closeMap: () => void
  /** 打开 / 关闭切换（`replace`）。 */
  toggleMap: () => void
  /**
   * 先关闭关系大图再执行模块切换：写作页把它注册为活动栏守卫，
   * 保证切模块时地图层不会残留到下一个模块。
   */
  requestModuleSwitch: (module: WriterModule) => void
}

/**
 * 关系大图的 URL 状态（`?map=1`）：标题栏入口与写作页全屏层共用同一真源。
 *
 * - 只走 search 参数、不走路由：`Writer` 保持挂载，编辑器 / Tiptap / 草稿状态
 *   不因打开 / 关闭地图而卸载；关闭即恢复原三栏。
 * - 一律 `replace`：打开 / 关闭地图不写入历史栈，避免返回键在「地图态」与
 *   「写作态」之间来回跳。
 * - `switchModule` 可选：传入时返回 `requestModuleSwitch`（先关图再切模块）；
 *   外壳标题栏只消费 open / toggle / close，无需传。
 */
export function useWorldMapRoute(switchModule?: (module: WriterModule) => void): WorldMapRoute {
  const [searchParams, setSearchParams] = useSearchParams()
  const open = searchParams.get(MAP_PARAM) === MAP_OPEN_VALUE

  const setOpen = useCallback(
    (next: boolean): void => {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev)
          if (next) params.set(MAP_PARAM, MAP_OPEN_VALUE)
          else params.delete(MAP_PARAM)
          return params
        },
        { replace: true }
      )
    },
    [setSearchParams]
  )

  const closeMap = useCallback((): void => setOpen(false), [setOpen])
  const toggleMap = useCallback((): void => setOpen(!open), [open, setOpen])

  const requestModuleSwitch = useCallback(
    (module: WriterModule): void => {
      closeMap()
      switchModule?.(module)
    },
    [closeMap, switchModule]
  )

  return { open, closeMap, toggleMap, requestModuleSwitch }
}
