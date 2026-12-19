import type { BridgeWriteOp } from '../../../../shared/mcp/bridgeProtocol'
import { BridgeOpError } from '../../errors'
import { dispatchOp, type OpHandler } from '../types'
import { BOOKS_WRITE_HANDLERS } from './books'
import { CHAPTERS_WRITE_HANDLERS } from './chapters'
import { CLEAN_WORDS_WRITE_HANDLERS } from './cleanWords'
import { OUTLINE_WRITE_HANDLERS } from './outline'
import { PLOT_WRITE_HANDLERS } from './plot'
import { THREADS_WRITE_HANDLERS } from './threads'
import { WORLD_WRITE_HANDLERS } from './world'

/** 全部写操作处理表（各业务域自动合并；新增域操作只改对应域文件）。 */
const WRITE_HANDLERS: Record<BridgeWriteOp, OpHandler> = {
  ...BOOKS_WRITE_HANDLERS,
  ...CHAPTERS_WRITE_HANDLERS,
  ...OUTLINE_WRITE_HANDLERS,
  ...PLOT_WRITE_HANDLERS,
  ...WORLD_WRITE_HANDLERS,
  ...THREADS_WRITE_HANDLERS,
  ...CLEAN_WORDS_WRITE_HANDLERS
}

/** 执行写操作（仅白名单 op；权限 / 确认 / flush / reload 由 `bridgeServer.ts` 统一编排）。 */
export async function runWriteOp(
  op: BridgeWriteOp,
  params: unknown,
  signal?: AbortSignal
): Promise<unknown> {
  if (signal?.aborted) throw new BridgeOpError('CANCELLED', '请求已取消')
  return dispatchOp(WRITE_HANDLERS, op, params, signal)
}
