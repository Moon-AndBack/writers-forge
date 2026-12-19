import {
  listCleanWords,
  summarizeCleanWords,
  type CleanWordCategory
} from '../../../database/cleanWords'
import { isCleanWordCategory, isCleanWordSource } from '../../../validation/cleanWordInput'
import type { CleanWordsReadOp } from '../../../../shared/mcp/ops/cleanWords'
import { BridgeOpError } from '../../errors'
import { requireParams } from '../shared'
import type { OpHandler } from '../types'

function opListCleanWords(params: unknown): unknown {
  const raw = requireParams(params)

  let source: 'builtin' | 'user' | undefined
  if (raw.source !== undefined) {
    if (!isCleanWordSource(raw.source)) {
      throw new BridgeOpError('INVALID_PARAMS', "参数 source 仅允许 'builtin' 或 'user'")
    }
    source = raw.source
  }
  let category: CleanWordCategory | undefined
  if (raw.category !== undefined) {
    if (!isCleanWordCategory(raw.category)) {
      throw new BridgeOpError('INVALID_PARAMS', '参数 category 非法')
    }
    category = raw.category
  }
  if (raw.enabledOnly !== undefined && typeof raw.enabledOnly !== 'boolean') {
    throw new BridgeOpError('INVALID_PARAMS', '参数 enabledOnly 须为布尔值')
  }

  const rows = listCleanWords({ source, category })
  return raw.enabledOnly === true ? rows.filter((row) => row.enabled) : rows
}

function opGetCleanWordsSummary(params: unknown): unknown {
  requireParams(params)
  return summarizeCleanWords()
}

/** cleanWords 域只读操作处理表。 */
export const CLEAN_WORDS_READ_HANDLERS: Record<CleanWordsReadOp, OpHandler> = {
  list_clean_words: opListCleanWords,
  get_clean_words_summary: opGetCleanWordsSummary
}
