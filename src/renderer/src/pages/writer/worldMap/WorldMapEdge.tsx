import { useMemo } from 'react'
import type { ReactElement } from 'react'
import { buildGraphEdgeGeometry } from '../graphEdgeGeometry'
import { useRelationLabels } from '../dossier/useRelationLabels'
import type { WorldGraphEdge } from './worldGraph'
import type { WorldGraphLayoutNode } from './worldGraphLayout'

export interface WorldMapEdgeProps {
  edge: WorldGraphEdge
  from: WorldGraphLayoutNode
  to: WorldGraphLayoutNode
  /** 与悬停 / 选中节点相连：品牌色高亮并显示标签。 */
  focus: boolean
  /** 存在焦点节点但本条不相连：弱化。 */
  dimmed: boolean
  /** 标签是否显示（仅焦点边）。 */
  showLabel: boolean
}

/**
 * 单条四类图边：裁切到节点矩形边界的轻微曲线 + 可选箭头 + 焦点标签。
 *
 * 曲线 / 标签锚点 / 箭头全部消费 `buildGraphEdgeGeometry` 输出，本组件不拼 `d`
 * （弧线由几何层统一提供，T96 接入后此处自动生效）。
 * 分组样式由 `<g class="is-hierarchy|belonging|character|other">` 交给 CSS：
 * 层级 / 人物实线，归属虚线，其他点线。箭头只由几何层按 `directed` 绘制；
 * 归属边虽保留语义方向，但按图例口径强制无箭头。
 * 焦点边标签优先 `kinEdgeLabel`（人物亲缘码），其余回退关系类型名；未知码不显示。
 */
export default function WorldMapEdge({
  edge,
  from,
  to,
  focus,
  dimmed,
  showLabel
}: WorldMapEdgeProps): ReactElement {
  const { typeName, kinEdgeLabel } = useRelationLabels()
  const undirected = !edge.directed || edge.group === 'belonging'
  const geometry = useMemo(
    () => buildGraphEdgeGeometry(from, to, undirected),
    [from, to, undirected]
  )
  const kinLabel = kinEdgeLabel(
    edge.code,
    { gender: from.gender, characterBirths: from.births },
    { gender: to.gender, characterBirths: to.births }
  )
  const label = kinLabel !== '' ? kinLabel : typeName(edge.code)
  const classes = [
    'wf-world-map__edge-group',
    `is-${edge.group}`,
    focus ? 'is-focus' : '',
    dimmed ? 'is-dim' : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <g className={classes}>
      <path className="wf-world-map__edge" d={geometry.path} vectorEffect="non-scaling-stroke" />
      {geometry.arrowPath === '' ? null : (
        <path className="wf-world-map__arrow" d={geometry.arrowPath} />
      )}
      {showLabel && label !== '' ? (
        <text
          className="wf-world-map__edge-label"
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
