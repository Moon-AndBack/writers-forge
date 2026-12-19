/**
 * preload 类型域 · **MCP 服务**（`mcp:*` 通道）。
 *
 * 属 `src/preload/types/` 按域拆分产物。**单一真源**：类型经 `import type`
 * 从主进程 IPC 契约层（`main/ipc/mcp`）取用，不逐字镜像。
 *
 * 安全约定：`mcp:enabled` 仅由主进程专用通道 `mcp:setEnabled` 写入，不进入
 * `settings` 可写白名单；返回的错误只是固定安全文案，不携带路径 / 令牌 / 内部异常。
 */

import type { McpBridgeStatus, McpSetEnabledResult } from '../../main/ipc/mcp'

export type { McpBridgeStatus, McpSetEnabledResult }

/**
 * MCP 服务 preload 暴露面（挂载于 `window.api.mcp`）。
 *
 * 通道对应关系见 `main/ipc/mcp.ts` 文件头注释，两侧须同步。
 */
export interface McpApi {
  /** 查询当前 MCP 服务状态（`enabled` = 开启意图；`running` = 桥接正在监听）。 */
  getStatus: () => Promise<McpBridgeStatus>
  /** 开启 / 关闭 MCP 服务；成功后主进程持久化 `mcp:enabled`，失败不落库。 */
  setEnabled: (enabled: boolean) => Promise<McpSetEnabledResult>
}
