import type { ThreadsWriteOp } from '../../../../shared/mcp/ops/threads'
import type { OpHandler } from '../types'
import { FORESHADOW_WRITE_HANDLERS } from './foreshadows'
import { INSPIRATION_WRITE_HANDLERS } from './inspirations'

/** threads 域（伏笔 + 灵感）写操作处理表（伏笔 / 灵感子模块合并）。 */
export const THREADS_WRITE_HANDLERS: Record<ThreadsWriteOp, OpHandler> = {
  ...FORESHADOW_WRITE_HANDLERS,
  ...INSPIRATION_WRITE_HANDLERS
}
