import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createBridgeClient } from './bridgeClient'
import { registerReadTools } from './tools/readTools'
import { registerWriteTools } from './tools/writeTools'
import { parseMcpServerConfig } from './userData'

/**
 * Writer's Forge MCP stdio 薄进程入口。
 *
 * stdout 仅承载 MCP 协议帧；所有日志 / 错误一律写 stderr，禁止 console.log。
 * 本进程不直接访问数据库、不偷偷启动应用，只经本地桥接转发到运行中的主进程。
 * 默认注册全部 101 个工具（只读 30 + 写入 71）；能否执行由应用侧
 * 「设置 → MCP」总开关与写操作确认开关决定。
 */

const SERVER_NAME = "writer's-forge"
const SERVER_VERSION = '1.0.0'

function writeStderr(message: string): void {
  process.stderr.write(`[writers-forge-mcp] ${message}\n`)
}

function formatError(error: unknown): string {
  if (error instanceof Error) return error.stack ?? error.message
  return String(error)
}

async function main(): Promise<void> {
  const config = parseMcpServerConfig()
  writeStderr('启动（注册全部 101 个工具：只读 30 + 写入 71）')

  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      instructions:
        "Writer's Forge MCP 服务：读取本地书籍、章节、大纲、剧情线、世界观设定、伏笔与灵感，并提供写入工具。请先在应用「设置 → MCP」中开启 MCP 服务（开发兜底可用 --mcp-bridge 启动应用）；写工具是否逐次弹确认框由同一分区的「MCP 写操作确认」开关控制（默认开启），关闭后写入直接执行。"
    }
  )
  const client = createBridgeClient(config.userDataDir)
  registerReadTools(server, client)
  registerWriteTools(server, client)

  const transport = new StdioServerTransport()
  await server.connect(transport)
  writeStderr('已连接 stdio 传输，等待 MCP 请求')
}

process.on('uncaughtException', (error) => {
  writeStderr(`未捕获异常：${formatError(error)}`)
  process.exit(1)
})

process.on('unhandledRejection', (reason) => {
  writeStderr(`未处理的 Promise 拒绝：${formatError(reason)}`)
  process.exit(1)
})

main().catch((error: unknown) => {
  writeStderr(`启动失败：${formatError(error)}`)
  process.exit(1)
})
