import { handleTrusted } from './trustedSender'
import { getEntityRevision } from '../database/entities'
import { matchEntities, matchEntitiesMany } from '../match/entityMatcher'

/**
 * 实体域 IPC：通道前缀 `entities:`。
 *
 * 通道 → 入参 / 出参：
 * - entities:match   (bookId: string, text: string)  → EntityMatch[]（词表取统一设定库主表）
 * - entities:matchMany(bookId: string, texts: string[]) → EntityMatch[][]（等长同序，复用一次词表）
 * - entities:revision(bookId: string)                → string（词表版本签名，供渲染层缓存失效）
 *
 * 说明：`entities:match` / `entities:revision` 的数据源为统一设定库
 * （`world_entities` + `world_aliases`），通道名保留以兼容既有调用方。
 */
export function registerEntitiesIpc(): void {
  handleTrusted('entities:match', (_event, bookId: unknown, text: unknown) => {
    if (typeof bookId !== 'string' || typeof text !== 'string') return []
    return matchEntities(bookId, text)
  })

  // 批量匹配：一次取匹配器 / 只算一次词表版本，供列表层批量算实体胶囊（避免每段一次 IPC）。
  // 入参逐项校验；非法返回空数组，调用方按长度对齐并静默为空。
  handleTrusted('entities:matchMany', (_event, bookId: unknown, texts: unknown) => {
    if (typeof bookId !== 'string' || !Array.isArray(texts)) return []
    if (!texts.every((text): text is string => typeof text === 'string')) return []
    return matchEntitiesMany(bookId, texts)
  })

  // 词表版本签名（统一设定库实体 / 别名任一变更即变）：供渲染层段落匹配缓存判定失效。
  handleTrusted('entities:revision', (_event, bookId: unknown) => {
    if (typeof bookId !== 'string') return ''
    return getEntityRevision(bookId)
  })
}
