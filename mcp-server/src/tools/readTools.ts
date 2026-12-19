/**
 * 只读 MCP 工具注册兼容门面：实现已按业务域拆分到 `./read/*`，
 * 此处保留原导出路径（`registerReadTools`）以兼容既有入口引用。
 */
export { registerReadTools } from './read'
