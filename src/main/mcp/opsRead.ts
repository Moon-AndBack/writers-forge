/**
 * MCP 桥接只读操作兼容门面：实现已按业务域拆分到 `./ops/read/*`，
 * 此处保留原导出路径（`runReadOp` / `BridgeOpError`）以兼容既有引用。
 */
export { BridgeOpError } from './errors'
export { runReadOp } from './ops/read'
