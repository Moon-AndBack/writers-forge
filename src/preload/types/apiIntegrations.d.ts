import type { CleanWordsApi } from './cleanWords'
import type { OneDriveApi } from './onedrive'
import type { BackupApi } from './backup'
import type { UpdateApi } from './update'
import type { AiApi } from './ai'
import type { McpApi } from './mcp'

/**
 * preload 类型域 · 更新 / AI / 违禁词 / 云备份 / 本地备份通道签名。
 *
 * 自 `window.d.ts` 按域拆出（§3 单文件 ≤500 行），由 `window.d.ts` 的 `Api`
 * 组合导出；与 `index.ts` 的 `api` 对象逐一对应。
 */
export interface IntegrationsApi {
  /** 应用内更新：状态 / 检查 / 手动下载 / 安装 / 跳过版本 + 状态订阅 */
  update: UpdateApi
  /** AI 域：配置（仅掩码视图）/ 模型列表 / 连通性测试 / 流式对话 + 会话与消息 */
  ai: AiApi
  /** 违禁词库：词表浏览 / 计数 / 检测用启用词 / 用户词导入（来源固定 user）/ 启停 / 删除 */
  cleanWords: CleanWordsApi
  /** OneDrive 备份：授权 / 状态 / 手动备份 + 进度订阅（错误以结构化 code 回传） */
  onedrive: OneDriveApi
  /** 本地备份 / 恢复：列表 / 立即备份 / 恢复 / 整库导出 / 打开目录 / 删除 */
  backup: BackupApi
  /** MCP 服务：状态查询 + 设置内启停（`mcp:enabled` 仅经专用 IPC 写入） */
  mcp: McpApi
}
