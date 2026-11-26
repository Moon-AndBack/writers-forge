/**
 * 全书关系大图 · 右栏详情按需读取（`worldEntity:get`）。
 *
 * 设计口径：
 * - **按需**：选中节点才发请求；列表行已提供名称 / 别名 / 性别 / 出生年 / 品阶档位 /
 *   纯文本摘要，详情只补分类字段、标签与 `bodyJson`；
 * - **LRU 20–50**：缓存以「数据签名 + 实体 id」为键，容量 30；命中后移到队尾，
 *   超限淘汰最久未用项。`null`（条目已不存在）同样缓存，避免反复请求；
 * - **快速切换**：effect cleanup 置 `cancelled`，旧请求返回后丢弃，不写缓存 / state；
 * - **签名变化清空**：书籍或列表行 `revision` 变化时整体清空（调用方传 `dataSignature`）；
 * - **失败不缓存**：错误只标记当前请求，`retry` 重发；关闭大图时 hook 卸载，缓存自然丢弃。
 *
 * 缓存挂在 `useState` 的稳定 Map 上而非 ref：渲染期需要读取命中项以跳过加载态，
 * 请求完成 / 签名变化在 effect 或事件回调里写入，符合 react-hooks 规则。
 */
import { useCallback, useEffect, useState } from 'react'
import type { WorldEntityDetail } from '../../../../../preload/types/worldEntity'

/** 缓存容量（需求区间 20–50）。 */
const CACHE_LIMIT = 30

interface DetailRequestState {
  /** `${dataSignature}|${entityId}`。 */
  key: string
  detail: WorldEntityDetail | null
  error: boolean
}

export interface WorldMapEntityDetailState {
  /** 当前实体详情；`null` = 尚未读取 / 读取中 / 条目已不存在。 */
  detail: WorldEntityDetail | null
  /** 当前实体是否正在读取（缓存命中不闪加载态）。 */
  loading: boolean
  /** 当前实体读取是否失败（失败不缓存）。 */
  error: boolean
  /** 重新读取当前实体。 */
  retry: () => void
}

/**
 * 按选中实体读取详情。
 *
 * @param dataSignature 书籍 + 列表行 revision 签名：变化时清空缓存并重新读取。
 * @param entityId 当前选中实体；`null` 不发请求。
 */
export function useWorldMapEntityDetail(
  dataSignature: string,
  entityId: number | null
): WorldMapEntityDetailState {
  const [cache] = useState<Map<string, WorldEntityDetail | null>>(() => new Map())
  const [state, setState] = useState<DetailRequestState | null>(null)
  const [attempt, setAttempt] = useState(0)

  const detailKey = entityId === null ? null : `${dataSignature}|${entityId}`

  // 书籍 / 数据签名变化：旧缓存失效，避免把上一版分类字段或正文贴到新数据上。
  // 新 key 本身含签名，首次渲染不会命中旧项；这里只负责释放旧条目。
  useEffect(() => {
    cache.clear()
  }, [cache, dataSignature])

  useEffect(() => {
    if (detailKey === null || entityId === null) return

    const cached = cache.get(detailKey)
    if (cached !== undefined) {
      // 命中后移到队尾，保持 Map 插入序 = LRU 序。
      cache.delete(detailKey)
      cache.set(detailKey, cached)
      return
    }

    let cancelled = false

    void window.api.worldEntity
      .get(entityId)
      .then((detail) => {
        if (cancelled) return
        const entry = detail ?? null
        cache.delete(detailKey)
        cache.set(detailKey, entry)
        while (cache.size > CACHE_LIMIT) {
          const oldest = cache.keys().next().value
          if (oldest === undefined) break
          cache.delete(oldest)
        }
        setState({ key: detailKey, detail: entry, error: false })
      })
      .catch(() => {
        // 失败不缓存：重试会重新发 IPC。
        if (cancelled) return
        setState({ key: detailKey, detail: null, error: true })
      })

    return () => {
      cancelled = true
    }
  }, [cache, detailKey, entityId, attempt])

  const retry = useCallback((): void => {
    // 清空当前请求结果，重发前立即回到加载态（失败结果不进缓存）。
    setState(null)
    setAttempt((value) => value + 1)
  }, [])

  const cached = detailKey === null ? undefined : cache.get(detailKey)
  const matches = state !== null && state.key === detailKey
  const error = matches && state.error
  const detail = matches ? state.detail : (cached ?? null)
  const loading = detailKey !== null && !error && !matches && cached === undefined

  return { detail, loading, error, retry }
}

export default useWorldMapEntityDetail
