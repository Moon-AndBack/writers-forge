import { timingSafeEqual } from 'node:crypto'
import { createServer, type Server, type Socket } from 'node:net'
import { logger } from '../logger'
import {
  BRIDGE_FRAME_MAX_BYTES,
  isBridgeReadOp,
  isBridgeWriteOp,
  type BridgeErrorCode,
  type BridgeResponseFrame,
  type BridgeWriteOp
} from '../../shared/mcp/bridgeProtocol'
import {
  auditBridgeInternalError,
  auditBridgeRejected,
  auditBridgeSuccess,
  createAuditRequestId
} from './audit'
import { BridgeOpError } from './errors'
import { runReadOp } from './ops/read'
import { runWriteOp } from './ops/write'
import { buildWriteConfirmDetail } from './confirmDetails'
import { confirmMcpWrite } from './confirm'
import {
  findLiveMainWindow,
  flushRendererForMcpWrite,
  reloadRendererForMcpWrite
} from '../windowFlush'

/**
 * MCP 本地桥接服务器：监听命名管道 / Unix socket，一连接一请求、换行分隔 JSON 帧。
 *
 * 安全边界：
 * - 校验 token（timingSafeEqual，长度不等安全拒绝）；
 * - 仅放行只读 / 写操作白名单，无万能 invoke；写操作额外要求 `allowWrite` 协议级
 *   门控、确认门（设置开关控制）、写前渲染层落盘与写后刷新，且全局串行；读操作不进入
 *   写队列（与写操作可并发，搜索支持取消）；
 * - 独立校验入参；未预期异常只对外回 INTERNAL_ERROR，原始 error 仅落主进程日志；
 * - 每个连接独立 AbortController，连接关闭 / 出错时 abort 并透传给确认 / 落盘 / 写 / 读操作。
 */

const log = logger.scope('mcp')

export interface BridgeServerOptions {
  endpoint: string
  token: string
  /** 写操作协议级门控（MCP 服务开启时恒为 true；false 时防御性返回 WRITE_DISABLED）。 */
  allowWrite: boolean
}

/** 写前等待渲染层统一落盘的上限（ms）。 */
const MCP_FLUSH_TIMEOUT_MS = 15_000

/** 写后等待渲染层刷新（did-finish-load）的上限（ms）。 */
const MCP_RELOAD_TIMEOUT_MS = 10_000

/** 写操作串行队列：同时最多一个写 RPC，避免并发确认 / 落盘 / 写库交错。 */
let writeQueue: Promise<void> = Promise.resolve()

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task)
  writeQueue = run.then(
    () => undefined,
    () => undefined
  )
  return run
}

/**
 * 写操作统一编排：权限总开关 → 确认门（开关控制）→ 写前 flush → 写库 → 写后 reload。
 * 确认取消不执行写也不 flush；flush 失败不执行写；reload 失败只记日志不推翻成功结果。
 */
async function executeWriteOp(
  op: BridgeWriteOp,
  params: unknown,
  signal: AbortSignal,
  allowWrite: boolean
): Promise<unknown> {
  if (!allowWrite) {
    throw new BridgeOpError('WRITE_DISABLED', 'MCP 写操作未启用')
  }
  return enqueueWrite(async () => {
    if (signal.aborted) throw new BridgeOpError('CANCELLED', '请求已取消')
    const detail = buildWriteConfirmDetail(op, params)
    await confirmMcpWrite({ op, detail, signal })
    if (signal.aborted) throw new BridgeOpError('CANCELLED', '请求已取消')

    const win = findLiveMainWindow()
    if (win) {
      const flushed = await flushRendererForMcpWrite(win, MCP_FLUSH_TIMEOUT_MS, signal)
      if (!flushed) {
        throw new BridgeOpError('RENDERER_BUSY', '界面正在忙碌，未能完成写前保存，请稍后重试')
      }
    }
    if (signal.aborted) throw new BridgeOpError('CANCELLED', '请求已取消')

    const result = await runWriteOp(op, params, signal)
    const liveWin = win && !win.isDestroyed() ? win : findLiveMainWindow()
    if (liveWin) await reloadRendererForMcpWrite(liveWin, MCP_RELOAD_TIMEOUT_MS)
    return result
  })
}

export interface BridgeServerHandle {
  close(): Promise<void>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 校验请求 token：长度不等安全处理（不抛错），等长时 timingSafeEqual。 */
function isAuthorizedToken(provided: unknown, expected: string): boolean {
  if (typeof provided !== 'string') return false
  const expectedBuf = Buffer.from(expected, 'utf8')
  const providedBuf = Buffer.from(provided, 'utf8')
  if (providedBuf.length !== expectedBuf.length) {
    timingSafeEqual(expectedBuf, expectedBuf)
    return false
  }
  return timingSafeEqual(expectedBuf, providedBuf)
}

function clipLabel(value: string): string {
  return value.length > 64 ? `${value.slice(0, 64)}…` : value
}

function opLabelOf(value: unknown): string {
  return typeof value === 'string' && value.trim() !== '' ? clipLabel(value) : 'unknown'
}

function errorFrame(code: BridgeErrorCode, message: string): BridgeResponseFrame {
  return { ok: false, error: { code, message } }
}

/** 启动桥接监听；监听失败 reject，由调用方记录错误并决定是否阻断启动。 */
export function startBridgeServer(options: BridgeServerOptions): Promise<BridgeServerHandle> {
  return new Promise((resolve, reject) => {
    const sockets = new Set<Socket>()
    const controllers = new Map<Socket, AbortController>()
    const pending = new Set<Promise<void>>()
    let settled = false

    const closeAllConnections = (): void => {
      for (const controller of controllers.values()) controller.abort()
      controllers.clear()
      for (const socket of sockets) socket.destroy()
      sockets.clear()
    }

    const server: Server = createServer((socket) => {
      handleConnection(socket, options, sockets, controllers, pending)
    })

    server.on('error', (error) => {
      if (!settled) {
        settled = true
        try {
          server.close()
        } catch {
          // 启动失败时关闭尚未监听的 server，忽略次生错误
        }
        reject(error)
        return
      }
      log.error('MCP 桥接服务器错误', { error })
    })

    server.listen(options.endpoint, () => {
      settled = true
      resolve({
        close: () =>
          new Promise<void>((resolveClose) => {
            const serverClosed = new Promise<void>((resolveServerClose) => {
              try {
                server.close(() => resolveServerClose())
              } catch {
                resolveServerClose()
              }
            })
            closeAllConnections()
            const pendingSettled =
              pending.size > 0
                ? Promise.allSettled([...pending]).then(() => undefined)
                : Promise.resolve()
            void Promise.all([serverClosed, pendingSettled]).finally(() => resolveClose())
          })
      })
    })
  })
}

function handleConnection(
  socket: Socket,
  options: BridgeServerOptions,
  sockets: Set<Socket>,
  controllers: Map<Socket, AbortController>,
  pending: Set<Promise<void>>
): void {
  const requestId = createAuditRequestId()
  const controller = new AbortController()
  sockets.add(socket)
  controllers.set(socket, controller)
  const startedAt = Date.now()
  let handled = false
  let buffer: Buffer = Buffer.alloc(0)
  let auditOp = 'unknown'

  const detach = (): void => {
    sockets.delete(socket)
    controllers.delete(socket)
    if (!controller.signal.aborted) controller.abort()
  }

  socket.on('close', detach)
  socket.on('error', (error) => {
    log.debug('MCP 桥接连接异常', {
      requestId,
      ...(auditOp !== 'unknown' ? { op: auditOp } : {}),
      error
    })
    detach()
  })

  const writeResponse = (response: BridgeResponseFrame): void => {
    let payload: string
    try {
      payload = JSON.stringify(response)
    } catch {
      payload = JSON.stringify(errorFrame('INTERNAL_ERROR', '操作失败'))
    }
    if (socket.destroyed || !socket.writable) return
    socket.end(`${payload}\n`)
  }

  const failEarly = (code: BridgeErrorCode, message: string): void => {
    auditBridgeRejected(requestId, auditOp, undefined, Date.now() - startedAt, code, message)
    writeResponse(errorFrame(code, message))
  }

  const processLine = async (line: string): Promise<void> => {
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      failEarly('INVALID_PARAMS', '请求格式非法')
      return
    }
    if (!isRecord(parsed)) {
      failEarly('INVALID_PARAMS', '请求格式非法')
      return
    }

    // 先校验 token：未授权请求不进入参数解析 / 操作分发。
    if (!isAuthorizedToken(parsed.token, options.token)) {
      auditOp = opLabelOf(parsed.op)
      auditBridgeRejected(
        requestId,
        auditOp,
        undefined,
        Date.now() - startedAt,
        'UNAUTHORIZED',
        '令牌校验失败'
      )
      writeResponse(errorFrame('UNAUTHORIZED', '未授权的桥接请求'))
      return
    }

    const rawOp = parsed.op
    if (typeof rawOp !== 'string' || (!isBridgeReadOp(rawOp) && !isBridgeWriteOp(rawOp))) {
      auditOp = opLabelOf(rawOp)
      auditBridgeRejected(
        requestId,
        auditOp,
        undefined,
        Date.now() - startedAt,
        'INVALID_PARAMS',
        '不支持的操作'
      )
      writeResponse(errorFrame('INVALID_PARAMS', '不支持的操作'))
      return
    }
    auditOp = rawOp

    const params = parsed.params === undefined ? {} : parsed.params
    try {
      let result: unknown
      if (isBridgeReadOp(rawOp)) {
        result = await runReadOp(rawOp, params, controller.signal)
      } else if (isBridgeWriteOp(rawOp)) {
        result = await executeWriteOp(rawOp, params, controller.signal, options.allowWrite)
      } else {
        throw new BridgeOpError('INVALID_PARAMS', '不支持的操作')
      }
      auditBridgeSuccess(requestId, rawOp, params, Date.now() - startedAt)
      writeResponse({ ok: true, result })
    } catch (error) {
      const durationMs = Date.now() - startedAt
      if (error instanceof BridgeOpError) {
        auditBridgeRejected(
          requestId,
          rawOp,
          params,
          durationMs,
          error.code,
          error.message,
          error.details
        )
        writeResponse(errorFrame(error.code, error.message))
        return
      }
      auditBridgeInternalError(requestId, rawOp, params, durationMs, error)
      writeResponse(errorFrame('INTERNAL_ERROR', '操作失败'))
    }
  }

  socket.on('data', (chunk: Buffer) => {
    if (handled) return
    buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk])
    const newlineIndex = buffer.indexOf(0x0a)
    if (newlineIndex === -1) {
      if (buffer.length > BRIDGE_FRAME_MAX_BYTES) {
        handled = true
        failEarly('FRAME_TOO_LARGE', '请求帧超出大小上限')
      }
      return
    }
    if (newlineIndex > BRIDGE_FRAME_MAX_BYTES) {
      handled = true
      failEarly('FRAME_TOO_LARGE', '请求帧超出大小上限')
      return
    }
    handled = true
    const line = buffer.subarray(0, newlineIndex).toString('utf8').replace(/\r$/, '')
    buffer = Buffer.alloc(0)
    const task = processLine(line).catch((error: unknown) => {
      log.error('MCP 桥接处理请求异常', { requestId, error })
    })
    pending.add(task)
    void task.finally(() => {
      pending.delete(task)
    })
  })
}
