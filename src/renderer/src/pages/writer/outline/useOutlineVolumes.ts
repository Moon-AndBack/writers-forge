import { useCallback, useEffect, useState } from 'react'
import { createLogger } from '@renderer/lib/log'
import type { VolumeRow } from '../chapters/chapterTree'

/** 大纲卷源加载日志（转发至主进程落盘）。 */
const log = createLogger('useOutlineVolumes')

/** 稳定空数组（换书 / 未加载时复用，避免每次渲染新建引用）。 */
const EMPTY_VOLUMES: VolumeRow[] = []
const EMPTY_REFS: OutlineVolumeContentRef[] = []

/**
 * 卷级大纲载体行：为**承载卷纲的卷**解析其卷纲行（`scope='volume'`）——正文卷
 * （`kind='normal'`）与分组容器（`kind='group'`）均带卷纲行。
 * `id` 为卷纲行 id（`outline_items.id`），即编辑卷正文时的正文载体行 id（`contentId`）。
 */
export interface OutlineVolumeContentRef {
  volumeId: number
  /** 卷纲载体行 id（`scope='volume'`）；无卷纲行 → null。 */
  id: number | null
  /** 卷纲载体行 `updated_at`（SQLite UTC 文本）；无卷纲行 → null。供编辑头「最后编辑」。 */
  updatedAt: string | null
}

export interface OutlineVolumesStore {
  /**
   * 大纲页可见卷（`kind IN ('normal','group')`；分组容器置顶、正文卷在后；
   * 附动态 `numberIndex`）。与章节页共用同一卷池，故正文卷名称 / 顺序一致。
   */
  volumes: VolumeRow[]
  /**
   * 各**承载卷纲的卷**的卷纲载体行（`volumeId → 卷纲行 id`）。供 `EditorPane` 解析卷 /
   * 分组目标的正文载体行（`contentId`）；正文卷与分组容器均有卷纲行。
   */
  outlineVolumeRows: OutlineVolumeContentRef[]
  /** 是否仍在首次加载。 */
  loading: boolean
  /** 最近一次读取失败信息（`null` = 正常；已有数据时保留旧数据不清空）。 */
  loadError: unknown | null
  /** 重新拉取卷与卷纲载体（写操作后调用）。 */
  reload: () => Promise<void>
}

/**
 * 大纲卷源：为每个承载卷纲的卷（正文卷 / 分组容器）解析其卷级大纲正文行（`outline:listVolumeContentRefs` 批量轻量引用）。
 *
 * 与 `volumes/useVolumes` 的分工：后者读 `chapters:listVolumes`（章节页可见卷：`normal`+`custom`，
 * 含特殊 / 自定义卷，供两页共用池的**写**入口）；本 hook 读 `outline:listVolumes`
 * （大纲页可见卷：`normal`+`group`，含分组容器、排除自定义卷），并额外解析各卷的
 * **卷纲载体行**——这是「点开卷 / 分组 → 编辑卷纲」的唯一入口，章节页不涉及。
 */
export function useOutlineVolumes(bookId: string, enabled = true): OutlineVolumesStore {
  // 按书打标的数据态：换书后旧书数据自然失效；`bookId` 记录已加载 / 尝试加载的书，供保活跳过重复请求。
  const [state, setState] = useState<{
    bookId: string | null
    volumes: VolumeRow[]
    outlineVolumeRows: OutlineVolumeContentRef[]
    loading: boolean
    loadError: unknown | null
  }>({
    bookId: null,
    volumes: EMPTY_VOLUMES,
    outlineVolumeRows: EMPTY_REFS,
    loading: true,
    loadError: null
  })

  const sameBook = state.bookId === bookId
  const volumes = sameBook ? state.volumes : EMPTY_VOLUMES
  const outlineVolumeRows = sameBook ? state.outlineVolumeRows : EMPTY_REFS
  const loading = sameBook ? state.loading : true
  const loadError = sameBook ? state.loadError : null

  const runLoad = useCallback(
    async (isActive: () => boolean): Promise<void> => {
      const api = window.api?.outline
      if (!api || bookId === '') {
        if (!isActive()) return
        setState({
          bookId,
          volumes: EMPTY_VOLUMES,
          outlineVolumeRows: EMPTY_REFS,
          loading: false,
          loadError: null
        })
        return
      }
      try {
        const next = await api.listVolumes(bookId)
        // 为正文卷与分组容器解析卷纲载体行（两类卷均带 `scope='volume'` 卷纲行）。
        const outlineVolumes = next.filter(
          (volume) => volume.kind === 'normal' || volume.kind === 'group'
        )
        // 一次批量取全部卷纲行轻量引用，替代逐卷 `getVolumeOutline`（避免 N+1 与整份正文）。
        const contentRefs = await api.listVolumeContentRefs(bookId)
        const refByVolumeId = new Map(contentRefs.map((ref) => [ref.volumeId, ref]))
        const refs = outlineVolumes.map((volume): OutlineVolumeContentRef => {
          const ref = refByVolumeId.get(volume.id)
          return {
            volumeId: volume.id,
            id: ref?.id ?? null,
            updatedAt: ref?.updatedAt ?? null
          }
        })
        if (!isActive()) return
        setState({
          bookId,
          volumes: next,
          outlineVolumeRows: refs,
          loading: false,
          loadError: null
        })
      } catch (error) {
        log.warn('大纲卷 / 卷纲载体加载失败', error)
        if (isActive()) {
          setState((prev) => ({
            bookId,
            volumes: prev.bookId === bookId ? prev.volumes : EMPTY_VOLUMES,
            outlineVolumeRows: prev.bookId === bookId ? prev.outlineVolumeRows : EMPTY_REFS,
            loading: false,
            loadError: error
          }))
        }
      }
    },
    [bookId]
  )

  const load = useCallback(async (): Promise<void> => {
    await runLoad(() => true)
  }, [runLoad])

  useEffect(() => {
    // 未启用且当前书从未加载：不发请求（loading 派生为 true）；已为当前书加载过则保活。
    if (!enabled || state.bookId === bookId) return undefined
    let active = true
    void (async () => {
      await runLoad(() => active)
    })()
    return () => {
      active = false
    }
  }, [bookId, enabled, state.bookId, runLoad])

  return { volumes, outlineVolumeRows, loading, loadError, reload: load }
}
