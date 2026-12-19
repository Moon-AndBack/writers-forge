import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type {
  BridgeReadOp,
  BridgeReadOpParamsMap,
  BridgeWriteOp,
  BridgeWriteOpParamsMap
} from '../../../src/shared/mcp/bridgeProtocol'
import { RELATION_SEMANTIC_LABELS } from '../../../src/shared/worldRelationCodes'
import { BridgeError, type BridgeClient } from '../bridgeClient'

/**
 * MCP 工具公共结果 / 错误 helper 与写工具共享常量。
 *
 * 输出格式与既有工具逐字一致：
 * - 成功：`{ content: [{ type: 'text', text: JSON.stringify(result) }] }`；
 * - 失败：`{ isError: true, content: [{ type: 'text', text: JSON.stringify({ error: { code, message } }) }] }`，
 *   不向客户端暴露堆栈 / 内部细节。
 */

/** 实体类型枚举（与主进程 WORLD_ENTITY_TYPES 一致；MCP 侧独立声明避免打包主进程代码）。 */
export const ENTITY_TYPES = ['worldview', 'character', 'item', 'faction', 'power_system'] as const

/** 关系语义码枚举（18 码：组织 / 通用四码 + 人物关系十四码，真源 `shared/worldRelationCodes.ts`）。 */
export const RELATION_SEMANTIC_CODE_VALUES = Object.keys(RELATION_SEMANTIC_LABELS) as [
  string,
  ...string[]
]

/** 所有写工具共享的确认 / 服务状态提示（放在 description 尾部）。 */
export const WRITE_NOTICE =
  '会修改本地数据；需先在应用「设置 → MCP」开启 MCP 服务（开发兜底可用 --mcp-bridge 启动应用）。应用「MCP 写操作确认」开启时（默认），每次执行前会在应用主进程弹出原生确认对话框，确认后才执行；关闭后直接执行。'

export const WRITE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false
}

export function okResult(result: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(result) }] }
}

export function errorResult(code: string, message: string): CallToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify({ error: { code, message } }) }]
  }
}

export function toErrorResult(error: unknown): CallToolResult {
  if (error instanceof BridgeError) return errorResult(error.code, error.message)
  return errorResult('INTERNAL_ERROR', '操作失败')
}

export async function forwardReadOp<Op extends BridgeReadOp>(
  client: BridgeClient,
  op: Op,
  params: BridgeReadOpParamsMap[Op],
  signal: AbortSignal
): Promise<CallToolResult> {
  try {
    const result = await client.callBridge(op, params, { signal })
    return okResult(result)
  } catch (error) {
    return toErrorResult(error)
  }
}

export async function forwardWriteOp<Op extends BridgeWriteOp>(
  client: BridgeClient,
  op: Op,
  params: BridgeWriteOpParamsMap[Op],
  signal: AbortSignal
): Promise<CallToolResult> {
  try {
    const result = await client.callBridge(op, params, { signal })
    return okResult(result)
  } catch (error) {
    return toErrorResult(error)
  }
}
