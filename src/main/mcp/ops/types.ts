import { BridgeOpError } from '../errors'

/** 域操作处理函数：入参由各 handler 独立校验；可取消操作透传 AbortSignal。 */
export type OpHandler = (params: unknown, signal?: AbortSignal) => unknown | Promise<unknown>

/** 按 handler 注册表分发 op；未知 op（含原型链属性名）统一返回 INVALID_PARAMS。 */
export function dispatchOp<Op extends string>(
  handlers: Record<Op, OpHandler>,
  op: Op,
  params: unknown,
  signal?: AbortSignal
): unknown | Promise<unknown> {
  if (!Object.prototype.hasOwnProperty.call(handlers, op)) {
    throw new BridgeOpError('INVALID_PARAMS', '不支持的操作')
  }
  return handlers[op](params, signal)
}
