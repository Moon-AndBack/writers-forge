/**
 * 写操作失败时抛回渲染层的固定脱敏文案（英文技术描述，不作为 UI 文案）。
 * 渲染层对写失败的提示统一走自身 i18n / 静默处理，不直接展示该 message。
 */
const IPC_WRITE_FAILED_MESSAGE = 'IPC write operation failed'

/**
 * 构造脱敏后的 IPC 写失败异常。
 * 原始异常须由调用方先用主进程日志记录，避免 SQLite / 文件系统内部信息经 IPC 外泄。
 */
export function createSanitizedIpcError(): Error {
  return new Error(IPC_WRITE_FAILED_MESSAGE)
}
