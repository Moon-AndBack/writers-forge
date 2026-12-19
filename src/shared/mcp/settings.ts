/**
 * MCP 相关设置键 / 默认值与解码规则（主进程与渲染层共用，不依赖 Electron / Node）。
 *
 * - `mcp:enabled`：MCP 服务总开关（布尔，默认关闭，仅显式 `'true'` 开启）；
 *   仅由主进程专用 IPC `mcp:setEnabled` 写入，渲染层不得经通用 `settings:set` 修改。
 * - `mcp:confirmWrites`：MCP 写操作确认开关（布尔，默认开启，仅显式 `'false'` 关闭）。
 */

/** 设置键：MCP 服务总开关（布尔，默认关闭）。 */
export const MCP_ENABLED_KEY = 'mcp:enabled'

/** 默认值：关闭（未设置 / 非法值同样按关闭处理）。 */
export const MCP_ENABLED_DEFAULT = false

/** 解码：仅显式 `'true'` 视为开启，其它（含 null / 空串 / 非法值）均为关闭。 */
export function decodeMcpEnabled(raw: string | null | undefined): boolean {
  return raw === 'true'
}

/** 设置键：MCP 写操作前是否弹原生确认对话框（布尔，默认开启）。 */
export const MCP_CONFIRM_WRITES_KEY = 'mcp:confirmWrites'

/** 默认值：开启确认（未设置 / 非法值同样按开启处理）。 */
export const MCP_CONFIRM_WRITES_DEFAULT = true

/** 解码：仅显式 `'false'` 视为关闭，其它（含 null / 空串 / 非法值）均为开启。 */
export function decodeMcpConfirmWrites(raw: string | null | undefined): boolean {
  return raw !== 'false'
}
