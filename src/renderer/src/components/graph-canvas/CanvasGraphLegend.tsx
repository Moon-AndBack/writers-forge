/**
 * CanvasGraph 基础图例（B1）：节点类型（形状 + 类型色）与关系组（色线）。
 *
 * 定位为画布左上角浮层（`.wf-canvas-graph-legend`），颜色从当前主题与类型 /
 * 组声明的 CSS 颜色解析，不写死色值。业务可在 B2–B4 用 className 覆盖定位或
 * 按需组合；未传 types / groups 时对应分区不渲染。
 */
import type { CSSProperties, ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import type { CanvasGraphGroupDef, CanvasGraphTypeDef } from './canvasGraphModel'
import { CANVAS_GRAPH_DEFAULT_COLOR_VARS, CANVAS_GRAPH_DEFAULT_SHAPES } from './canvasGraphModel'
import { createChipColorResolver, createCssColorResolver, toCssColor } from './canvasGraphTheme'
import { useCanvasGraphTheme } from './useCanvasGraphTheme'
import '../../styles/components/graph-canvas.css'

export interface CanvasGraphLegendProps {
  types?: readonly CanvasGraphTypeDef[]
  groups?: readonly CanvasGraphGroupDef[]
  className?: string
}

interface LegendShapeStyle extends CSSProperties {
  '--graph-legend-color': string
}

export function CanvasGraphLegend({
  types = [],
  groups = [],
  className
}: CanvasGraphLegendProps): ReactElement | null {
  const { t } = useTranslation('graphCanvas')
  const theme = useCanvasGraphTheme()
  const resolve = createCssColorResolver()
  const resolveChip = createChipColorResolver()
  const fallback = toCssColor(theme.colors.brand)

  const resolveTypeColor = (type: CanvasGraphTypeDef): string => {
    if (type.color !== undefined && type.color !== '') return toCssColor(resolve(type.color))
    if (type.colorVar !== undefined && type.colorVar !== '') {
      return toCssColor(resolve(type.colorVar))
    }
    if (type.chipClass !== undefined && type.chipClass !== '') {
      const chipColor = resolveChip(type.chipClass)
      if (chipColor !== null) return toCssColor(chipColor)
    }
    const defaultVar = CANVAS_GRAPH_DEFAULT_COLOR_VARS[type.key]
    return defaultVar === undefined ? fallback : toCssColor(resolve(defaultVar))
  }

  if (types.length === 0 && groups.length === 0) return null

  const classes = ['wf-canvas-graph-legend', className ?? ''].filter(Boolean).join(' ')

  return (
    <div className={classes} role="group" aria-label={t('legend.label')}>
      {types.length > 0 ? (
        <div className="wf-canvas-graph-legend__section">
          <div className="wf-canvas-graph-legend__title">{t('legend.types')}</div>
          <ul className="wf-canvas-graph-legend__list">
            {types.map((type) => {
              const shape = type.shape ?? CANVAS_GRAPH_DEFAULT_SHAPES[type.key] ?? 'roundRect'
              const color = resolveTypeColor(type)
              const style: LegendShapeStyle = { '--graph-legend-color': color }
              return (
                <li key={type.key} className="wf-canvas-graph-legend__item">
                  <span
                    className={`wf-canvas-graph-legend__shape is-${shape}`}
                    style={style}
                    aria-hidden="true"
                  />
                  <span>{type.label ?? type.key}</span>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
      {groups.length > 0 ? (
        <div className="wf-canvas-graph-legend__section">
          <div className="wf-canvas-graph-legend__title">{t('legend.groups')}</div>
          <ul className="wf-canvas-graph-legend__list">
            {groups.map((group) => {
              const color =
                (group.color ?? group.colorVar) !== undefined
                  ? toCssColor(resolve(group.color ?? group.colorVar))
                  : toCssColor(theme.colors.textMute)
              const style: LegendShapeStyle = { '--graph-legend-color': color }
              return (
                <li key={group.key} className="wf-canvas-graph-legend__item">
                  <span className="wf-canvas-graph-legend__line" style={style} aria-hidden="true" />
                  <span>{group.label ?? group.key}</span>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

export default CanvasGraphLegend
