import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../../../../components/EmptyState'
import { LoadErrorState } from '../../../../components/LoadErrorState'
import { CanvasGraph, CanvasGraphLegend } from '../../../../components/graph-canvas'
import { buildOrgChart } from '../orgChart'
import type { OrgChartConflict, OrgChartResult } from '../orgChart'
import { buildOrgChartCanvasModel } from './orgChartCanvas'

/** 组织架构只关心这四类关系：层级两码 + 平级 + 归属（成员）。 */
const ORG_REF_CODES = ['superior', 'subordinate', 'peer', 'belongs_to']

export interface OrgChartViewProps {
  /** 当前书籍 id。 */
  bookId: string
  /** 当前选中实体 id；用于画布 selectedId 高亮（命中势力或角色成员均可）。 */
  activeId: number | null
  /** 选中势力节点：由页面层负责切换右栏与未保存守卫；角色成员不触发。 */
  onSelect: (id: number) => void
}

/**
 * 势力组织架构视图：只拉取势力与角色实体、全书关系，交给 `buildOrgChart` 推导，
 * 再经 `orgChartCanvas` 适配为 CanvasGraph 分层模型（根在上、下级向下、成员挂在
 * 所属势力下）；平级画无箭头虚线、只绘制不参与分层，无任何层级 / 归属 / 平级边
 * 的势力由引擎收入底部托盘。世界观不参与层级与成员。冲突（环 / 方向 / 多父）以
 * 可折叠浮层提示条叠加在画布左下角。
 *
 * 数据源：
 * - `worldEntity:list(bookId, 'faction' | 'character')`：势力作为组织节点，角色行只用于
 *   补成员名 / 子类（`belongs_to` 两端都需要实体行才能认定成员）；
 * - `worldEntity:listRefsByBook(bookId, 四码)`：refs-only，不 JOIN 正文，避免 IPC 过大。
 *
 * 架构视图不受标题栏筛选影响，始终全量：本组件不接筛选条件、不裁剪节点；切到架构时
 * 标题栏整行筛选收起但不改变 Context 里的条件，切回卡片视图后按原条件恢复。
 *
 * 视图每次切入时挂载并重新拉取（关系可能在卡片视图里刚改过）；失败时给出重试。
 */
export default function OrgChartView({
  bookId,
  activeId,
  onSelect
}: OrgChartViewProps): ReactElement {
  const { t } = useTranslation('dossier')
  const { t: tCommon } = useTranslation('common')
  // 图例类型 / 关系组文案复用世界观关系图既有 key，不新增 i18n 资源。
  const { t: tMap } = useTranslation('worldMap')
  const [result, setResult] = useState<OrgChartResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [collapsedIds, setCollapsedIds] = useState<ReadonlySet<number>>(() => new Set<number>())

  useEffect(() => {
    let cancelled = false

    void (async () => {
      setLoading(true)
      setError(false)
      setResult(null)
      try {
        const [factions, characters, refs] = await Promise.all([
          window.api.worldEntity.list(bookId, 'faction'),
          window.api.worldEntity.list(bookId, 'character'),
          window.api.worldEntity.listRefsByBook(bookId, ORG_REF_CODES)
        ])
        if (cancelled) return
        const entities = [...factions, ...characters].map((row) => ({
          id: row.id,
          entityType: row.entityType,
          name: row.name,
          subType: row.subType,
          presetKey: row.presetKey,
          aliases: row.aliases
        }))
        setResult(buildOrgChart(entities, refs))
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

  const model = useMemo(() => {
    if (result === null) return null
    return buildOrgChartCanvasModel(result, {
      faction: tMap('typeFaction'),
      character: tMap('typeCharacter'),
      hierarchy: tMap('legendHierarchy'),
      belonging: tMap('legendBelonging'),
      peer: t('orgChart.legendPeer'),
      edgeSuperior: t('orgChart.edgeSuperior'),
      edgeSubordinate: t('orgChart.edgeSubordinate'),
      edgeBelonging: t('orgChart.edgeBelonging'),
      edgePeer: t('orgChart.edgePeer'),
      unnamed: t('unnamed')
    })
  }, [result, t, tMap])

  // 冲突行里的实体名：适配器模型已覆盖全部势力与角色成员。
  const nameById = useMemo(() => {
    const names = new Map<number, string>()
    for (const node of model?.nodes ?? []) names.set(node.id, node.name)
    return names
  }, [model])

  const toggleCollapse = useCallback((id: number): void => {
    setCollapsedIds((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  // 角色成员只读：仅保留画布内的悬停 / 键盘高亮，不切换右侧详情。
  const selectNode = useCallback(
    (id: number): void => {
      if (model !== null && model.memberIds.has(id)) return
      onSelect(id)
    },
    [model, onSelect]
  )

  const retry = (): void => setAttempt((value) => value + 1)
  const isEmpty = result !== null && result.roots.length === 0 && result.orphans.length === 0

  const conflictLine = (conflict: OrgChartConflict): string => {
    const names = conflict.entityIds.map((id) => {
      const name = nameById.get(id)
      return name === undefined || name.trim() === '' ? `#${id}` : name
    })
    if (conflict.kind === 'multi-parent') {
      return t('orgChart.conflicts.multiParentLine', {
        child: names[0] ?? '',
        parents: names.slice(1).join(' / ')
      })
    }
    const kind =
      conflict.kind === 'direction'
        ? t('orgChart.conflicts.direction')
        : t('orgChart.conflicts.cycle')
    return t('orgChart.conflicts.line', {
      kind,
      names: names.join(conflict.kind === 'cycle' ? ' → ' : ' / ')
    })
  }

  return (
    <div className="org-chart-view">
      {loading || error || result === null || model === null || isEmpty ? (
        <div className="org-chart-view__stage">
          {loading ? (
            <div className="dossier-detail__empty">{tCommon('loading')}</div>
          ) : error ? (
            <LoadErrorState onRetry={retry} />
          ) : (
            <EmptyState title={t('orgChart.emptyTitle')} description={t('orgChart.emptyDesc')} />
          )}
        </div>
      ) : (
        <>
          <CanvasGraph
            model={model}
            selectedId={activeId}
            collapsedIds={collapsedIds}
            onSelectNode={selectNode}
            onToggleCollapse={toggleCollapse}
            hideUnlinked={false}
            unlinkedTitle={t('orgChart.unlinkedTitle')}
            unlinkedHint={t('orgChart.unlinkedHint')}
            groupUnlinkedByType
            layoutMode="layered"
            minScale={0.1}
            maxScale={2}
            ariaLabel={t('orgChart.canvasLabel')}
            positionCacheKey={`org:${bookId}`}
          />
          <CanvasGraphLegend types={model.types} groups={model.groups} />
        </>
      )}

      {/* 数据问题提示：绝对定位浮层（见 CSS：左下，避开左上图例与右下缩放控件）；
          不参与 flex 布局，展开 / 收起都不占画布高度。 */}
      {result !== null && result.conflicts.length > 0 ? (
        <details className="org-chart-conflicts">
          <summary>{t('orgChart.conflicts.title', { count: result.conflicts.length })}</summary>
          <p className="org-chart-conflicts__hint">{t('orgChart.conflicts.hint')}</p>
          <ul className="org-chart-conflicts__list">
            {result.conflicts.map((conflict, index) => (
              <li
                key={`${conflict.kind}-${conflict.refIds.join('-')}-${index}`}
                className="org-chart-conflicts__item"
              >
                <span>{conflictLine(conflict)}</span>
                {conflict.refIds.length > 0 ? (
                  <span className="org-chart-conflicts__refs">
                    {t('orgChart.conflicts.refs', { ids: conflict.refIds.join(', ') })}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  )
}
