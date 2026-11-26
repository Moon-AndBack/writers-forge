import { useMemo, useRef } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { CanvasGraph } from '../../../../components/graph-canvas'
import type { CanvasGraphHandle } from '../../../../components/graph-canvas'
import { Button } from '../../../../components/ui'
import { EmptyState } from '../../../../components/EmptyState'
import { LoadErrorState } from '../../../../components/LoadErrorState'
import { useModuleLabel } from '../../../../shell/activityBarModules'
import { buildCharacterGraph, CHARACTER_GRAPH_GROUP_ORDER } from '../characterGraph'
import type { DossierBundle } from '../dossierTree'
import { useRelationLabels } from '../useRelationLabels'
import {
  buildCharacterGraphCanvasModel,
  CHARACTER_GRAPH_CANVAS_GROUP_COLOR_VARS
} from './characterGraphCanvas'

export interface CharacterGraphViewProps {
  /** 角色模块装配包；关系图始终使用全量 `rows`，不接标题栏筛选。 */
  bundle: DossierBundle
}

/** 图例关系组短横线的颜色来自适配器的同一份主题令牌。 */
interface GroupSwatchStyle extends CSSProperties {
  '--wf-character-graph-group-color': string
}

/**
 * 角色人物关系图视图：数据 → Canvas 力导向图 / 图例。
 *
 * 全部角色都是 `CanvasGraph` 节点：已连线角色进主图，未连线角色由引擎收入
 * 画布底部「未连线角色」托盘并按类型分组；布局、拖拽、缩放、fit 与选中由共享
 * 引擎负责，视图只把 `bundle.activeId` 受控选中与 `bundle.onSelect` 接回右栏。
 * 三态顺序 loading → error → empty → content；已有数据时读取错误
 * 不替换内容（读取失败只在无数据时占位）。无角色走模块通用空态；有角色但无
 * 关系时仍显示孤立节点，不再单独显示「还没有人物关系」空态。
 */
export default function CharacterGraphView({ bundle }: CharacterGraphViewProps): ReactElement {
  const { t } = useTranslation('dossier')
  const { t: tCommon } = useTranslation('common')
  const moduleLabel = useModuleLabel(bundle.module)
  const graphRef = useRef<CanvasGraphHandle | null>(null)
  const relationLabels = useRelationLabels()

  const graph = useMemo(() => buildCharacterGraph(bundle.rows), [bundle.rows])
  const model = useMemo(
    () =>
      buildCharacterGraphCanvasModel(graph, {
        fallbackName: t('unnamed'),
        characterLabel: t('characterGraph.typeLabel'),
        edgeLabel: (edge, from, to) =>
          relationLabels.kinEdgeLabel(edge.code, from, to) ||
          relationLabels.typeName(edge.code) ||
          t('detail.relation.custom')
      }),
    [graph, relationLabels, t]
  )

  const characterCount = graph.nodes.length + graph.unlinked.length
  const showLoading = bundle.loading && characterCount === 0
  const showError = !showLoading && bundle.loadError && characterCount === 0
  const showEmptyModule = !showLoading && !showError && characterCount === 0

  return (
    <div className="wf-character-graph-view">
      {showLoading || showError || showEmptyModule ? (
        <div className="wf-character-graph-view__stage">
          {showLoading ? (
            <div className="dossier-detail__empty">{tCommon('loading')}</div>
          ) : showError ? (
            <LoadErrorState onRetry={() => void bundle.reload()} />
          ) : (
            <EmptyState
              title={t('emptyTitle', { module: moduleLabel })}
              description={t('emptyDesc')}
            />
          )}
        </div>
      ) : (
        <>
          <CanvasGraph
            ref={graphRef}
            model={model}
            selectedId={bundle.activeId}
            onSelectNode={bundle.onSelect}
            ariaLabel={t('characterGraph.canvasLabel')}
            hideUnlinked={false}
            unlinkedTitle={t('characterGraph.unlinkedTitle')}
            unlinkedHint={t('characterGraph.unlinkedHint')}
            groupUnlinkedByType
            minScale={0.1}
            positionCacheKey={`character:${bundle.bookId}`}
          />

          <section className="wf-character-graph__legend">
            <p className="wf-character-graph__summary">
              {t('characterGraph.counts', {
                characters: characterCount,
                relations: graph.edges.length
              })}
            </p>
            <p className="wf-character-graph__hint">{t('characterGraph.hint')}</p>
            <div className="wf-character-graph__shapes">
              <span className="wf-character-graph__group">
                <span
                  className="wf-character-graph__node-swatch chip-m-character"
                  aria-hidden="true"
                />
                {moduleLabel}
              </span>
              <span className="wf-character-graph__group">
                <span className="wf-character-graph__unlinked-swatch" aria-hidden="true" />
                {t('characterGraph.unlinkedTitle')}
                <span className="wf-character-graph__group-count">{graph.unlinked.length}</span>
              </span>
            </div>
            <div className="wf-character-graph__directions">
              <span className="wf-character-graph__direction">
                <svg
                  className="wf-character-graph__sample"
                  viewBox="0 0 28 8"
                  width="28"
                  height="8"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path d="M1 4 H22" stroke="currentColor" strokeWidth="1.5" fill="none" />
                  <path d="M22 1.5 L27 4 L22 6.5 Z" fill="currentColor" />
                </svg>
                {t('characterGraph.legend.arrow')}
              </span>
              <span className="wf-character-graph__direction">
                <svg
                  className="wf-character-graph__sample"
                  viewBox="0 0 28 8"
                  width="28"
                  height="8"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path d="M1 4 H27" stroke="currentColor" strokeWidth="1.5" fill="none" />
                </svg>
                {t('characterGraph.legend.line')}
              </span>
            </div>
            <div
              className="wf-character-graph__groups"
              role="group"
              aria-label={t('characterGraph.legend.groups')}
            >
              {CHARACTER_GRAPH_GROUP_ORDER.map((group) => {
                const swatchStyle: GroupSwatchStyle = {
                  '--wf-character-graph-group-color': CHARACTER_GRAPH_CANVAS_GROUP_COLOR_VARS[group]
                }
                return (
                  <span key={group} className="wf-character-graph__group">
                    <span
                      className="wf-character-graph__group-swatch"
                      style={swatchStyle}
                      aria-hidden="true"
                    />
                    {t(`characterGraph.group.${group}`)}
                    <span className="wf-character-graph__group-count">
                      {graph.countsByGroup[group]}
                    </span>
                  </span>
                )
              })}
            </div>
            {graph.duplicatePairs > 0 ? (
              <p className="wf-character-graph__warning">
                {t('characterGraph.duplicateWarning', { count: graph.duplicatePairs })}
              </p>
            ) : null}
            <div className="wf-character-graph__legend-actions">
              <Button
                variant="secondary"
                size="sm"
                className="wf-btn--on-soft"
                onClick={() => graphRef.current?.resetLayout()}
              >
                {t('characterGraph.resetLayout')}
              </Button>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
