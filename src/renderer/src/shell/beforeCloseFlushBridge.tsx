import { useEffect, useRef } from 'react'
import { useFlushAllBeforeClose } from './beforeCloseFlush'

/**
 * 关闭前落盘桥（须挂在 `BeforeCloseFlushProvider` 内层）：
 * - 窗口关闭：主进程拦截 `close` → 发 `app:before-close` → 由本桥统一落盘 → 回执
 *   `app:close-ready`；
 * - MCP 写前落盘：主进程发 `app:mcp-flush`（带请求 id）→ 由本桥复用同一份 `flushAll`
 *   统一落盘 → 回执 `app:mcp-flush-ready`（带同一请求 id）。
 *
 * 契约：无论各模块保存成功与否都**必须**回执（`try/finally`），否则主进程只能等
 * 超时（关窗 3 秒 / MCP 写前落盘超时拒绝本次写入）。`flushAll` 自身恒 resolve。
 */
export function BeforeCloseFlushBridge(): null {
  const flushAll = useFlushAllBeforeClose()

  // 用 ref 持有最新的 flushAll，让订阅只建立一次：避免 handler 增删触发重订阅时，
  // 恰好落在「已取消 / 未重订阅」的间隙里丢掉主进程的关闭 / 写前落盘通知。
  const flushAllRef = useRef(flushAll)
  useEffect(() => {
    flushAllRef.current = flushAll
  }, [flushAll])

  useEffect(() => {
    const bridge = window.api?.app
    if (!bridge) return undefined

    // StrictMode 双挂载：on* 返回 removeListener，effect 清理成对取消订阅。
    const removeClose = bridge.onBeforeClose(() => {
      void (async (): Promise<void> => {
        try {
          await flushAllRef.current()
        } finally {
          bridge.notifyCloseReady()
        }
      })()
    })

    const removeMcp = bridge.onMcpFlush((requestId) => {
      void (async (): Promise<void> => {
        let ok = true
        try {
          await flushAllRef.current()
        } catch {
          ok = false
        }
        bridge.notifyMcpFlushReady(requestId, ok)
      })()
    })

    return () => {
      removeClose()
      removeMcp()
    }
  }, [])

  return null
}
