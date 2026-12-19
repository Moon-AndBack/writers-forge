import { getCleanWord } from '../../database/cleanWords'
import { CLEAN_WORD_CATEGORIES } from '../../database/cleanWordCategories'
import { MAX_IMPORT_WORDS } from '../../validation/cleanWordInput'
import type { CleanWordsWriteOp } from '../../../shared/mcp/ops/cleanWords'
import { formatNumber, isRecord, type ConfirmDetailBuilder } from './shared'

/**
 * 违禁词域确认摘要：只展示 id / 枚举 / 状态 / 计数 / 来源，
 * **绝不输出词条 word / replacement 原文**。
 */
function categoryDistribution(rawWords: unknown): string {
  if (!Array.isArray(rawWords)) return '—'
  const counts = new Map<string, number>()
  for (const item of rawWords) {
    if (!isRecord(item) || typeof item.category !== 'string') continue
    if (!(CLEAN_WORD_CATEGORIES as readonly string[]).includes(item.category)) continue
    counts.set(item.category, (counts.get(item.category) ?? 0) + 1)
  }
  const parts = CLEAN_WORD_CATEGORIES.filter((category) => counts.has(category)).map(
    (category) => `${category}×${counts.get(category) ?? 0}`
  )
  return parts.length > 0 ? parts.join('、') : '—'
}

function enabledTargetLabel(value: unknown): string {
  if (value === true) return '启用（enabled）'
  if (value === false) return '禁用（disabled）'
  return '非法值'
}

function cleanWordSourceOf(rawId: unknown): string {
  if (typeof rawId !== 'number' || !Number.isInteger(rawId) || rawId <= 0) return '—'
  try {
    return getCleanWord(rawId)?.source ?? '—'
  } catch {
    return '—'
  }
}

const buildImportCleanWords: ConfirmDetailBuilder = (raw, lines) => {
  const countLine = Array.isArray(raw.words)
    ? `${raw.words.length} 条（上限 ${MAX_IMPORT_WORDS} 条）`
    : '—（入参非法）'
  lines.push(
    `词条数量：${countLine}`,
    `类别分布：${categoryDistribution(raw.words)}`,
    '来源：user（强制；不接受内置来源）',
    '说明：同词已存在时仅更新内置词的类别 / 替代词（保留 enabled，计入 updated），用户词字段不动；空白词计入 skipped；任一词条非法整批拒绝；摘要与审计不记录词条原文'
  )
}

const buildSetCleanWordEnabled: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `违禁词 id：${formatNumber(raw.id)}`,
    `目标状态：${enabledTargetLabel(raw.enabled)}`,
    '说明：仅切换单条启用状态；摘要不展示词条原文'
  )
}

const buildSetCleanWordCategoryEnabled: ConfirmDetailBuilder = (raw, lines) => {
  const categoryLabel =
    typeof raw.category === 'string' &&
    (CLEAN_WORD_CATEGORIES as readonly string[]).includes(raw.category)
      ? raw.category
      : '非法值'
  lines.push(
    `类别：${categoryLabel}`,
    `目标状态：${enabledTargetLabel(raw.enabled)}`,
    '范围：仅 source=builtin 的内置词（用户自建词不受影响）',
    '说明：返回 updated 为变更行数（0 也合法）；摘要不展示词条原文'
  )
}

const buildDeleteCleanWord: ConfirmDetailBuilder = (raw, lines) => {
  lines.push(
    `违禁词 id：${formatNumber(raw.id)}`,
    `来源：${cleanWordSourceOf(raw.id)}`,
    '注意：永久删除用户违禁词，不可恢复（内置词不可删除，仅可禁用；目标为内置词返回 CONFLICT）；摘要不含词条原文'
  )
}

/** cleanWords 域写操作确认摘要构建表。 */
export const CLEAN_WORDS_CONFIRM_DETAIL_BUILDERS: Record<CleanWordsWriteOp, ConfirmDetailBuilder> =
  {
    import_clean_words: buildImportCleanWords,
    set_clean_word_enabled: buildSetCleanWordEnabled,
    set_clean_word_category_enabled: buildSetCleanWordCategoryEnabled,
    delete_clean_word: buildDeleteCleanWord
  }
