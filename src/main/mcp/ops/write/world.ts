import type { WorldWriteOp } from '../../../../shared/mcp/ops/world'
import type { OpHandler } from '../types'
import { WORLD_ENTITY_WRITE_HANDLERS } from './worldEntities'
import { WORLD_RELATION_WRITE_HANDLERS } from './worldRefs'
import { WORLD_SUBTYPE_WRITE_HANDLERS } from './worldSubtypes'

/** world 域写操作处理表（实体 / 子类 / 关系三个子模块合并）。 */
export const WORLD_WRITE_HANDLERS: Record<WorldWriteOp, OpHandler> = {
  ...WORLD_ENTITY_WRITE_HANDLERS,
  ...WORLD_SUBTYPE_WRITE_HANDLERS,
  ...WORLD_RELATION_WRITE_HANDLERS
}
