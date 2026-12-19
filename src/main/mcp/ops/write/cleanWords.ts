import {
  deleteCleanWord,
  getCleanWord,
  importCleanWords,
  setCategoryEnabled,
  setCleanWordEnabled
} from '../../../database/cleanWords'
import {
  MAX_IMPORT_WORDS,
  isCleanWordCategory,
  parseCleanWordImportWords
} from '../../../validation/cleanWordInput'
import type { CleanWordsWriteOp } from '../../../../shared/mcp/ops/cleanWords'
import { BridgeOpError } from '../../errors'
import { requireParams, requirePositiveInt } from '../shared'
import type { OpHandler } from '../types'

function opImportCleanWords(params: unknown): unknown {
  const raw = requireParams(params)
  const words = parseCleanWordImportWords(raw)
  if (!words) {
    throw new BridgeOpError(
      'INVALID_PARAMS',
      `参数 words 须为最多 ${MAX_IMPORT_WORDS} 条合法词条数组（word ≤100 字符、category 合法、replacement ≤200 字符）`
    )
  }
  for (const entry of words) {
    if (entry.word.trim() === '') {
      throw new BridgeOpError('INVALID_PARAMS', '参数 words[].word 须为非空字符串')
    }
  }
  // 来源固定为 user：内置词库只由主进程播种 / 版本更新流程管理。
  return importCleanWords(words, 'user')
}

function opSetCleanWordEnabled(params: unknown): unknown {
  const raw = requireParams(params)
  const id = requirePositiveInt(raw.id, 'id')
  if (typeof raw.enabled !== 'boolean') {
    throw new BridgeOpError('INVALID_PARAMS', '参数 enabled 须为布尔值')
  }
  const ok = setCleanWordEnabled(id, raw.enabled)
  if (!ok) throw new BridgeOpError('NOT_FOUND', '违禁词不存在')
  return { ok: true, enabled: raw.enabled }
}

function opSetCleanWordCategoryEnabled(params: unknown): unknown {
  const raw = requireParams(params)
  if (!isCleanWordCategory(raw.category)) {
    throw new BridgeOpError('INVALID_PARAMS', '参数 category 非法')
  }
  if (typeof raw.enabled !== 'boolean') {
    throw new BridgeOpError('INVALID_PARAMS', '参数 enabled 须为布尔值')
  }
  const updated = setCategoryEnabled(raw.category, raw.enabled)
  return { updated }
}

function opDeleteCleanWord(params: unknown): unknown {
  const id = requirePositiveInt(requireParams(params).id, 'id')
  const existing = getCleanWord(id)
  if (!existing) throw new BridgeOpError('NOT_FOUND', '违禁词不存在')
  if (existing.source === 'builtin') {
    throw new BridgeOpError('CONFLICT', '内置违禁词不可删除，只能禁用')
  }
  if (!deleteCleanWord(id)) throw new BridgeOpError('NOT_FOUND', '违禁词不存在')
  return { ok: true }
}

/** cleanWords 域写操作处理表。 */
export const CLEAN_WORDS_WRITE_HANDLERS: Record<CleanWordsWriteOp, OpHandler> = {
  import_clean_words: opImportCleanWords,
  set_clean_word_enabled: opSetCleanWordEnabled,
  set_clean_word_category_enabled: opSetCleanWordCategoryEnabled,
  delete_clean_word: opDeleteCleanWord
}
