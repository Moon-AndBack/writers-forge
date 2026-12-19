import type { BridgeErrorCode } from '../../shared/mcp/bridgeProtocol'
import type { AuditParamSummary } from './audit'

/** 业务错误：携带协议错误码、安全中文文案（不含路径 / SQLite 细节）与可选审计摘要。 */
export class BridgeOpError extends Error {
  readonly code: BridgeErrorCode
  readonly details?: AuditParamSummary

  constructor(code: BridgeErrorCode, message: string, details?: AuditParamSummary) {
    super(message)
    this.name = 'BridgeOpError'
    this.code = code
    this.details = details
  }
}
