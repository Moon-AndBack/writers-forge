/**
 * MCP 桥接协议 · cleanWords 域操作参数表（只读 / 写入）。
 *
 * 新增本域操作时只改本文件：参数表与 op 名数组同步维护，
 * `src/shared/mcp/ops/index.ts` 会自动聚合进桥接协议。
 * 类别枚举与主进程 `database/cleanWordCategories.ts` 的单一真源保持同步
 * （共享层不得反向依赖主进程数据库模块）。
 */

/** 违禁词类别枚举（与 `CLEAN_WORD_CATEGORIES` 逐项一致）。 */
export const BRIDGE_CLEAN_WORD_CATEGORIES = [
  'sexual',
  'minorSexual',
  'gambling',
  'drug',
  'fraud',
  'violence',
  'weapon',
  'minor',
  'other'
] as const

/** 违禁词类别类型。 */
export type BridgeCleanWordCategory = (typeof BRIDGE_CLEAN_WORD_CATEGORIES)[number]

/** cleanWords 域只读操作参数表。 */
export interface CleanWordsReadOpParamsMap {
  list_clean_words: {
    source?: 'builtin' | 'user'
    category?: BridgeCleanWordCategory
    enabledOnly?: boolean
  }
  get_clean_words_summary: Record<string, never>
}

/** cleanWords 域只读操作名联合。 */
export type CleanWordsReadOp = keyof CleanWordsReadOpParamsMap

/** cleanWords 域只读操作名白名单。 */
export const CLEAN_WORDS_READ_OPS = [
  'list_clean_words',
  'get_clean_words_summary'
] as const satisfies readonly CleanWordsReadOp[]

/** cleanWords 域写操作参数表。 */
export interface CleanWordsWriteOpParamsMap {
  import_clean_words: {
    words: Array<{
      word: string
      category: BridgeCleanWordCategory
      replacement?: string
    }>
  }
  set_clean_word_enabled: { id: number; enabled: boolean }
  set_clean_word_category_enabled: { category: BridgeCleanWordCategory; enabled: boolean }
  delete_clean_word: { id: number }
}

/** cleanWords 域写操作名联合。 */
export type CleanWordsWriteOp = keyof CleanWordsWriteOpParamsMap

/** cleanWords 域写操作名白名单。 */
export const CLEAN_WORDS_WRITE_OPS = [
  'import_clean_words',
  'set_clean_word_enabled',
  'set_clean_word_category_enabled',
  'delete_clean_word'
] as const satisfies readonly CleanWordsWriteOp[]
