import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { Checkbox, SearchInput, Switch } from '../../../components/ui'
import { WORLD_GRAPH_ENTITY_TYPE_ORDER, WORLD_GRAPH_GROUP_ORDER } from './worldGraph'
import type { WorldGraphEntityType, WorldGraphGroup, WorldGraphNode } from './worldGraph'
import { searchWorldMapNodes } from './worldMapFilterModel'
import type { WorldMapFilterState } from './worldMapFilterModel'
import { WORLD_MAP_GROUP_LABEL_KEYS, WORLD_MAP_TYPE_LABEL_KEYS } from './worldMapLabels'
import { entityChipClass } from '../dossier/relationChip'

/** 图例中的边样式样例（与画布 CSS 的线型一一对应）。 */
const EDGE_LEGEND = [
  { key: 'hierarchy', dash: undefined, arrow: true, width: 1.75, label: 'legendHierarchy' },
  { key: 'belonging', dash: '5 3', arrow: true, width: 1.5, label: 'legendBelonging' },
  { key: 'character', dash: undefined, arrow: false, width: 1.5, label: 'legendCharacter' },
  { key: 'other', dash: '1.5 3.5', arrow: false, width: 1.5, label: 'legendOther' }
] as const

export interface WorldMapFiltersHandle {
  /** `Ctrl/Cmd + F` 聚焦搜索框并全选当前关键词。 */
  focusSearch: () => void
}

export interface WorldMapFiltersProps {
  /** 全量四类节点（含未连线），搜索不受当前筛选影响。 */
  nodes: readonly WorldGraphNode[]
  filters: WorldMapFilterState
  countsByType: Record<WorldGraphEntityType, number>
  countsByGroup: Record<WorldGraphGroup, number>
  onTypeChange: (type: WorldGraphEntityType, visible: boolean) => void
  onGroupChange: (group: WorldGraphGroup, visible: boolean) => void
  onShowUnlinkedChange: (visible: boolean) => void
  /** 搜索结果 / 详情对端点击：选中并居中。 */
  onLocateNode: (id: number) => void
}

/** 边样式样例：线型 + 线宽 + 箭头，颜色由 CSS 当前文字色决定。 */
function EdgeSample({
  dash,
  arrow,
  width
}: {
  dash: string | undefined
  arrow: boolean
  width: number
}): ReactElement {
  return (
    <svg
      className="wf-world-map-filters__edge-sample"
      viewBox="0 0 32 12"
      width="32"
      height="12"
      aria-hidden="true"
      focusable="false"
    >
      <line
        x1="0"
        y1="6"
        x2={arrow ? 21 : 30}
        y2="6"
        stroke="currentColor"
        strokeWidth={width}
        strokeLinecap="round"
        strokeDasharray={dash}
      />
      {arrow ? <path d="M20 1.5 L30 6 L20 10.5 Z" fill="currentColor" /> : null}
    </svg>
  )
}

/**
 * 左栏筛选 / 搜索 / 图例。
 *
 * 搜索始终基于全量节点（名称 + 别名 + 子类）；筛选开关只改变画布可见性，
 * 不改布局坐标。计数取 `countsByType` / `countsByGroup` 的全量口径，便于
 * 在关闭某类后仍知道原有规模。图例的线型与 `WorldMapEdge` 的 CSS 保持一致。
 */
const WorldMapFilters = forwardRef<WorldMapFiltersHandle, WorldMapFiltersProps>(
  function WorldMapFilters(
    {
      nodes,
      filters,
      countsByType,
      countsByGroup,
      onTypeChange,
      onGroupChange,
      onShowUnlinkedChange,
      onLocateNode
    },
    ref
  ): ReactElement {
    const { t } = useTranslation('worldMap')
    const inputRef = useRef<HTMLInputElement | null>(null)
    const [query, setQuery] = useState('')
    const hasQuery = query.trim() !== ''
    const results = useMemo(() => searchWorldMapNodes(nodes, query), [nodes, query])

    useImperativeHandle(
      ref,
      () => ({
        focusSearch: (): void => {
          inputRef.current?.focus()
          inputRef.current?.select()
        }
      }),
      []
    )

    return (
      <div className="wf-world-map-filters">
        <div className="wf-world-map-filters__search">
          <SearchInput
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onClear={() => setQuery('')}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchPlaceholder')}
          />
          {hasQuery ? (
            <section
              className="pane-region wf-world-map-filters__results"
              aria-label={t('searchResults')}
            >
              {results.length === 0 ? (
                <p className="rp-list-empty">{t('searchEmpty')}</p>
              ) : (
                <ul className="wf-world-map-filters__result-list">
                  {results.map((node) => (
                    <li key={node.id}>
                      <button
                        type="button"
                        className="ep-search-row wf-world-map-filters__result"
                        onClick={() => onLocateNode(node.id)}
                      >
                        <span
                          className={`chip-pill ${entityChipClass(node.type, node.presetKey)} wf-world-map-filters__result-type`}
                        >
                          {t(WORLD_MAP_TYPE_LABEL_KEYS[node.type])}
                        </span>
                        <span className="wf-world-map-filters__result-main">
                          <span className="wf-world-map-filters__result-name">
                            {node.name.trim() === '' ? t('unnamed') : node.name}
                          </span>
                          {node.subType.trim() === '' ? null : (
                            <span className="wf-world-map-filters__result-sub">{node.subType}</span>
                          )}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}
        </div>

        <section className="pane-region wf-world-map-filters__card" aria-label={t('filterTitle')}>
          <h3 className="wf-detail-section__title">{t('filterTitle')}</h3>

          <div className="wf-world-map-filters__group">
            <h4 className="wf-detail-section__title wf-world-map-filters__subtitle">
              {t('filterTypes')}
            </h4>
            {WORLD_GRAPH_ENTITY_TYPE_ORDER.map((type) => (
              <div className="wf-world-map-filters__row" key={type}>
                <Checkbox
                  checked={filters.types[type]}
                  onChange={(event) => onTypeChange(type, event.target.checked)}
                  label={
                    <span className="wf-world-map-filters__row-label">
                      <span className="wf-world-map-filters__row-text">
                        {t(WORLD_MAP_TYPE_LABEL_KEYS[type])}
                      </span>
                      <span className="wf-world-map-filters__count">{countsByType[type]}</span>
                    </span>
                  }
                />
              </div>
            ))}
          </div>

          <div className="wf-world-map-filters__group">
            <h4 className="wf-detail-section__title wf-world-map-filters__subtitle">
              {t('filterGroups')}
            </h4>
            {WORLD_GRAPH_GROUP_ORDER.map((group) => (
              <div className="wf-world-map-filters__row" key={group}>
                <Checkbox
                  checked={filters.groups[group]}
                  onChange={(event) => onGroupChange(group, event.target.checked)}
                  label={
                    <span className="wf-world-map-filters__row-label">
                      <span className="wf-world-map-filters__row-text">
                        {t(WORLD_MAP_GROUP_LABEL_KEYS[group])}
                      </span>
                      <span className="wf-world-map-filters__count">{countsByGroup[group]}</span>
                    </span>
                  }
                />
              </div>
            ))}
          </div>

          <div className="wf-world-map-filters__row wf-world-map-filters__switch">
            <Switch
              checked={filters.showUnlinked}
              onChange={(event) => onShowUnlinkedChange(event.target.checked)}
              label={filters.showUnlinked ? t('showUnlinked') : t('showLinkedOnly')}
            />
          </div>
        </section>

        <section className="pane-region wf-world-map-filters__card" aria-label={t('legendTitle')}>
          <h3 className="wf-detail-section__title">{t('legendTitle')}</h3>
          <h4 className="wf-detail-section__title wf-world-map-filters__subtitle">
            {t('legendEdges')}
          </h4>
          <ul className="wf-world-map-filters__legend">
            {EDGE_LEGEND.map((sample) => (
              <li className="wf-world-map-filters__legend-row" key={sample.key}>
                <EdgeSample dash={sample.dash} arrow={sample.arrow} width={sample.width} />
                <span className="wf-world-map-filters__legend-label">{t(sample.label)}</span>
              </li>
            ))}
          </ul>
          <p className="wf-world-map-filters__legend-note">{t('legendSiblingHint')}</p>

          <h4 className="wf-detail-section__title wf-world-map-filters__subtitle">
            {t('legendTypes')}
          </h4>
          <div className="wf-world-map-filters__legend-types">
            {WORLD_GRAPH_ENTITY_TYPE_ORDER.map((type) => (
              <span
                className={`chip-pill chip-m-${type} wf-world-map-filters__type-chip`}
                key={type}
              >
                {t(WORLD_MAP_TYPE_LABEL_KEYS[type])}
              </span>
            ))}
          </div>
        </section>
      </div>
    )
  }
)

WorldMapFilters.displayName = 'WorldMapFilters'

export default WorldMapFilters
