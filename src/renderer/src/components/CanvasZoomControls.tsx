import type { ReactElement } from 'react'

/** 缩放控件文案（由调用方经 i18n 预格式化，组件本身不依赖翻译上下文）。 */
export interface CanvasZoomControlsLabels {
  /** 控件组 aria-label。 */
  group: string
  zoomIn: string
  zoomOut: string
  fit: string
  /** 已格式化的百分比文案（如 `120%`）。 */
  percent: string
  /** 可选：重新布局按钮文案；与 `onResetLayout` 同时提供才显示。 */
  reset?: string
}

export interface CanvasZoomControlsProps {
  labels: CanvasZoomControlsLabels
  onZoomIn: () => void
  onZoomOut: () => void
  onFit: () => void
  /** 可选：分层画布「重新布局」；缺省不渲染按钮。 */
  onResetLayout?: () => void
}

function ZoomOutIcon(): ReactElement {
  return (
    <svg
      viewBox="0 0 24 24"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M5 12h14" />
    </svg>
  )
}

function ZoomInIcon(): ReactElement {
  return (
    <svg
      viewBox="0 0 24 24"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function FitIcon(): ReactElement {
  return (
    <svg
      viewBox="0 0 24 24"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3" />
    </svg>
  )
}

function ResetLayoutIcon(): ReactElement {
  return (
    <svg
      viewBox="0 0 24 24"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 11a8 8 0 1 0-2.34 5.66M20 4v7h-7" />
    </svg>
  )
}

/**
 * 画布右下角缩放控件：缩小 / 百分比 / 放大 / 适应画布；分层画布可附加重新布局。
 *
 * 组织架构图与人物关系图共用；位置与浮层视觉由 `.wf-canvas__zoom*` 提供，
 * 按钮 24×24 为已登记例外（`docs/ui/design-language.md` §9 #21）。
 */
export default function CanvasZoomControls({
  labels,
  onZoomIn,
  onZoomOut,
  onFit,
  onResetLayout
}: CanvasZoomControlsProps): ReactElement {
  return (
    <div className="wf-canvas__zoom" role="group" aria-label={labels.group}>
      <button
        type="button"
        className="wf-canvas__zoom-btn"
        aria-label={labels.zoomOut}
        title={labels.zoomOut}
        onClick={onZoomOut}
      >
        <ZoomOutIcon />
      </button>
      <span className="wf-canvas__zoom-value" aria-live="polite">
        {labels.percent}
      </span>
      <button
        type="button"
        className="wf-canvas__zoom-btn"
        aria-label={labels.zoomIn}
        title={labels.zoomIn}
        onClick={onZoomIn}
      >
        <ZoomInIcon />
      </button>
      <button
        type="button"
        className="wf-canvas__zoom-btn"
        aria-label={labels.fit}
        title={labels.fit}
        onClick={onFit}
      >
        <FitIcon />
      </button>
      {onResetLayout !== undefined && labels.reset !== undefined ? (
        <button
          type="button"
          className="wf-canvas__zoom-btn"
          aria-label={labels.reset}
          title={labels.reset}
          onClick={onResetLayout}
        >
          <ResetLayoutIcon />
        </button>
      ) : null}
    </div>
  )
}
