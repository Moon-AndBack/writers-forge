import type { PointerEvent as ReactPointerEvent, ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import GraphNodeCard from '../../../components/GraphNodeCard'
import type { WorldGraphLayoutNode } from './worldGraphLayout'
import { WORLD_MAP_TYPE_LABEL_KEYS } from './worldMapLabels'

export interface WorldMapNodeProps {
  node: WorldGraphLayoutNode
  active: boolean
  dragging: boolean
  /** 共享 LOD 状态类（`is-lod-compact` / `is-lod-block`），由画布按缩放传入。 */
  lodClassName: string
  onSelect: (id: number) => void
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void
  onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void
  onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void
  onPointerEnter: () => void
  onPointerLeave: () => void
}

/**
 * 世界观四类图节点卡：固定 260×96，视觉 / 键盘语义复用共享 `GraphNodeCard`。
 *
 * 卡面为标题 + 类别 chip + 别名 + 摘要 + 关系数；类型配色类同时挂在卡片根与类别
 * chip：正常缩放时 chip 显色，缩放到 25% 以下时整卡退化为类型色块（共享 LOD 消费
 * 根上的 `--chip-bg` / `--chip-fg`）；选中卡在色块档保持 compact + 品牌选中底，
 * 避免类型色块盖掉选中信号。`data-canvas-no-pan` 阻止画布平移抢事件；
 * `data-canvas-node-id` 供 fit 实测包围盒。
 * 4px 阈值下的点击 / 拖动判定在画布层完成；这里只透传指针事件与选择回调。
 */
export default function WorldMapNode({
  node,
  active,
  dragging,
  lodClassName,
  onSelect,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onPointerEnter,
  onPointerLeave
}: WorldMapNodeProps): ReactElement {
  const { t } = useTranslation('worldMap')
  const name = node.name.trim() === '' ? t('unnamed') : node.name
  const typeLabel = t(WORLD_MAP_TYPE_LABEL_KEYS[node.type])
  const subtype = node.subType.trim() === '' ? typeLabel : node.subType

  return (
    <GraphNodeCard
      name={name}
      typeLabel={subtype}
      aliases={node.aliases}
      summary={node.summary}
      type={`chip-m-${node.type}`}
      count={t('nodeDegree', { count: node.degree })}
      selected={active}
      dragging={dragging}
      onSelect={() => onSelect(node.id)}
      className={['wf-world-map__node', lodClassName].filter(Boolean).join(' ')}
      cardProps={{
        style: {
          left: node.x - node.width / 2,
          top: node.y - node.height / 2
        },
        'data-canvas-no-pan': '',
        'data-canvas-node-id': node.id,
        'data-node-type': node.type,
        onPointerDown,
        onPointerMove,
        onPointerUp,
        onPointerCancel,
        onPointerEnter,
        onPointerLeave
      }}
    />
  )
}
