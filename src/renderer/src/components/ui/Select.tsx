import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { cn } from '@renderer/lib/cn'
import { useAnchoredPanel, type AnchoredPanelPosition } from './useAnchoredPanel'
import '../../styles/components/form.css'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

export interface SelectProps {
  /** 当前值（受控） */
  value?: string
  /** 选中回调，回传选项 value */
  onChange?: (value: string) => void
  options: SelectOption[]
  placeholder?: string
  disabled?: boolean
  /** 控件尺寸，默认 md */
  size?: 'sm' | 'md' | 'lg'
  /** 错误态：写入 aria-invalid 并附加 is-invalid */
  invalid?: boolean
  /** 触发按钮 id（同时用于派生 listbox / option 的 id） */
  id?: string
  /** 原生表单字段名；提供时渲染同名隐藏 input 以便表单提交 */
  name?: string
  /** 无可见标签时提供给无障碍 */
  ariaLabel?: string
  /** 说明文案 id（写入触发按钮的 aria-describedby，供设置行关联行说明） */
  ariaDescribedBy?: string
  /** 面板为空时的提示文案 */
  emptyText?: string
  className?: string
}

function sizeModifier(size: SelectProps['size']): string {
  return size && size !== 'md' ? `wf-select--${size}` : ''
}

export function Select({
  value,
  onChange,
  options,
  placeholder,
  disabled = false,
  size,
  invalid = false,
  id,
  name,
  ariaLabel,
  ariaDescribedBy,
  emptyText,
  className
}: SelectProps) {
  const { t } = useTranslation('common')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  // 面板已 portal 到 body 并改 position:fixed，坐标为视口坐标系（null 表示尚未测量）
  const [pos, setPos] = useState<AnchoredPanelPosition | null>(null)

  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const optionRefs = useRef<Array<HTMLDivElement | null>>([])

  const generatedId = useId()
  const triggerId = id ?? generatedId
  const listboxId = `${triggerId}-listbox`

  const selectedIndex = useMemo(
    () => options.findIndex((option) => option.value === value),
    [options, value]
  )
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined

  const firstEnabledIndex = useCallback(
    () => options.findIndex((option) => !option.disabled),
    [options]
  )

  const closePanel = useCallback(() => {
    setOpen(false)
    setActiveIndex(-1)
    setPos(null)
  }, [])

  const openPanel = useCallback(() => {
    if (disabled) return
    setOpen(true)
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : firstEnabledIndex())
  }, [disabled, selectedIndex, firstEnabledIndex])

  const moveActive = useCallback(
    (direction: 1 | -1) => {
      setActiveIndex((current) => {
        const count = options.length
        if (count === 0) return -1
        let next = current
        for (let step = 0; step < count; step += 1) {
          next = (next + direction + count) % count
          if (!options[next].disabled) return next
        }
        return current
      })
    },
    [options]
  )

  const commit = useCallback(
    (index: number) => {
      const option = options[index]
      if (!option || option.disabled) return
      onChange?.(option.value)
      closePanel()
    },
    [options, onChange, closePanel]
  )

  useAnchoredPanel({ open, rootRef, panelRef, onDismiss: closePanel, setPos })

  // 键盘高亮项滚动进可视区
  useEffect(() => {
    if (!open || activeIndex < 0) return
    optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' })
  }, [open, activeIndex])

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault()
        if (open) {
          moveActive(event.key === 'ArrowDown' ? 1 : -1)
        } else {
          openPanel()
        }
        break
      case 'Home':
        if (open) {
          event.preventDefault()
          setActiveIndex(firstEnabledIndex())
        }
        break
      case 'End':
        if (open) {
          event.preventDefault()
          setActiveIndex(options.length - 1)
        }
        break
      case 'Enter':
      case ' ':
        event.preventDefault()
        if (open) {
          commit(activeIndex)
        } else {
          openPanel()
        }
        break
      case 'Escape':
        if (open) {
          event.preventDefault()
          closePanel()
        }
        break
      case 'Tab':
        if (open) closePanel()
        break
      default:
        break
    }
  }

  return (
    <div
      ref={rootRef}
      className={cn(
        'wf-select',
        sizeModifier(size),
        open && 'is-open',
        disabled && 'is-disabled',
        className
      )}
    >
      <button
        type="button"
        id={triggerId}
        className="wf-select__trigger"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={
          open && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
        }
        aria-invalid={invalid ? true : undefined}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        onClick={() => (open ? closePanel() : openPanel())}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className={cn('wf-select__value', !selected && 'is-placeholder')}>
          {selected ? selected.label : (placeholder ?? t('selectPlaceholder'))}
        </span>
        <span className="wf-select__caret" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>

      {name ? <input type="hidden" name={name} value={value ?? ''} /> : null}

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={panelRef}
              className="wf-select__panel"
              role="listbox"
              id={listboxId}
              aria-label={ariaLabel}
              style={{
                left: `${pos?.left ?? 0}px`,
                top: `${pos?.top ?? 0}px`,
                width: pos ? `${pos.width}px` : undefined,
                visibility: pos ? 'visible' : 'hidden'
              }}
            >
              {options.length === 0 ? (
                <div className="wf-select__empty">{emptyText ?? t('noOptions')}</div>
              ) : (
                options.map((option, index) => {
                  const isSelected = option.value === value
                  return (
                    <div
                      key={option.value}
                      id={`${listboxId}-opt-${index}`}
                      ref={(element) => {
                        optionRefs.current[index] = element
                      }}
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={option.disabled || undefined}
                      className={cn(
                        'wf-select__option',
                        isSelected && 'is-selected',
                        index === activeIndex && 'is-active',
                        option.disabled && 'is-disabled'
                      )}
                      onMouseEnter={() => {
                        if (!option.disabled) setActiveIndex(index)
                      }}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => commit(index)}
                    >
                      <span className="wf-select__option-label">{option.label}</span>
                    </div>
                  )
                })
              )}
            </div>,
            document.body
          )
        : null}
    </div>
  )
}

Select.displayName = 'Select'
