/**
 * 伏笔右栏操作按钮子组件：自 `ForeshadowPanel.tsx` 拆出（AGENTS §3）。
 * 保存条左侧「废弃 / 恢复」按钮与埋点块「移除」按钮；禁用态 tooltip 挂外层 span。
 */
import { Button, useTooltip } from '../../../components/ui'

interface AbandonActionProps {
  /** 当前是否已废弃（决定按钮文案：废弃 / 恢复）。 */
  abandoned: boolean
  /** 禁用（已回收 / 请求中）。 */
  disabled: boolean
  busy: boolean
  /** 禁用原因提示（仅禁用时经自绘 tooltip 展示）。 */
  hint: string
  abandonLabel: string
  restoreLabel: string
  onToggle: () => void
}

/**
 * 保存条左侧「废弃 / 恢复」按钮。
 *
 * 禁用态仍要能显示 tooltip：原生 `disabled` 按钮不触发鼠标事件，故把自绘 tooltip
 * 挂在**外层 span**（按钮禁用时鼠标事件落在 span 上），说明「已回收不可废弃」。
 */
export function AbandonAction({
  abandoned,
  disabled,
  busy,
  hint,
  abandonLabel,
  restoreLabel,
  onToggle
}: AbandonActionProps) {
  const { anchorRef, anchorProps, tooltip } = useTooltip<HTMLSpanElement>({
    content: disabled ? hint : '',
    placement: 'top'
  })

  return (
    <>
      {tooltip}
      <span ref={anchorRef} {...anchorProps} className="foreshadow-save-bar__abandon">
        <Button
          variant="secondary"
          className="wf-btn--on-soft"
          disabled={disabled}
          loading={busy}
          onClick={onToggle}
        >
          {abandoned ? restoreLabel : abandonLabel}
        </Button>
      </span>
    </>
  )
}

interface RemoveAnchorActionProps {
  /** 按钮文案（移除）。 */
  label: string
  /** 禁用（已回收：须先移除回收位置）。 */
  disabled: boolean
  /** 禁用原因提示（仅禁用时经自绘 tooltip 展示）。 */
  hint: string
  onClick: () => void
}

/**
 * 埋点块标题行的「移除」按钮。
 *
 * 与 `AbandonAction` 同口径：原生 `disabled` 按钮不触发鼠标事件，故把自绘 tooltip
 * 挂在**外层 span**，说明「已回收的伏笔不可移除埋点」；回收位置块沿用普通按钮。
 */
export function RemoveAnchorAction({ label, disabled, hint, onClick }: RemoveAnchorActionProps) {
  const { anchorRef, anchorProps, tooltip } = useTooltip<HTMLSpanElement>({
    content: disabled ? hint : '',
    placement: 'top'
  })

  return (
    <>
      {tooltip}
      <span ref={anchorRef} {...anchorProps}>
        <Button variant="ghost" size="sm" disabled={disabled} onClick={onClick}>
          {label}
        </Button>
      </span>
    </>
  )
}
