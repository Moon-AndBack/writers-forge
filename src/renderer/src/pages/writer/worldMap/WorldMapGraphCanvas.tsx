import { forwardRef, useMemo } from 'react'
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { CanvasGraph } from '../../../components/graph-canvas'
import type { CanvasGraphHandle } from '../../../components/graph-canvas'
import type { WorldGraph } from './worldGraph'
import { WORLD_MAP_GROUP_LABEL_KEYS, WORLD_MAP_TYPE_LABEL_KEYS } from './worldMapLabels'
import { buildWorldMapCanvasModel } from './worldMapCanvas'
import { useRelationLabels } from '../dossier/useRelationLabels'

/** 画布命令式接口：搜索 / 详情对端定位调用 `centerOnNode`。 */
export type WorldMapGraphCanvasHandle = CanvasGraphHandle

export interface WorldMapGraphCanvasProps {
  graph: WorldGraph
  /** 当前书籍 id；仅用于本次会话的拖拽位置缓存 key。 */
  bookId: string
  selectedId: number | null
  /** 可见节点类型（左栏筛选）。 */
  visibleTypes: ReadonlySet<string>
  /** 可见关系组（左栏筛选）。 */
  visibleGroups: ReadonlySet<string>
  /** 隐藏没有任何可见边的节点（左栏「仅显示已连线」）。 */
  hideUnlinked: boolean
  /** 受控折叠集合；世界观 / 势力有后代时可折叠。 */
  collapsedIds: ReadonlySet<number>
  onSelectNode: (id: number) => void
  onToggleCollapse: (id: number) => void
}

/**
 * 全书关系大图画布：业务模型经 `worldMapCanvas` 适配后交给共享 `CanvasGraph`
 * 力导向引擎。节点形状 / 类型色、四组边样式、筛选 / 折叠 / 相机 / 主题全部由
 * 引擎承担；未连线节点由引擎收入底部托盘并按类型分组；本组件只负责把
 * `worldMap` 与 `dossier` 的文案注入模型。
 *
 * 旧 DOM 节点卡、SVG 边、簇背景与本地拖拽覆盖已从本视图移除（文件暂留待清理）。
 * `ref` 直接透传 `CanvasGraphHandle`，页面搜索定位仍调用 `centerOnNode(id)`。
 */
const WorldMapGraphCanvas = forwardRef<CanvasGraphHandle, WorldMapGraphCanvasProps>(
  function WorldMapGraphCanvas(
    {
      graph,
      bookId,
      selectedId,
      visibleTypes,
      visibleGroups,
      hideUnlinked,
      collapsedIds,
      onSelectNode,
      onToggleCollapse
    },
    ref
  ): ReactElement {
    const { t } = useTranslation('worldMap')
    const { typeName, kinEdgeLabel } = useRelationLabels()

    /**
     * 模型按图数据 + 当前语言重建；`useRelationLabels` 每次渲染返回新函数，
     * 所以这里不追求跨选中 / 筛选复用模型对象，可见集与模拟布局签名仍由引擎
     * 按内容判重，不会因引用变化打散布局。
     */
    const model = useMemo(
      () =>
        buildWorldMapCanvasModel(graph, {
          typeLabel: (type) => t(WORLD_MAP_TYPE_LABEL_KEYS[type]),
          groupLabel: (group) => t(WORLD_MAP_GROUP_LABEL_KEYS[group]),
          relationLabel: (edge, from, to) => {
            const kinLabel = kinEdgeLabel(
              edge.code,
              { gender: from.gender, characterBirths: from.births },
              { gender: to.gender, characterBirths: to.births }
            )
            return kinLabel !== '' ? kinLabel : typeName(edge.code)
          },
          edgeSuperior: t('edgeSuperior'),
          edgeSubordinate: t('edgeSubordinate'),
          edgePeer: t('edgePeer'),
          edgeBelonging: t('edgeBelonging'),
          edgeOther: t('edgeOther'),
          unnamed: t('unnamed')
        }),
      [graph, kinEdgeLabel, t, typeName]
    )

    return (
      <CanvasGraph
        ref={ref}
        model={model}
        selectedId={selectedId}
        collapsedIds={collapsedIds}
        visibleTypes={visibleTypes}
        visibleGroups={visibleGroups}
        hideUnlinked={hideUnlinked}
        unlinkedTitle={t('unlinkedTitle')}
        groupUnlinkedByType
        onSelectNode={onSelectNode}
        onToggleCollapse={onToggleCollapse}
        ariaLabel={t('canvasLabel')}
        className="wf-world-map-graph"
        positionCacheKey={`world:${bookId}`}
      />
    )
  }
)

WorldMapGraphCanvas.displayName = 'WorldMapGraphCanvas'

export default WorldMapGraphCanvas
