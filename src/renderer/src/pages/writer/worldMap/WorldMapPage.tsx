import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../../../components/EmptyState'
import type { CanvasGraphHandle } from '../../../components/graph-canvas'
import { LoadErrorState } from '../../../components/LoadErrorState'
import { WORLD_GRAPH_ENTITY_TYPE_ORDER, WORLD_GRAPH_GROUP_ORDER } from './worldGraph'
import type { WorldGraphEntityType, WorldGraphGroup } from './worldGraph'
import { useWorldMapData } from './useWorldMapData'
import { useWorldMapGraph } from './useWorldMapGraph'
import WorldMapGraphCanvas from './WorldMapGraphCanvas'
import WorldMapDetails from './WorldMapDetails'
import WorldMapFilters from './WorldMapFilters'
import type { WorldMapFiltersHandle } from './WorldMapFilters'
import { buildWorldMapParentMap, collectWorldMapNodes, revealWorldMapNode } from './worldMapCanvas'
import { createDefaultWorldMapFilters, isWorldMapNodeVisible } from './worldMapFilterModel'
import type { WorldMapFilterState } from './worldMapFilterModel'
import type { WorldMapSlots } from './worldMapSlots'

export interface WorldMapPageProps {
  /** 当前书籍 id：全量实体与关系都按书读取。 */
  bookId?: string
  /** 关闭关系大图：清除 URL 参数后三栏恢复原位内容。 */
  onClose: () => void
  /** 写作页三栏中的常驻插槽：左筛选 / 中画布 / 右详情。 */
  slots: WorldMapSlots
}

/**
 * 世界观关系大图（写作页三栏原位渲染）。
 *
 * 数据、筛选、搜索、选中与键盘逻辑不变；中栏画布改用共享 `CanvasGraph` 力导向
 * 引擎，并继续经 `createPortal` 分发到 `Writer` 三栏内的常驻插槽：左筛选、中画布、
 * 右详情。全屏层、页内头部与关闭按钮已移除，入口与 active 态由标题栏承载。
 *
 * 键盘：`Esc` 关闭；`Ctrl/Cmd + F` 聚焦搜索；`Ctrl/Cmd + Shift + G` 与标题栏入口
 * 一致，打开态下即关闭。写作快捷键由 `Writer` 在打开期间整体禁用，本层只负责自身
 * 退出；设置 / 帮助等模态打开时让位，避免一次按键关两层。
 */
export default function WorldMapPage({ bookId, onClose, slots }: WorldMapPageProps) {
  const { t: tMap } = useTranslation('worldMap')
  const data = useWorldMapData(bookId ?? '')
  const { graph } = useWorldMapGraph(data.rows, data.refs)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [filters, setFilters] = useState<WorldMapFilterState>(() => createDefaultWorldMapFilters())
  /** 折叠集合受控：CanvasGraph 只隐藏折叠节点自身以外的全部后代。 */
  const [collapsedIds, setCollapsedIds] = useState<ReadonlySet<number>>(() => new Set())
  /** 搜索 / 详情对端点击后的待居中节点；等可见集合更新、引擎同步后再执行。 */
  const [pendingCenterId, setPendingCenterId] = useState<number | null>(null)
  const graphRef = useRef<CanvasGraphHandle | null>(null)
  const filtersRef = useRef<WorldMapFiltersHandle | null>(null)

  const nodes = useMemo(() => collectWorldMapNodes(graph), [graph])
  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes])
  const rowById = useMemo(() => new Map(data.rows.map((row) => [row.id, row])), [data.rows])
  /** 层级 / 归属父链：折叠与搜索展开祖先共用。 */
  const parentById = useMemo(() => buildWorldMapParentMap(graph), [graph])

  /** 可见节点集合：类型 + 未连线开关，不参与折叠判断（折叠由引擎处理）。 */
  const visibleNodeIds = useMemo(() => {
    const ids = new Set<number>()
    for (const node of nodes) {
      if (isWorldMapNodeVisible(node, filters)) ids.add(node.id)
    }
    return ids
  }, [nodes, filters])

  /** 左栏筛选转换为引擎的可见类型 / 关系组集合，引用随开关变化。 */
  const visibleTypes = useMemo(() => {
    const types = new Set<string>()
    for (const type of WORLD_GRAPH_ENTITY_TYPE_ORDER) {
      if (filters.types[type]) types.add(type)
    }
    return types
  }, [filters.types])

  const visibleGroups = useMemo(() => {
    const groups = new Set<string>()
    for (const group of WORLD_GRAPH_GROUP_ORDER) {
      if (filters.groups[group]) groups.add(group)
    }
    return groups
  }, [filters.groups])

  const selectedNode =
    selectedId === null || !visibleNodeIds.has(selectedId)
      ? null
      : (nodeById.get(selectedId) ?? null)
  const selectedRow = selectedNode === null ? null : (rowById.get(selectedNode.id) ?? null)
  const totalNodes = useMemo(
    () => Object.values(graph.countsByType).reduce((sum, count) => sum + count, 0),
    [graph.countsByType]
  )

  /** 详情缓存签名：书籍或列表行 revision 变化时，右栏按需详情整体失效。 */
  const dataSignature = useMemo(
    () => `${bookId ?? ''}|${data.rows.map((row) => `${row.id}:${row.revision}`).join(',')}`,
    [bookId, data.rows]
  )

  /**
   * 提交筛选状态：选中节点在新状态下不可见时立即清空（不依赖 effect 级联渲染）；
   * 关系组开关不参与节点可见性，因此不会因关边而清空选中。
   */
  const applyFilters = useCallback(
    (next: WorldMapFilterState): void => {
      setFilters(next)
      if (selectedId === null) return
      const selected = nodeById.get(selectedId)
      if (selected === undefined || !isWorldMapNodeVisible(selected, next)) {
        setSelectedId(null)
        setPendingCenterId(null)
      }
    },
    [nodeById, selectedId]
  )

  const setTypeVisible = useCallback(
    (type: WorldGraphEntityType, visible: boolean): void => {
      if (filters.types[type] === visible) return
      applyFilters({ ...filters, types: { ...filters.types, [type]: visible } })
    },
    [applyFilters, filters]
  )

  const setGroupVisible = useCallback(
    (group: WorldGraphGroup, visible: boolean): void => {
      if (filters.groups[group] === visible) return
      applyFilters({ ...filters, groups: { ...filters.groups, [group]: visible } })
    },
    [applyFilters, filters]
  )

  const setShowUnlinked = useCallback(
    (visible: boolean): void => {
      if (filters.showUnlinked === visible) return
      applyFilters({ ...filters, showUnlinked: visible })
    },
    [applyFilters, filters]
  )

  /** 折叠 / 展开单个节点（引擎只在有后代的世界观 / 势力上提供徽标）。 */
  const toggleCollapse = useCallback((id: number): void => {
    setCollapsedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  /**
   * 搜索 / 详情对端定位：若目标被类型开关、未连线开关或折叠祖先隐藏，先恢复其
   * 可见性；搜索本身不隐藏其他节点。随后选中并请求画布居中。
   */
  const locateNode = useCallback(
    (id: number): void => {
      const node = nodeById.get(id)
      if (node === undefined) return
      setFilters((prev) => {
        const typeVisible = prev.types[node.type]
        const unlinkedVisible = prev.showUnlinked || node.degree > 0
        if (typeVisible && unlinkedVisible) return prev
        return {
          ...prev,
          types: typeVisible ? prev.types : { ...prev.types, [node.type]: true },
          showUnlinked: unlinkedVisible
        }
      })
      setCollapsedIds((prev) => revealWorldMapNode(parentById, prev, id))
      setSelectedId(id)
      setPendingCenterId(id)
    },
    [nodeById, parentById]
  )

  // 等待筛选 / 折叠展开与新节点同步进模拟器后再居中。
  useEffect(() => {
    if (pendingCenterId === null || !visibleNodeIds.has(pendingCenterId)) return
    const frame = requestAnimationFrame(() => {
      graphRef.current?.centerOnNode(pendingCenterId)
      setPendingCenterId(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [pendingCenterId, visibleNodeIds])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing) return
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return

      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }

      // Ctrl/Cmd + F 聚焦左栏搜索；不拦截 Esc（整页关闭仍由上面的分支负责）。
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === 'f'
      ) {
        event.preventDefault()
        filtersRef.current?.focusSearch()
        return
      }

      if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey) return
      if (event.key.toLowerCase() !== 'g') return
      event.preventDefault()
      onClose()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const showLoading = data.loading
  const showError = !data.loading && data.error
  /** 数据为空，或当前筛选后没有任何可见节点（含「仅显示已连线」隐藏全部孤立点）。 */
  const showEmpty = !data.loading && !data.error && (totalNodes === 0 || visibleNodeIds.size === 0)
  const showCanvas = !showLoading && !showError && !showEmpty
  /** 筛选全空时仍保留左栏，用户可直接恢复类型 / 未连线开关，不必刷新页面。 */
  const showFilters = !showLoading && !showError && totalNodes > 0

  const filtersSlot = slots.filters.current
  const canvasSlot = slots.canvas.current
  const detailsSlot = slots.details.current
  if (!filtersSlot || !canvasSlot || !detailsSlot) return null

  return (
    <>
      {createPortal(
        showFilters ? (
          <WorldMapFilters
            ref={filtersRef}
            nodes={nodes}
            filters={filters}
            countsByType={graph.countsByType}
            countsByGroup={graph.countsByGroup}
            onTypeChange={setTypeVisible}
            onGroupChange={setGroupVisible}
            onShowUnlinkedChange={setShowUnlinked}
            onLocateNode={locateNode}
          />
        ) : null,
        filtersSlot
      )}

      {createPortal(
        <div className="wf-map-slot__canvas">
          {showCanvas ? (
            <WorldMapGraphCanvas
              ref={graphRef}
              graph={graph}
              bookId={bookId ?? ''}
              selectedId={selectedId}
              visibleTypes={visibleTypes}
              visibleGroups={visibleGroups}
              hideUnlinked={!filters.showUnlinked}
              collapsedIds={collapsedIds}
              onSelectNode={setSelectedId}
              onToggleCollapse={toggleCollapse}
            />
          ) : (
            <div className="wf-map-slot__stage">
              {showLoading ? (
                <div className="wf-map-slot__loading">{tMap('loading')}</div>
              ) : showError ? (
                <LoadErrorState onRetry={data.retry} />
              ) : showEmpty ? (
                <EmptyState title={tMap('empty')} description={tMap('emptyDesc')} />
              ) : null}
            </div>
          )}
        </div>,
        canvasSlot
      )}

      {createPortal(
        <WorldMapDetails
          node={selectedNode}
          row={selectedRow}
          bookId={bookId ?? ''}
          dataSignature={dataSignature}
          edges={graph.edges}
          nodeById={nodeById}
          onLocateNode={locateNode}
        />,
        detailsSlot
      )}
    </>
  )
}
