import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { BridgeClient } from '../../bridgeClient'
import { registerBooksReadTools } from './books'
import { registerChaptersReadTools } from './chapters'
import { registerCleanWordsReadTools } from './cleanWords'
import { registerOutlineReadTools } from './outline'
import { registerPlotReadTools } from './plot'
import { registerThreadsReadTools } from './threads'
import { registerWorldReadTools } from './world'

/** 在 McpServer 上注册全部只读工具（按业务域聚合；新增域工具只改对应域文件）。 */
export function registerReadTools(server: McpServer, client: BridgeClient): void {
  registerBooksReadTools(server, client)
  registerChaptersReadTools(server, client)
  registerOutlineReadTools(server, client)
  registerPlotReadTools(server, client)
  registerWorldReadTools(server, client)
  registerThreadsReadTools(server, client)
  registerCleanWordsReadTools(server, client)
}
