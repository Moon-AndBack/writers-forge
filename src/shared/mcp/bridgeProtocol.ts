/**
 * Writer's Forge MCP 本地桥接协议（主进程 ↔ MCP stdio 薄进程共用，不依赖 Electron / Node）。
 *
 * 传输：本地命名管道 / Unix socket，一次请求一个连接，换行分隔 JSON 帧：
 *   请求：{ token, op, params }\n
 *   响应：{ ok: true, result }\n 或 { ok: false, error: { code, message } }\n
 *
 * 各业务域的操作参数表与 op 白名单拆分在 `./ops/*`，此处聚合导出并保持原导入路径兼容。
 */
import { BRIDGE_READ_OPS, BRIDGE_WRITE_OPS } from './ops'
import type { BridgeReadOp, BridgeWriteOp } from './ops'

export { BRIDGE_READ_OPS, BRIDGE_WRITE_OPS } from './ops'
export type {
  BridgeReadOp,
  BridgeReadOpParamsMap,
  BridgeWorldEntityType,
  BridgeWriteOp,
  BridgeWriteOpParamsMap
} from './ops'

/** 桥接协议版本（发现文件 bridge.json 中同步声明）。 */
export const BRIDGE_PROTOCOL_VERSION = 2

/** 单帧最大字节数（请求 / 响应通用，32 MiB）。 */
export const BRIDGE_FRAME_MAX_BYTES = 32 * 1024 * 1024

/** 章节搜索分页约束（MCP 侧 zod 与主进程独立校验共用同一口径）。 */
export const BRIDGE_SEARCH_LIMIT_MIN = 1
export const BRIDGE_SEARCH_LIMIT_MAX = 200
export const BRIDGE_SEARCH_LIMIT_DEFAULT = 50

/** 桥接错误码（主进程对外只返回固定错误码与安全文案）。 */
export type BridgeErrorCode =
  | 'BRIDGE_UNAVAILABLE'
  | 'UNAUTHORIZED'
  | 'INVALID_PARAMS'
  | 'NOT_FOUND'
  | 'CHAPTER_DELETED'
  | 'CHAPTER_DONE'
  | 'CONFLICT'
  | 'WRITE_DISABLED'
  | 'USER_DENIED'
  | 'CONFIRM_UNAVAILABLE'
  | 'RENDERER_BUSY'
  | 'FRAME_TOO_LARGE'
  | 'INTERNAL_ERROR'
  | 'CANCELLED'

/** 类型守卫：是否为只读白名单操作。 */
export function isBridgeReadOp(value: unknown): value is BridgeReadOp {
  return typeof value === 'string' && (BRIDGE_READ_OPS as readonly string[]).includes(value)
}

/** 类型守卫：是否为写操作白名单操作。 */
export function isBridgeWriteOp(value: unknown): value is BridgeWriteOp {
  return typeof value === 'string' && (BRIDGE_WRITE_OPS as readonly string[]).includes(value)
}

/** 请求帧（来自对端，字段不可信，接收方须逐项校验）。 */
export interface BridgeRequestFrame {
  token: string
  op: string
  params?: unknown
}

/** 成功响应帧。 */
export interface BridgeSuccessResponse {
  ok: true
  result: unknown
}

/** 错误响应帧。 */
export interface BridgeErrorResponse {
  ok: false
  error: { code: BridgeErrorCode; message: string }
}

/** 响应帧联合。 */
export type BridgeResponseFrame = BridgeSuccessResponse | BridgeErrorResponse

/** 发现文件 bridge.json 的内容结构（MCP 侧读取后校验）。 */
export interface BridgeDiscoveryInfo {
  protocolVersion: number
  pid: number
  transport: 'pipe'
  path: string
  startedAt: string
  allowWrite: boolean
}
