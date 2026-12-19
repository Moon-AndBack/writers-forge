import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { BridgeClient } from '../../bridgeClient'
import { registerBooksWriteTools } from './books'
import { registerChapterReplaceWriteTools } from './chapterReplace'
import { registerChaptersWriteTools } from './chapters'
import { registerChapterVolumesWriteTools } from './chapterVolumes'
import { registerCleanWordsWriteTools } from './cleanWords'
import { registerOutlineWriteTools } from './outline'
import { registerPlotWriteTools } from './plot'
import { registerThreadsWriteTools } from './threads'
import { registerWorldWriteTools } from './world'

/** 在 McpServer 上注册全部写工具（按业务域聚合；默认注册，实际执行由应用侧 MCP 服务与确认开关控制）。 */
export function registerWriteTools(server: McpServer, client: BridgeClient): void {
  registerBooksWriteTools(server, client)
  registerChaptersWriteTools(server, client)
  registerChapterVolumesWriteTools(server, client)
  registerChapterReplaceWriteTools(server, client)
  registerOutlineWriteTools(server, client)
  registerPlotWriteTools(server, client)
  registerWorldWriteTools(server, client)
  registerThreadsWriteTools(server, client)
  registerCleanWordsWriteTools(server, client)
}
