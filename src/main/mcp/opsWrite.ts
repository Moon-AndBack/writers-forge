/**
 * MCP 桥接写操作兼容门面：实现已按业务域拆分到 `./ops/write/*`，
 * 确认摘要构建拆分到 `./confirmDetails/*`，此处保留原导出路径以兼容既有引用。
 */
export { runWriteOp } from './ops/write'
export { buildWriteConfirmDetail } from './confirmDetails'
