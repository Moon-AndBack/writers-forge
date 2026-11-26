/**
 * CanvasGraph 缩放控件：复用共享 `CanvasZoomControls`（缩小 / 百分比 / 放大 /
 * 适应画布 / 可选重新布局）与已登记的 24×24 画布浮层按钮，文案由 `graphCanvas`
 * ns 提供。三张业务图都提供重新布局（力导向与分层共用入口）。
 */
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import CanvasZoomControls from '../CanvasZoomControls'

export interface CanvasGraphControlsProps {
  /** 当前缩放百分比（整数）。 */
  percent: number
  onZoomIn: () => void
  onZoomOut: () => void
  onFit: () => void
  /** 可选：丢弃拖拽位移并恢复自动布局（force / layered 通用）。 */
  onResetLayout?: () => void
}

export function CanvasGraphControls({
  percent,
  onZoomIn,
  onZoomOut,
  onFit,
  onResetLayout
}: CanvasGraphControlsProps): ReactElement {
  const { t } = useTranslation('graphCanvas')
  return (
    <CanvasZoomControls
      labels={{
        group: t('controls.group'),
        zoomIn: t('controls.zoomIn'),
        zoomOut: t('controls.zoomOut'),
        fit: t('controls.fit'),
        percent: t('controls.percent', { percent }),
        ...(onResetLayout === undefined ? {} : { reset: t('controls.reset') })
      }}
      onZoomIn={onZoomIn}
      onZoomOut={onZoomOut}
      onFit={onFit}
      onResetLayout={onResetLayout}
    />
  )
}

export default CanvasGraphControls
