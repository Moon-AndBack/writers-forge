import { useCallback, useEffect, useRef, useState } from 'react'

/** 加载 / 切换 MCP 服务失败的类型（组件据此映射 i18n 错误文案）。 */
export type McpToggleError = 'load' | 'enable' | 'disable'

export interface McpEnabledController {
  /** 主进程返回的开启状态（默认关闭）。 */
  enabled: boolean
  /** 桥接是否正在监听。 */
  running: boolean
  /** 切换请求进行中（禁用开关防重复）。 */
  pending: boolean
  /** 最近一次失败类型；成功后清空。 */
  error: McpToggleError | null
  /** 切换总开关（失败保持原状态并在 error 中标出）。 */
  setEnabled: (next: boolean) => void
}

/**
 * 设置页「MCP 服务」总开关状态。
 *
 * 不走通用 `useSettingsValue`：`mcp:enabled` 只能经主进程专用 IPC `mcp:setEnabled`
 * 写入（先串行启停桥接，成功后才持久化）。挂载时经 `mcp:getStatus` 初始化；
 * 无 `window.api` 或读取失败时安全回落关闭并标记 `load` 错误。
 */
export function useMcpEnabled(): McpEnabledController {
  const api = window.api?.mcp
  const [enabled, setEnabledState] = useState(false)
  const [running, setRunningState] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<McpToggleError | null>(() => (api ? null : 'load'))
  const pendingRef = useRef(false)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    if (!api) {
      return () => {
        mountedRef.current = false
      }
    }
    let active = true
    api
      .getStatus()
      .then((status) => {
        if (!active) return
        setEnabledState(status.enabled)
        setRunningState(status.running)
      })
      .catch(() => {
        if (!active) return
        setEnabledState(false)
        setRunningState(false)
        setError('load')
      })
    return () => {
      active = false
      mountedRef.current = false
    }
  }, [api])

  const setEnabled = useCallback(
    (next: boolean): void => {
      if (!api || pendingRef.current) return
      pendingRef.current = true
      setPending(true)
      setError(null)
      void api
        .setEnabled(next)
        .then((result) => {
          if (!mountedRef.current) return
          if (result.ok) {
            setEnabledState(result.enabled)
            setRunningState(result.running)
            setError(null)
          } else {
            // 失败保持原状态，仅提示错误。
            setError(next ? 'enable' : 'disable')
          }
        })
        .catch(() => {
          if (mountedRef.current) setError(next ? 'enable' : 'disable')
        })
        .finally(() => {
          if (!mountedRef.current) return
          pendingRef.current = false
          setPending(false)
        })
    },
    [api]
  )

  return { enabled, running, pending, error, setEnabled }
}

export default useMcpEnabled
