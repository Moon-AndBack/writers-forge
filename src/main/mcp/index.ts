import { app } from 'electron'
import { logger } from '../logger'
import { getSetting, setSetting } from '../database/settings'
import { BRIDGE_PROTOCOL_VERSION } from '../../shared/mcp/bridgeProtocol'
import { MCP_ENABLED_KEY, decodeMcpEnabled } from '../../shared/mcp/settings'
import { startBridgeServer, type BridgeServerHandle } from './bridgeServer'
import {
  clearBridgeDiscovery,
  createBridgeToken,
  prepareBridgeEndpoint,
  resolveBridgeEndpoint,
  writeBridgeDiscovery
} from './discovery'

/**
 * 主进程 MCP 桥接入口。
 *
 * 日常开关是设置键 `mcp:enabled`（默认关闭，仅显式 `'true'` 开启），由「设置 → MCP」
 * 的总开关经专用 IPC 启停；开启后读 / 写工具全部可用（写操作是否弹确认框由
 * `mcp:confirmWrites` 控制，默认开启）。
 *
 * 启动参数 `--mcp-bridge` / `WRITERS_FORGE_MCP_BRIDGE=1` 仅作为「未保存过设置」时的
 * 开发兜底：启动成功后会持久化 `mcp:enabled='true'`；设置值已存在时设置优先。
 * 旧 `--mcp-allow-write` 参数仍可解析，但不再参与门控。
 */

const log = logger.scope('mcp')

export interface BridgeSwitches {
  enabled: boolean
  /** 兼容保留：旧 `--mcp-allow-write` 参数解析，不再用于门控。 */
  allowWrite: boolean
}

/** 解析启动参数（参数优先，环境变量兜底便于开发）。 */
export function readBridgeSwitches(
  argv: readonly string[] = process.argv,
  env: NodeJS.ProcessEnv = process.env
): BridgeSwitches {
  return {
    enabled: argv.includes('--mcp-bridge') || env.WRITERS_FORGE_MCP_BRIDGE === '1',
    allowWrite: argv.includes('--mcp-allow-write') || env.WRITERS_FORGE_MCP_ALLOW_WRITE === '1'
  }
}

export interface McpBridgeStatus {
  /** 服务是否处于开启意图（与已持久化 / 已成功开启的状态一致）。 */
  enabled: boolean
  /** 桥接是否正在监听（持有活动监听句柄）。 */
  running: boolean
}

export interface McpBridgeOperationResult extends McpBridgeStatus {
  ok: boolean
  error?: string
}

interface ActiveBridge {
  handle: BridgeServerHandle
  endpoint: string
  token: string
}

interface InternalOpResult {
  ok: boolean
  error?: string
}

let activeBridge: ActiveBridge | null = null
/** 最近一次成功的开关意图（启动设置 / 启停切换后更新）。 */
let bridgeEnabled = false
/** 应用退出阶段：停止桥接并拒绝新的启停 / 落库。 */
let quitting = false
/** 启停串行队列：快速切换、启动中关闭、关闭中开启、失败后重试均按顺序收敛。 */
let transitionQueue: Promise<void> = Promise.resolve()

function enqueueTransition<T>(task: () => Promise<T>): Promise<T> {
  const run = transitionQueue.then(task)
  transitionQueue = run.then(
    () => undefined,
    () => undefined
  )
  return run
}

/** 查询当前 MCP 服务状态（不访问数据库，退出阶段也可安全调用）。 */
export function getMcpBridgeStatus(): McpBridgeStatus {
  return { enabled: bridgeEnabled, running: activeBridge !== null }
}

/** 应用是否已进入退出 / 停止桥接阶段（IPC 据此拒绝切换与落库）。 */
export function isMcpBridgeShuttingDown(): boolean {
  return quitting
}

/** 启动桥接监听（调用方已串行化；失败时清理句柄与发现文件并返回固定安全文案）。 */
async function startBridgeInternal(): Promise<InternalOpResult> {
  if (activeBridge) return { ok: true }
  if (quitting) return { ok: false, error: '应用正在退出，无法启动 MCP 服务' }

  let handle: BridgeServerHandle | null = null
  let endpoint = ''
  let token = ''
  try {
    const userDataDir = app.getPath('userData')
    endpoint = resolveBridgeEndpoint(userDataDir)
    token = createBridgeToken()
    prepareBridgeEndpoint(endpoint)
    handle = await startBridgeServer({ endpoint, token, allowWrite: true })
    writeBridgeDiscovery({ token, endpoint, allowWrite: true })
    activeBridge = { handle, endpoint, token }
    log.info('MCP 桥接已启动', {
      protocolVersion: BRIDGE_PROTOCOL_VERSION,
      transport: 'pipe',
      allowWrite: true
    })
    return { ok: true }
  } catch (error) {
    log.error('MCP 桥接启动失败', { error })
    if (handle) {
      try {
        await handle.close()
      } catch (closeError) {
        log.error('MCP 桥接启动失败后关闭监听失败', { error: closeError })
      }
    }
    if (token !== '' && endpoint !== '') {
      try {
        clearBridgeDiscovery({ token, endpoint })
      } catch (clearError) {
        log.error('MCP 桥接启动失败后清理发现文件失败', { error: clearError })
      }
    }
    activeBridge = null
    return { ok: false, error: 'MCP 服务启动失败' }
  }
}

/** 停止桥接（幂等）：关闭监听、中止活动连接与在途请求、清理发现文件与令牌。 */
async function stopBridgeInternal(): Promise<InternalOpResult> {
  const active = activeBridge
  if (!active) return { ok: true }
  activeBridge = null
  try {
    await active.handle.close()
  } catch (error) {
    log.error('MCP 桥接关闭监听失败', { error })
  }
  try {
    clearBridgeDiscovery({ token: active.token, endpoint: active.endpoint })
  } catch (error) {
    log.error('MCP 桥接清理发现文件失败', { error })
  }
  log.info('MCP 桥接已停止')
  return { ok: true }
}

/** 读取设置与启动兜底参数，决定启动时是否开启（设置值存在时设置优先）。 */
function resolveStartupDesired(): {
  desired: boolean
  persistOnSuccess: boolean
  persisted: boolean
} {
  let raw: string | null = null
  try {
    raw = getSetting(MCP_ENABLED_KEY)
  } catch (error) {
    log.error('读取 MCP 服务设置失败，回退启动参数', { error })
  }
  if (raw !== null) {
    const persisted = decodeMcpEnabled(raw)
    return { desired: persisted, persistOnSuccess: false, persisted }
  }
  const desired = readBridgeSwitches().enabled
  return { desired, persistOnSuccess: desired, persisted: false }
}

/**
 * 应用启动时初始化 MCP 桥接（不抛出、不阻塞主启动流程）。
 *
 * - 设置 `mcp:enabled` 已存在：按设置决定（`'false'` 时即使带启动参数也不启动）；
 * - 设置为 null：按 `--mcp-bridge` / 环境变量兜底，成功启动后持久化 `'true'`。
 */
export async function startMcpBridge(): Promise<McpBridgeOperationResult> {
  try {
    return await enqueueTransition(async (): Promise<McpBridgeOperationResult> => {
      if (quitting) {
        return {
          ok: false,
          enabled: bridgeEnabled,
          running: activeBridge !== null,
          error: '应用正在退出，无法启动 MCP 服务'
        }
      }

      const { desired, persistOnSuccess, persisted } = resolveStartupDesired()
      if (!desired) {
        bridgeEnabled = false
        await stopBridgeInternal()
        return { ok: true, enabled: false, running: activeBridge !== null }
      }

      const started = await startBridgeInternal()
      if (!started.ok) {
        // 持久化值为 true 时保持与设置一致；仅靠启动参数兜底时失败不开启也不落库。
        bridgeEnabled = persisted
        return {
          ok: false,
          enabled: bridgeEnabled,
          running: activeBridge !== null,
          error: started.error ?? 'MCP 服务启动失败'
        }
      }
      bridgeEnabled = true
      if (persistOnSuccess) {
        try {
          setSetting(MCP_ENABLED_KEY, 'true')
        } catch (error) {
          log.error('持久化 MCP 服务开启设置失败', { error })
        }
      }
      return { ok: true, enabled: true, running: activeBridge !== null }
    })
  } catch (error) {
    log.error('MCP 桥接启动流程异常', { error })
    return {
      ok: false,
      enabled: false,
      running: activeBridge !== null,
      error: 'MCP 服务启动失败'
    }
  }
}

/**
 * 串行切换 MCP 服务启停（IPC 专用入口；不写数据库，持久化由 IPC 在成功后执行）。
 *
 * - 开启：已在监听直接成功；否则启动监听并写发现文件 / 令牌；
 * - 关闭：停止监听、中止活动连接并清理发现文件 / 令牌（已停直接成功）；
 * - 退出阶段一律拒绝；失败返回 `{ ok: false, error }`。
 */
export async function setMcpBridgeEnabled(enabled: boolean): Promise<McpBridgeOperationResult> {
  try {
    return await enqueueTransition(async (): Promise<McpBridgeOperationResult> => {
      if (quitting) {
        return {
          ok: false,
          enabled: bridgeEnabled,
          running: activeBridge !== null,
          error: '应用正在退出，无法更改 MCP 服务状态'
        }
      }

      if (enabled) {
        const started = await startBridgeInternal()
        if (!started.ok) {
          return {
            ok: false,
            enabled: bridgeEnabled,
            running: activeBridge !== null,
            error: started.error ?? 'MCP 服务启动失败'
          }
        }
        bridgeEnabled = true
        return { ok: true, enabled: true, running: activeBridge !== null }
      }

      const stopped = await stopBridgeInternal()
      if (!stopped.ok) {
        return {
          ok: false,
          enabled: bridgeEnabled,
          running: activeBridge !== null,
          error: stopped.error ?? 'MCP 服务停止失败'
        }
      }
      bridgeEnabled = false
      return { ok: true, enabled: false, running: activeBridge !== null }
    })
  } catch (error) {
    log.error('切换 MCP 服务状态异常', { enabled, error })
    return {
      ok: false,
      enabled: bridgeEnabled,
      running: activeBridge !== null,
      error: enabled ? 'MCP 服务启动失败' : 'MCP 服务停止失败'
    }
  }
}

/**
 * 停止 MCP 桥接（幂等；应用退出 `will-quit` 调用）：
 * 标记进入退出阶段，串行等待在途启停并关闭监听、销毁活动连接、清理发现文件与令牌。
 */
export async function stopMcpBridge(): Promise<void> {
  quitting = true
  try {
    await enqueueTransition(async () => {
      bridgeEnabled = false
      await stopBridgeInternal()
    })
  } catch (error) {
    log.error('停止 MCP 桥接流程异常', { error })
  }
}
