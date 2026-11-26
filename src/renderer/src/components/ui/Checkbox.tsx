import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import type { InputHTMLAttributes, ReactNode } from 'react'
import { cn } from '@renderer/lib/cn'
import '../../styles/components/form.css'

export interface CheckboxProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'size'
> {
  /** 标签文本；省略时仅渲染勾选框（需调用方提供 aria-label）。 */
  label?: ReactNode
  /** 尺寸，默认 md。 */
  size?: 'sm' | 'md' | 'lg'
  /** 半选态（全选控件用）。 */
  indeterminate?: boolean
}

function sizeModifier(size: CheckboxProps['size']): string {
  return size && size !== 'md' ? `wf-checkbox--${size}` : ''
}

/**
 * 共享复选框：原生 `input` + `wf-checkbox` 令牌样式（与既有表单控件同源）。
 *
 * 支持 `indeterminate`（原生属性不能作为 JSX attr 传入，挂载 / 变化时写 DOM），
 * 半选时显示短横线。禁止页面内复制平行勾选实现（AGENTS §9）。
 */
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, size, indeterminate = false, className, disabled, checked, ...rest },
  ref
) {
  const innerRef = useRef<HTMLInputElement>(null)
  useImperativeHandle(ref, () => innerRef.current as HTMLInputElement, [])

  useEffect(() => {
    if (innerRef.current !== null) innerRef.current.indeterminate = indeterminate
  }, [indeterminate])

  return (
    <label className={cn('wf-checkbox', sizeModifier(size), disabled && 'is-disabled', className)}>
      <input
        {...rest}
        ref={innerRef}
        type="checkbox"
        className="wf-checkbox__input"
        disabled={disabled}
        checked={checked}
      />
      <span className="wf-checkbox__box" aria-hidden="true">
        {indeterminate ? (
          <span className="wf-checkbox__dash" />
        ) : (
          <svg className="wf-checkbox__tick" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="M3 8.5l3.2 3.2L13 4.8"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </span>
      {label === undefined || label === null ? null : (
        <span className="wf-checkbox__label">{label}</span>
      )}
    </label>
  )
})

Checkbox.displayName = 'Checkbox'

export default Checkbox
