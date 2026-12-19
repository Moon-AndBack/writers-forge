import { app } from 'electron'
import { createHash, randomBytes } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmdirSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BRIDGE_PROTOCOL_VERSION, type BridgeDiscoveryInfo } from '../../shared/mcp/bridgeProtocol'

/**
 * MCP 桥接发现文件管理：`<userData>/mcp/bridge.json` 与 `bridge.token`。
 *
 * - 端点名由 userData 路径哈希确定性派生，不暴露原始路径、避免 userData 路径过长；
 * - 令牌文件 best-effort 0600；清理时仅删除内容 / 归属仍匹配本进程写入的文件。
 */

const MCP_DIR_NAME = 'mcp'
const DISCOVERY_FILE_NAME = 'bridge.json'
const TOKEN_FILE_NAME = 'bridge.token'

/** 桥接发现目录：`<userData>/mcp`。 */
export function getBridgeDir(): string {
  return join(app.getPath('userData'), MCP_DIR_NAME)
}

/** 桥接发现文件路径。 */
export function getBridgeDiscoveryPath(): string {
  return join(getBridgeDir(), DISCOVERY_FILE_NAME)
}

/** 桥接令牌文件路径。 */
export function getBridgeTokenPath(): string {
  return join(getBridgeDir(), TOKEN_FILE_NAME)
}

/** 生成 32 字节随机令牌（hex 字符串）。 */
export function createBridgeToken(): string {
  return randomBytes(32).toString('hex')
}

/** 由 userData 路径派生确定性端点名（仅哈希，不含原始路径）。 */
export function resolveBridgeEndpoint(userDataDir: string): string {
  const hash = createHash('sha256').update(userDataDir).digest('hex').slice(0, 12)
  if (process.platform === 'win32') {
    return `\\\\.\\pipe\\writers-forge-mcp-${hash}`
  }
  return join(tmpdir(), `wf-mcp-${hash}.sock`)
}

/** 非 Windows 下清理上次异常退出残留的旧 socket 文件（Windows 命名管道无需清理）。 */
export function prepareBridgeEndpoint(endpoint: string): void {
  if (process.platform === 'win32') return
  if (!existsSync(endpoint)) return
  unlinkSync(endpoint)
}

export interface BridgeDiscoveryWriteInput {
  token: string
  endpoint: string
  allowWrite: boolean
}

/** 写入发现文件与令牌文件（token 文件 best-effort 0600）。 */
export function writeBridgeDiscovery(input: BridgeDiscoveryWriteInput): BridgeDiscoveryInfo {
  mkdirSync(getBridgeDir(), { recursive: true })
  const info: BridgeDiscoveryInfo = {
    protocolVersion: BRIDGE_PROTOCOL_VERSION,
    pid: process.pid,
    transport: 'pipe',
    path: input.endpoint,
    startedAt: new Date().toISOString(),
    allowWrite: input.allowWrite
  }

  const tokenPath = getBridgeTokenPath()
  writeFileSync(tokenPath, input.token, { encoding: 'utf8', mode: 0o600 })
  try {
    chmodSync(tokenPath, 0o600)
  } catch {
    // Windows 等不支持 POSIX 权限的平台上忽略（best-effort）
  }
  writeFileSync(getBridgeDiscoveryPath(), `${JSON.stringify(info, null, 2)}\n`, 'utf8')
  return info
}

export interface BridgeDiscoveryClearInput {
  token: string
  endpoint: string
}

/** 清理本进程写入的发现文件与令牌文件（仅当内容 / 归属仍匹配时删除）。 */
export function clearBridgeDiscovery(input: BridgeDiscoveryClearInput): void {
  const discoveryPath = getBridgeDiscoveryPath()
  try {
    const parsed = JSON.parse(readFileSync(discoveryPath, 'utf8')) as Partial<BridgeDiscoveryInfo>
    if (parsed.pid === process.pid && parsed.path === input.endpoint) {
      unlinkSync(discoveryPath)
    }
  } catch {
    // 文件不存在 / 无法解析：不清理非本进程写入的内容
  }

  const tokenPath = getBridgeTokenPath()
  try {
    if (readFileSync(tokenPath, 'utf8') === input.token) {
      unlinkSync(tokenPath)
    }
  } catch {
    // 同上
  }

  try {
    rmdirSync(getBridgeDir())
  } catch {
    // 目录非空（含其它文件）或不存在：忽略
  }
}
