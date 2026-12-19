import { ipcRenderer } from 'electron'
import type { Api } from '../types/window'

/**
 * preload · MCP 服务通道（`mcp:*`）。
 *
 * 签名真源为 `types/mcp.d.ts` 的 `McpApi`，此处以 `satisfies` 结构校验。
 * `mcp:setEnabled` 入参严格为 boolean，主进程会再次校验并返回固定安全错误文案。
 */
export const mcpApi = {
  getStatus: () => ipcRenderer.invoke('mcp:getStatus'),
  setEnabled: (enabled: boolean) => ipcRenderer.invoke('mcp:setEnabled', enabled)
} satisfies Api['mcp']
