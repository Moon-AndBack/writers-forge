/**
 * 实体登场索引 · 阅读序快照（主进程，纯读）。
 *
 * 从 `entityAppearances.ts` 拆出（§3 单文件 ≤500 行）：本模块只负责读取
 * 「词表版本 + 卷 / 章阅读序骨架 + 结构签名」，不扫描正文、不持有缓存。
 *
 * 阅读序 = 卷展示序（自定义卷置顶、未分卷置底）→ 卷内 `PIN_RANK`
 * （top 特殊章 → 普通章 → 无 pin 特殊章 → bottom）→ `sort_order, id`，
 * 与章节页展示序一致；卷 / 章动态编号在读取时现算。
 */
import { getDb } from '../database/index'
import { CHAPTER_VISIBLE_VOLUME_KINDS } from '../database/chapterTypes'
import type { ChapterKind, VolumeKind } from '../database/chapterTypes'
import { coerceChapterKind, coerceVolumeKind } from '../database/chapterMappers'
import { getEntityRevision } from '../database/entities'
import { VOLUME_DISPLAY_ORDER_SQL } from '../database/chapterOrdering'

/** 章节页可见卷 kind 的 SQL 字面量（与 `listVolumes` 同口径：排除仅大纲页可见的分组容器）。 */
const VISIBLE_VOLUME_KINDS_SQL = CHAPTER_VISIBLE_VOLUME_KINDS.map((kind) => `'${kind}'`).join(', ')

/** 卷骨架（阅读序 + 动态卷号）。 */
export interface VolumeSkeleton {
  id: number
  kind: VolumeKind
  title: string
  isUnfiled: boolean
  sortOrder: number
  numberIndex: number
}

/** 章骨架（阅读序 + 卷内动态章号）。 */
export interface ChapterSkeleton {
  id: number
  volumeId: number
  kind: ChapterKind
  title: string
  specialPrefix: string | null
  sortOrder: number
  pin: string | null
  numberIndex: number
}

/** 一次结构快照：词表版本 + 阅读序骨架 + 结构签名（签名用于防漏挂的整书失效兜底）。 */
export interface ReadingSnapshot {
  revision: string
  signature: string
  volumes: VolumeSkeleton[]
  chapters: ChapterSkeleton[]
}

interface VolumeDbRow {
  id: number
  kind: string
  title: string
  isUnfiled: number
  sortOrder: number
}

interface ChapterDbRow {
  id: number
  volumeId: number
  kind: string
  title: string
  specialPrefix: string | null
  sortOrder: number
  pin: string | null
}

/** 读取阅读序骨架与词表版本；架查询只取必要列，成本远低于正文扫描。 */
export function readSnapshot(bookId: string): ReadingSnapshot {
  const db = getDb()
  const revision = getEntityRevision(bookId)

  // 卷：与 `listVolumes` 同口径（排除分组容器；自定义卷置顶、未分卷置底）。
  const volumeRows = db
    .prepare(
      `SELECT id, kind, title, is_unfiled AS isUnfiled, sort_order AS sortOrder
       FROM volumes
       WHERE book_id = ? AND deleted_at IS NULL AND kind IN (${VISIBLE_VOLUME_KINDS_SQL})
       ORDER BY ${VOLUME_DISPLAY_ORDER_SQL}`
    )
    .all(bookId) as VolumeDbRow[]

  let volumeNumber = 0
  const volumes: VolumeSkeleton[] = volumeRows.map((row) => {
    const kind = coerceVolumeKind(row.kind)
    if (kind === 'normal') volumeNumber += 1
    return {
      id: row.id,
      kind,
      title: row.title,
      isUnfiled: row.isUnfiled === 1,
      sortOrder: row.sortOrder,
      numberIndex: kind === 'normal' ? volumeNumber : 0
    }
  })

  // 章：一条 JOIN 按阅读序取全量（卷展示序 → PIN_RANK → sort_order, id）。
  // JOIN 后 `kind` / `sort_order` 等列名重复，故 PIN_RANK / 卷序表达式必须带 `c.` / `v.` 前缀，
  // 不能直接复用无前缀的 `PIN_RANK_SQL` / `VOLUME_DISPLAY_ORDER_SQL` 字面量。
  const chapterRows = db
    .prepare(
      `SELECT c.id AS id, c.volume_id AS volumeId, c.kind AS kind, c.title AS title,
              c.special_prefix AS specialPrefix, c.sort_order AS sortOrder, c.pin AS pin
       FROM chapters c
       JOIN volumes v ON v.id = c.volume_id
       WHERE c.book_id = ? AND c.deleted_at IS NULL AND v.deleted_at IS NULL
         AND v.kind IN (${VISIBLE_VOLUME_KINDS_SQL})
       ORDER BY CASE WHEN v.is_unfiled = 1 THEN 2 WHEN v.kind = 'custom' THEN 0 ELSE 1 END,
                v.sort_order, v.id,
                CASE WHEN c.pin = 'top' THEN 0 WHEN c.kind = 'normal' THEN 1
                     WHEN c.pin IS NULL THEN 2 ELSE 3 END,
                c.sort_order, c.id`
    )
    .all(bookId) as ChapterDbRow[]

  const chapterCounters = new Map<number, number>()
  const chapters: ChapterSkeleton[] = chapterRows.map((row) => {
    const kind = coerceChapterKind(row.kind)
    if (kind === 'special') {
      return {
        id: row.id,
        volumeId: row.volumeId,
        kind,
        title: row.title,
        specialPrefix: row.specialPrefix,
        sortOrder: row.sortOrder,
        pin: row.pin,
        numberIndex: 0
      }
    }
    const next = (chapterCounters.get(row.volumeId) ?? 0) + 1
    chapterCounters.set(row.volumeId, next)
    return {
      id: row.id,
      volumeId: row.volumeId,
      kind,
      title: row.title,
      specialPrefix: row.specialPrefix,
      sortOrder: row.sortOrder,
      pin: row.pin,
      numberIndex: next
    }
  })

  return {
    revision,
    // 结构签名：标题 / 归属 / 排序 / pin 任一变化都会改变签名（正文写入不在此列）。
    signature: JSON.stringify({ volumes, chapters }),
    volumes,
    chapters
  }
}
