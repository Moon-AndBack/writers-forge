import type { PointerEvent as ReactPointerEvent, ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import GraphNodeCard from '../../../../components/GraphNodeCard'
import type { CharacterGraphLayoutNode } from '../characterGraphLayout'

export interface CharacterGraphNodeProps {
  node: CharacterGraphLayoutNode
  /** 角色子类展示名（核心人物 / 主要人物等）；空串不渲染胶囊。 */
  subtype?: string
  /** 共享 LOD 类：`is-lod-compact` / `is-lod-block`，由画布按缩放挂到卡根。 */
  lodClass?: string
  active: boolean
  dragging: boolean
  onSelect: (id: number) => void
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void
  onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void
  onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void
  onPointerEnter: () => void
  onPointerLeave: () => void
}

/**
 * 人物关系图节点卡：固定 260×96，视觉 / 键盘语义复用共享 `GraphNodeCard`。
 *
 * 卡片根即拖拽把手与点击目标：`data-canvas-no-pan` 阻止画布平移抢事件，
 * `data-canvas-node-id` 供 `useCanvasTransform().fit` 按 DOM 实测位置求包围盒。
 * 4px 阈值下的点击 / 拖动判定在画布层完成；这里只透传指针事件与选择回调。
 * 卡面为标题 + 类别 chip + 别名 + 摘要 + 关系数；低缩放时画布传入共享 LOD 类，
 * 隐藏别名 / 摘要或退化为类型色块。
 */
export default function CharacterGraphNode({
  node,
  subtype = '',
  lodClass = '',
  active,
  dragging,
  onSelect,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onPointerEnter,
  onPointerLeave
}: CharacterGraphNodeProps): ReactElement {
  const { t } = useTranslation('dossier')
  const name = node.name.trim() === '' ? t('unnamed') : node.name

  return (
    <GraphNodeCard
      name={name}
      subtype={subtype}
      aliases={node.aliases}
      summary={node.summary}
      type="chip-m-character"
      count={t('characterGraph.relationCount', { count: node.relationCount })}
      selected={active}
      dragging={dragging}
      onSelect={() => onSelect(node.id)}
      className={['wf-character-graph__node', lodClass].filter(Boolean).join(' ')}
      cardProps={{
        style: {
          left: node.x - node.width / 2,
          top: node.y - node.height / 2
        },
        'data-canvas-no-pan': '',
        'data-canvas-node-id': node.id,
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
