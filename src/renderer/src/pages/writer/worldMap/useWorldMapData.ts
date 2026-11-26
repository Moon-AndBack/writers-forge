import { useCallback, useEffect, useState } from 'react'
import type { BookRefRow, WorldEntityRow } from '../../../../../preload/types/worldEntity'

export interface WorldMapDataState {
  /** 四类 + 境界体系等全部实体行（境界体系由 `buildWorldGraph` 过滤）。 */
  rows: WorldEntityRow[]
  /** 全书 refs-only 关系行（不 JOIN 正文）。 */
  refs: BookRefRow[]
  loading: boolean
  error: boolean
  /** 重新拉取（错误态重试）。 */
  retry: () => void
}

/**
 * 世界观四类图 · 数据加载。
 *
 * 一次 `Promise.all` 并行取全量实体与全书关系：
 * - `worldEntity.list(bookId)`：不传类型，境界体系等由 `buildWorldGraph` 过滤；
 * - `worldEntity.listRefsByBook(bookId)`：refs-only，避免 JOIN 正文撑大 IPC。
 *
 * 三态由调用方按 loading → error → empty → content 排列；每次重试都重新发起两路
 * 请求。`bookId` 为空时直接落空态，不发 IPC。
 */
export function useWorldMapData(bookId: string): WorldMapDataState {
  const [rows, setRows] = useState<WorldEntityRow[]>([])
  const [refs, setRefs] = useState<BookRefRow[]>([])
  const [loading, setLoading] = useState(bookId !== '')
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false

    void (async () => {
      if (bookId === '') {
        if (cancelled) return
        setRows([])
        setRefs([])
        setLoading(false)
        setError(false)
        return
      }

      setLoading(true)
      setError(false)
      setRows([])
      setRefs([])

      try {
        const [entityRows, refRows] = await Promise.all([
          window.api.worldEntity.list(bookId),
          window.api.worldEntity.listRefsByBook(bookId)
        ])
        if (cancelled) return
        setRows(entityRows)
        setRefs(refRows)
      } catch {
        if (!cancelled) setError(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [bookId, attempt])

  const retry = useCallback((): void => setAttempt((value) => value + 1), [])

  return { rows, refs, loading, error, retry }
}
