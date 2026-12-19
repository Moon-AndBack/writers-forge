import type { BridgeReadOp } from '../../../../shared/mcp/bridgeProtocol'
import { dispatchOp, type OpHandler } from '../types'
import { BOOKS_READ_HANDLERS } from './books'
import { CHAPTERS_READ_HANDLERS } from './chapters'
import { CLEAN_WORDS_READ_HANDLERS } from './cleanWords'
import { OUTLINE_READ_HANDLERS } from './outline'
import { PLOT_READ_HANDLERS } from './plot'
import { THREADS_READ_HANDLERS } from './threads'
import { WORLD_READ_HANDLERS } from './world'

/** 全部只读操作处理表（各业务域自动合并；新增域操作只改对应域文件）。 */
const READ_HANDLERS: Record<BridgeReadOp, OpHandler> = {
  ...BOOKS_READ_HANDLERS,
  ...CHAPTERS_READ_HANDLERS,
  ...OUTLINE_READ_HANDLERS,
  ...PLOT_READ_HANDLERS,
  ...WORLD_READ_HANDLERS,
  ...THREADS_READ_HANDLERS,
  ...CLEAN_WORDS_READ_HANDLERS
}

/** 执行只读操作（仅白名单 op；写 / 未知 op 在此前的 server 层已被拒绝）。 */
export async function runReadOp(
  op: BridgeReadOp,
  params: unknown,
  signal?: AbortSignal
): Promise<unknown> {
  return dispatchOp(READ_HANDLERS, op, params, signal)
}
