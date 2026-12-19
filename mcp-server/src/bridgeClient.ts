import { readFile } from 'node:fs/promises'
import { createConnection, type Socket } from 'node:net'
import { join } from 'node:path'
import {
  BRIDGE_FRAME_MAX_BYTES,
  BRIDGE_PROTOCOL_VERSION,
  isBridgeWriteOp,
  type BridgeDiscoveryInfo,
  type BridgeErrorCode,
  type BridgeReadOp,
  type BridgeReadOpParamsMap,
  type BridgeWriteOp,
  type BridgeWriteOpParamsMap
} from '../../src/shared/mcp/bridgeProtocol'

/**
 * MCP 薄进程 → 运行中 Writer's Forge 主进程的本地桥接客户端。
 *
 * 一次调用一连接：读取 `<userData>/mcp/bridge.json` + `bridge.token`，
 * 向发现文件中的管道 / socket 发送一行 `{ token, op, params }` 并等待一行响应。
 * 发现文件缺失 / 连接失败 / 超时统一映射为 BRIDGE_UNAVAILABLE（中文友好提示）。
 */

const BRIDGE_UNAVAILABLE_MESSAGE =
  "Writer's Forge 未运行或未开启 MCP 服务（请在应用「设置 → MCP」中开启；开发兜底可使用 --mcp-bridge 启动应用）"
const CONNECT_TIMEOUT_MS = 2_000
const DEFAULT_REQUEST_TIMEOUT_MS = 60_000
const SEARCH_REQUEST_TIMEOUT_MS = 120_000
/** 写操作可能包含人工确认弹窗与写后刷新，超时放宽到 5 分钟。 */
const WRITE_REQUEST_TIMEOUT_MS = 300_000
const TIMEOUT_ENV_NAME = 'WRITERS_FORGE_MCP_REQUEST_TIMEOUT_MS'

type BridgeOp = BridgeReadOp | BridgeWriteOp

/** 桥接调用错误：带协议错误码与可展示文案，不携带堆栈。 */
export class BridgeError extends Error {
  readonly code: BridgeErrorCode

  constructor(code: BridgeErrorCode, message: string) {
    super(message)
    this.name = 'BridgeError'
    this.code = code
  }
}

export interface BridgeCallOptions {
  signal?: AbortSignal
  timeoutMs?: number
}

export interface BridgeClient {
  callBridge<Op extends BridgeReadOp>(
    op: Op,
    params: BridgeReadOpParamsMap[Op],
    options?: BridgeCallOptions
  ): Promise<unknown>
  callBridge<Op extends BridgeWriteOp>(
    op: Op,
    params: BridgeWriteOpParamsMap[Op],
    options?: BridgeCallOptions
  ): Promise<unknown>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isDiscoveryInfo(value: unknown): value is BridgeDiscoveryInfo {
  if (!isRecord(value)) return false
  return (
    typeof value.protocolVersion === 'number' && typeof value.path === 'string' && value.path !== ''
  )
}

function resolveTimeoutMs(op: BridgeOp, options?: BridgeCallOptions): number {
  if (
    options?.timeoutMs !== undefined &&
    Number.isFinite(options.timeoutMs) &&
    options.timeoutMs > 0
  ) {
    return Math.floor(options.timeoutMs)
  }
  const rawEnv = process.env[TIMEOUT_ENV_NAME]
  if (rawEnv !== undefined && rawEnv.trim() !== '') {
    const parsed = Number(rawEnv)
    if (Number.isFinite(parsed) && parsed > 0) return Math.floor(parsed)
  }
  if (isBridgeWriteOp(op)) return WRITE_REQUEST_TIMEOUT_MS
  return op === 'search_chapters' ? SEARCH_REQUEST_TIMEOUT_MS : DEFAULT_REQUEST_TIMEOUT_MS
}

interface BridgeConnectionInfo {
  path: string
  token: string
}

async function readBridgeDiscovery(userDataDir: string): Promise<BridgeConnectionInfo> {
  const dir = join(userDataDir, 'mcp')
  let rawInfo: string
  try {
    rawInfo = await readFile(join(dir, 'bridge.json'), 'utf8')
  } catch {
    throw new BridgeError('BRIDGE_UNAVAILABLE', BRIDGE_UNAVAILABLE_MESSAGE)
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(rawInfo)
  } catch {
    throw new BridgeError('BRIDGE_UNAVAILABLE', "MCP 桥接发现文件格式非法，请重启 Writer's Forge")
  }
  if (!isDiscoveryInfo(parsed)) {
    throw new BridgeError('BRIDGE_UNAVAILABLE', BRIDGE_UNAVAILABLE_MESSAGE)
  }
  if (parsed.protocolVersion !== BRIDGE_PROTOCOL_VERSION) {
    throw new BridgeError(
      'BRIDGE_UNAVAILABLE',
      "MCP 桥接协议版本不兼容，请重启 Writer's Forge 与 MCP 服务"
    )
  }

  let tokenRaw: string
  try {
    tokenRaw = await readFile(join(dir, 'bridge.token'), 'utf8')
  } catch {
    throw new BridgeError('BRIDGE_UNAVAILABLE', BRIDGE_UNAVAILABLE_MESSAGE)
  }
  const token = tokenRaw.trim()
  if (token === '') throw new BridgeError('BRIDGE_UNAVAILABLE', BRIDGE_UNAVAILABLE_MESSAGE)

  return { path: parsed.path, token }
}

async function callBridgeAt(
  userDataDir: string,
  op: BridgeOp,
  params: unknown,
  options?: BridgeCallOptions
): Promise<unknown> {
  const signal = options?.signal
  if (signal?.aborted) throw new BridgeError('CANCELLED', '请求已取消')

  const { path: endpointPath, token } = await readBridgeDiscovery(userDataDir)
  if (signal?.aborted) throw new BridgeError('CANCELLED', '请求已取消')

  const timeoutMs = resolveTimeoutMs(op, options)

  return await new Promise<unknown>((resolve, reject) => {
    let settled = false
    let connectTimer: NodeJS.Timeout | null = null
    let requestTimer: NodeJS.Timeout | null = null
    let responseBuffer: Buffer = Buffer.alloc(0)

    const socket: Socket = createConnection({ path: endpointPath })

    const clearTimers = (): void => {
      if (connectTimer !== null) clearTimeout(connectTimer)
      if (requestTimer !== null) clearTimeout(requestTimer)
      connectTimer = null
      requestTimer = null
    }

    const cleanup = (): void => {
      clearTimers()
      signal?.removeEventListener('abort', onAbort)
      socket.removeListener('connect', onConnect)
      socket.removeListener('data', onData)
      socket.removeListener('close', onClose)
      // 保留 error 监听（settled 守卫静默），避免 destroy 过程中出现未处理的 error 事件。
      if (!socket.destroyed) socket.destroy()
    }

    const finishResolve = (value: unknown): void => {
      if (settled) return
      settled = true
      cleanup()
      resolve(value)
    }

    const finishReject = (error: Error): void => {
      if (settled) return
      settled = true
      cleanup()
      reject(error)
    }

    const handleResponseLine = (line: string): void => {
      let parsed: unknown
      try {
        parsed = JSON.parse(line)
      } catch {
        finishReject(new BridgeError('BRIDGE_UNAVAILABLE', 'MCP 桥接响应格式非法'))
        return
      }
      if (isRecord(parsed) && parsed.ok === true) {
        finishResolve(parsed.result)
        return
      }
      if (isRecord(parsed) && parsed.ok === false) {
        const error = parsed.error
        if (
          isRecord(error) &&
          typeof error.code === 'string' &&
          typeof error.message === 'string'
        ) {
          finishReject(new BridgeError(error.code as BridgeErrorCode, error.message))
          return
        }
      }
      finishReject(new BridgeError('BRIDGE_UNAVAILABLE', 'MCP 桥接响应格式非法'))
    }

    const onAbort = (): void => {
      finishReject(new BridgeError('CANCELLED', '请求已取消'))
    }

    const onConnect = (): void => {
      if (connectTimer !== null) {
        clearTimeout(connectTimer)
        connectTimer = null
      }
      requestTimer = setTimeout(() => {
        finishReject(new BridgeError('BRIDGE_UNAVAILABLE', "请求 Writer's Forge 超时，请稍后重试"))
      }, timeoutMs)
      try {
        socket.write(`${JSON.stringify({ token, op, params })}\n`)
      } catch {
        finishReject(new BridgeError('BRIDGE_UNAVAILABLE', BRIDGE_UNAVAILABLE_MESSAGE))
      }
    }

    const onData = (chunk: Buffer): void => {
      if (settled) return
      responseBuffer = responseBuffer.length === 0 ? chunk : Buffer.concat([responseBuffer, chunk])
      const newlineIndex = responseBuffer.indexOf(0x0a)
      if (newlineIndex === -1) {
        if (responseBuffer.length > BRIDGE_FRAME_MAX_BYTES) {
          finishReject(new BridgeError('FRAME_TOO_LARGE', '桥接响应超出大小上限'))
        }
        return
      }
      if (newlineIndex > BRIDGE_FRAME_MAX_BYTES) {
        finishReject(new BridgeError('FRAME_TOO_LARGE', '桥接响应超出大小上限'))
        return
      }
      const line = responseBuffer.subarray(0, newlineIndex).toString('utf8').replace(/\r$/, '')
      responseBuffer = Buffer.alloc(0)
      handleResponseLine(line)
    }

    const onError = (): void => {
      finishReject(new BridgeError('BRIDGE_UNAVAILABLE', BRIDGE_UNAVAILABLE_MESSAGE))
    }

    const onClose = (): void => {
      if (!settled) {
        finishReject(
          new BridgeError(
            'BRIDGE_UNAVAILABLE',
            "与 Writer's Forge 的连接已断开，请确认应用仍在运行且已在「设置 → MCP」中开启 MCP 服务"
          )
        )
      }
    }

    socket.on('connect', onConnect)
    socket.on('data', onData)
    socket.on('error', onError)
    socket.on('close', onClose)

    signal?.addEventListener('abort', onAbort, { once: true })
    if (signal?.aborted) {
      onAbort()
      return
    }

    connectTimer = setTimeout(() => {
      finishReject(
        new BridgeError('BRIDGE_UNAVAILABLE', "连接 Writer's Forge 超时，请确认应用正在运行")
      )
    }, CONNECT_TIMEOUT_MS)
  })
}

/** 创建绑定 userData 目录的桥接客户端。 */
export function createBridgeClient(userDataDir: string): BridgeClient {
  return {
    callBridge: (op: BridgeOp, params: unknown, options?: BridgeCallOptions) =>
      callBridgeAt(userDataDir, op, params, options)
  }
}
