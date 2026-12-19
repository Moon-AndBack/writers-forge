import { handleTrusted } from './trustedSender'
import { logger } from '../logger'
import { setSetting } from '../database/settings'
import { MCP_ENABLED_KEY } from '../../shared/mcp/settings'
import {
  getMcpBridgeStatus,
  isMcpBridgeShuttingDown,
  setMcpBridgeEnabled,
  type McpBridgeStatus
} from '../mcp'

/**
 * MCP 服务域 IPC（通道前缀 `mcp:`）。
 *
 * - `mcp:getStatus` ()        → `McpBridgeStatus`（enabled / running；不访问数据库）
 * - `mcp:setEnabled` (boolean) → `McpSetEnabledResult`（严格校验 boolean）
 *
 * 安全与一致性约定：
 * - `mcp:enabled` 不进入 `settings` 可写白名单，只能经本专用通道写入；
 * - 先串行启停桥接，成功后才持久化 `mcp:enabled`；失败不落库并回固定安全文案；
 * - 应用退出 / 关库阶段拒绝切换且不落库；原始异常只记日志，不经 IPC 外泄。
 */

const log = logger.scope('mcp:ipc')

export type { McpBridgeStatus }

/** `mcp:setEnabled` 返回形状：`ok=false` 时携带固定安全中文文案。 */
export interface McpSetEnabledResult extends McpBridgeStatus {
  ok: boolean
  error?: string
}

/** 注册 MCP 服务域 IPC。 */
export function registerMcpIpc(): void {
  handleTrusted('mcp:getStatus', (): McpBridgeStatus => getMcpBridgeStatus())

  handleTrusted('mcp:setEnabled', async (_event, raw: unknown): Promise<McpSetEnabledResult> => {
    if (typeof raw !== 'boolean') {
      log.warn('mcp:setEnabled 入参非法', { valueType: typeof raw })
      return { ok: false, error: '参数非法', ...getMcpBridgeStatus() }
    }
    const enabled = raw

    if (isMcpBridgeShuttingDown()) {
      log.warn('应用退出中，拒绝切换 MCP 服务', { enabled })
      return {
        ok: false,
        error: '应用正在退出，无法更改 MCP 服务状态',
        ...getMcpBridgeStatus()
      }
    }

    try {
      const result = await setMcpBridgeEnabled(enabled)
      if (!result.ok) {
        log.warn('切换 MCP 服务失败', { enabled, error: result.error })
        return {
          ok: false,
          error: result.error ?? (enabled ? 'MCP 服务启动失败' : 'MCP 服务停止失败'),
          ...getMcpBridgeStatus()
        }
      }

      if (isMcpBridgeShuttingDown()) {
        log.warn('应用退出中，放弃持久化 MCP 服务设置', { enabled })
        return {
          ok: false,
          error: '应用正在退出，无法更改 MCP 服务状态',
          ...getMcpBridgeStatus()
        }
      }

      try {
        setSetting(MCP_ENABLED_KEY, enabled ? 'true' : 'false')
      } catch (error) {
        log.error('持久化 MCP 服务设置失败', { enabled, error })
        // 写入失败：回滚运行态，避免界面与持久化值不一致。
        const rollback = await setMcpBridgeEnabled(!enabled)
        return {
          ok: false,
          error: '保存 MCP 服务设置失败',
          enabled: rollback.enabled,
          running: rollback.running
        }
      }

      return { ok: true, ...getMcpBridgeStatus() }
    } catch (error) {
      log.error('切换 MCP 服务异常', { enabled, error })
      return {
        ok: false,
        error: enabled ? 'MCP 服务启动失败' : 'MCP 服务停止失败',
        ...getMcpBridgeStatus()
      }
    }
  })
}
