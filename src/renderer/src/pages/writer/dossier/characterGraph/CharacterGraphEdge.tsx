import { useMemo } from 'react'
import type { ReactElement } from 'react'
import type { CharacterGraphEdge as CharacterGraphEdgeModel } from '../characterGraph'
import type { CharacterGraphLayoutNode } from '../characterGraphLayout'
import { useRelationLabels } from '../useRelationLabels'
import { buildCharacterGraphEdgeGeometry } from './characterGraphGeometry'

export interface CharacterGraphEdgeProps {
  edge: CharacterGraphEdgeModel
  from: CharacterGraphLayoutNode
  to: CharacterGraphLayoutNode
  /** 与悬停 / 选中节点相连：高亮并强制显示标签。 */
  focus: boolean
  /** 存在焦点节点但本条不相连：弱化。 */
  dimmed: boolean
  /** 标签是否显示（焦点边缩放 ≥60%；非焦点边缩放 ≥70% 且边数 ≤12）。 */
  showLabel: boolean
}

/**
 * 单条人物关系边：裁切到节点矩形边界的轻微曲线 + 可选箭头 + 类型标签。
 *
 * 有向码（`parent_of` / `mentor_of` / `leader_of` 及其反向码）箭头指向 `to`；
 * 对称码只画线、无箭头。线宽用 `vector-effect: non-scaling-stroke` 保持缩放后清晰，
 * 标签文案取 `useRelationLabels().typeName`（14 码与历史 `belongs_to` 同一入口）。
 */
export default function CharacterGraphEdge({
  edge,
  from,
  to,
  focus,
  dimmed,
  showLabel
}: CharacterGraphEdgeProps): ReactElement {
  const { typeName, kinEdgeLabel } = useRelationLabels()
  const geometry = useMemo(
    () => buildCharacterGraphEdgeGeometry(from, to, edge.symmetric),
    [from, to, edge.symmetric]
  )
  // 亲缘码用双端称谓（「父亲 → 儿子」「哥哥 ↔ 弟弟」），其余码仍显示关系类型名。
  const label = kinEdgeLabel(edge.code, from, to) || typeName(edge.code)
  const classes = [
    'wf-character-graph__edge-group',
    focus ? 'is-focus' : '',
    dimmed ? 'is-dim' : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <g className={classes}>
      <path
        className="wf-character-graph__edge"
        d={geometry.path}
        vectorEffect="non-scaling-stroke"
      />
      {geometry.arrowPath === '' ? null : (
        <path className="wf-character-graph__arrow" d={geometry.arrowPath} />
      )}
      {showLabel && label !== '' ? (
        <text
          className="wf-character-graph__edge-label"
          x={geometry.label.x}
          y={geometry.label.y}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {label}
        </text>
      ) : null}
    </g>
  )
}
