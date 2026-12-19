import type { BridgeWriteOp } from '../../../shared/mcp/bridgeProtocol'
import { BOOKS_CONFIRM_DETAIL_BUILDERS } from './books'
import { CHAPTERS_CONFIRM_DETAIL_BUILDERS } from './chapters'
import { CLEAN_WORDS_CONFIRM_DETAIL_BUILDERS } from './cleanWords'
import { OUTLINE_CONFIRM_DETAIL_BUILDERS } from './outline'
import { PLOT_CONFIRM_DETAIL_BUILDERS } from './plot'
import { isRecord, type ConfirmDetailBuilder } from './shared'
import { THREADS_CONFIRM_DETAIL_BUILDERS } from './threads'
import { WORLD_CONFIRM_DETAIL_BUILDERS } from './world'

/** 全部写操作确认摘要构建表（各业务域自动合并；新增域操作只改对应域文件）。 */
const WRITE_CONFIRM_DETAIL_BUILDERS: Record<BridgeWriteOp, ConfirmDetailBuilder> = {
  ...BOOKS_CONFIRM_DETAIL_BUILDERS,
  ...CHAPTERS_CONFIRM_DETAIL_BUILDERS,
  ...OUTLINE_CONFIRM_DETAIL_BUILDERS,
  ...PLOT_CONFIRM_DETAIL_BUILDERS,
  ...WORLD_CONFIRM_DETAIL_BUILDERS,
  ...THREADS_CONFIRM_DETAIL_BUILDERS,
  ...CLEAN_WORDS_CONFIRM_DETAIL_BUILDERS
}

/**
 * 生成原生确认框摘要（工具名 + 目标 id / 名称 / 数量 / 模式等简洁信息）。
 * 绝不放入大段正文、完整富文本 JSON 或其它长内容。
 */
export function buildWriteConfirmDetail(op: BridgeWriteOp, params: unknown): string {
  const raw = isRecord(params) ? params : {}
  const lines: string[] = [`工具：${op}`]
  if (Object.prototype.hasOwnProperty.call(WRITE_CONFIRM_DETAIL_BUILDERS, op)) {
    WRITE_CONFIRM_DETAIL_BUILDERS[op](raw, lines)
  }
  return lines.join('\n')
}
