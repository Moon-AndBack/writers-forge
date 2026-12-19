import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * MCP 薄进程运行配置。
 *
 * `allowWrite` 仅为兼容旧配置保留的解析结果（旧 `--allow-write` 参数与环境变量
 * 仍可传入且不报错），不再参与工具注册或启用门控。
 */
export interface McpServerConfig {
  userDataDir: string
  /** @deprecated 旧写工具开关，仅兼容解析；全部 101 个工具始终注册。 */
  allowWrite: boolean
}

/** 打包态应用目录名（与主进程 appPaths.ts 的 APP_DIR_NAME 对齐）。 */
const APP_DIR_NAME = "Writer's Forge"

/** 默认 userData 目录：按平台推导（可用 --user-data-dir 或环境变量覆盖）。 */
export function defaultUserDataDir(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform
): string {
  if (platform === 'win32') {
    const appData =
      env.APPDATA && env.APPDATA.trim() !== '' ? env.APPDATA : join(homedir(), 'AppData', 'Roaming')
    return join(appData, APP_DIR_NAME)
  }
  if (platform === 'darwin') {
    return join(homedir(), 'Library', 'Application Support', APP_DIR_NAME)
  }
  const configHome =
    env.XDG_CONFIG_HOME && env.XDG_CONFIG_HOME.trim() !== ''
      ? env.XDG_CONFIG_HOME
      : join(homedir(), '.config')
  return join(configHome, APP_DIR_NAME)
}

/**
 * 解析 MCP 进程参数：
 * - `--user-data-dir <dir>` / `--user-data-dir=<dir>`（优先于环境变量 `WRITERS_FORGE_USER_DATA_DIR`）；
 * - 旧 `--allow-write` 及环境变量 `WRITERS_FORGE_MCP_ALLOW_WRITE=1` 仅兼容解析保留，
 *   不再影响工具注册。
 */
export function parseMcpServerConfig(
  argv: readonly string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform
): McpServerConfig {
  let cliUserDataDir: string | undefined
  let allowWrite = false

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--user-data-dir') {
      const value = argv[index + 1]
      if (value === undefined || value.trim() === '') {
        throw new Error('选项 --user-data-dir 需要一个目录参数')
      }
      cliUserDataDir = value
      index += 1
    } else if (arg.startsWith('--user-data-dir=')) {
      const value = arg.slice('--user-data-dir='.length)
      if (value.trim() === '') {
        throw new Error('选项 --user-data-dir 需要一个目录参数')
      }
      cliUserDataDir = value
    } else if (arg === '--allow-write') {
      // 旧参数：兼容接受但不影响工具注册（默认已注册全部工具）。
      allowWrite = true
    }
  }

  const envDir = env.WRITERS_FORGE_USER_DATA_DIR
  let userDataDir: string
  if (cliUserDataDir !== undefined) {
    userDataDir = cliUserDataDir
  } else if (envDir !== undefined && envDir.trim() !== '') {
    userDataDir = envDir
  } else {
    userDataDir = defaultUserDataDir(env, platform)
  }

  if (env.WRITERS_FORGE_MCP_ALLOW_WRITE === '1') allowWrite = true

  return { userDataDir, allowWrite }
}
