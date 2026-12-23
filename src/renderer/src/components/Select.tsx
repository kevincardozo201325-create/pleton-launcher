import {
  Children,
  Fragment,
  isValidElement,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode
} from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'

interface SelectOption {
  value: string
  label: string
  disabled: boolean
  group?: string
}

interface SelectProps {
  value?: string | number
  onChange: (value: string) => void
  children?: ReactNode
  className?: string
  id?: string
  disabled?: boolean
  'aria-label'?: string
}

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement(node)) {
    return textOf((node.props as { children?: ReactNode }).children)
  }
  return ''
}

function collectOptions(children: ReactNode, group: string | undefined, out: SelectOption[]): void {
  Children.forEach(children, (child) => {
    if (child === null || child === undefined || typeof child === 'boolean') return
    if (Array.isArray(child)) {
      collectOptions(child, group, out)
      return
    }
    if (!isValidElement(child)) return
    const props = child.props as {
      value?: string | number
      disabled?: boolean
      children?: ReactNode
      label?: string
    }
    if (child.type === 'optgroup') {
      collectOptions(props.children, props.label ?? group, out)
      return
    }
    if (child.type === 'option') {
      out.push({
        value: String(props.value ?? textOf(props.children)),
        label: textOf(props.children),
        disabled: Boolean(props.disabled),
        group
      })
    }
  })
}

/**
 * Dropdown with a themed panel instead of the operating system popup.
 * It reads <option> and <optgroup> children, so it is used like a native <select>.
 */
export function Select({
  value,
  onChange,
  children,
  className,
  id,
  disabled,
  'aria-label': ariaLabel
}: SelectProps) {
  const options = useMemo(() => {
    const list: SelectOption[] = []
    collectOptions(children, undefined, list)
    return list
  }, [children])

  const listboxId = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<{ top: number; left: number; minWidth: number } | null>(null)
  const current = String(value ?? '')
  const selectedIndex = options.findIndex((option) => option.value === current)
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined
  const [activeIndex, setActiveIndex] = useState(selectedIndex)

  const place = () => {
    const trigger = triggerRef.current
    const menu = menuRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const gap = 4
    const menuHeight = menu?.offsetHeight ?? 0
    const menuWidth = menu?.offsetWidth ?? rect.width
    let top = rect.bottom + gap
    if (menuHeight && top + menuHeight > window.innerHeight - 8 && rect.top - gap - menuHeight >= 8) {
      top = rect.top - gap - menuHeight
    }
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8))
    setPosition((previous) =>
      previous && previous.top === top && previous.left === left && previous.minWidth === rect.width
        ? previous
        : { top, left, minWidth: rect.width }
    )
  }

  useLayoutEffect(() => {
    if (!open) return
    place()
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return
      place()
    }
    window.addEventListener('resize', place)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open, options.length])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [open])

  useEffect(() => {
    if (!open || activeIndex < 0) return
    document.getElementById(`${listboxId}-opt-${activeIndex}`)?.scrollIntoView({ block: 'nearest' })
  }, [open, activeIndex, listboxId])

  const show = () => {
    if (disabled) return
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : options.findIndex((option) => !option.disabled))
    setOpen(true)
  }

  const choose = (option: SelectOption) => {
    if (option.disabled) return
    setOpen(false)
    if (option.value !== current) onChange(option.value)
    triggerRef.current?.focus()
  }

  const move = (step: number) => {
    if (!options.length) return
    let index = activeIndex
    for (let tries = 0; tries < options.length; tries++) {
      index = (index + step + options.length) % options.length
      if (!options[index].disabled) {
        setActiveIndex(index)
        return
      }
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        if (!open) show()
        else move(1)
        break
      case 'ArrowUp':
        event.preventDefault()
        if (!open) show()
        else move(-1)
        break
      case 'Home':
        if (!open) break
        event.preventDefault()
        setActiveIndex(options.findIndex((option) => !option.disabled))
        break
      case 'End':
        if (!open) break
        event.preventDefault()
        for (let index = options.length - 1; index >= 0; index--) {
          if (!options[index].disabled) {
            setActiveIndex(index)
            break
          }
        }
        break
      case 'Enter':
      case ' ':
        if (!open) break
        event.preventDefault()
        if (options[activeIndex]) choose(options[activeIndex])
        break
      case 'Escape':
        if (!open) break
        event.preventDefault()
        setOpen(false)
        break
      case 'Tab':
        if (open) setOpen(false)
        break
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        id={id}
        className={`custom-select ${className ?? ''} ${open ? 'open' : ''}`}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        onClick={() => {
          if (open) setOpen(false)
          else show()
        }}
        onKeyDown={onKeyDown}
      >
        <span className="custom-select-label">{selected?.label ?? ''}</span>
        <ChevronDown size={14} className="custom-select-chevron" aria-hidden="true" />
      </button>
      {open && position
        ? createPortal(
            <div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              className="custom-select-menu"
              style={{ top: position.top, left: position.left, minWidth: position.minWidth }}
            >
              {options.map((option, index) => (
                <Fragment key={`${option.value}-${index}`}>
                  {option.group && (index === 0 || options[index - 1].group !== option.group) ? (
                    <div className="custom-select-group">{option.group}</div>
                  ) : null}
                  <button
                    type="button"
                    id={`${listboxId}-opt-${index}`}
                    role="option"
                    aria-selected={index === selectedIndex}
                    disabled={option.disabled}
                    className={`custom-select-option ${index === activeIndex ? 'active' : ''} ${
                      index === selectedIndex ? 'selected' : ''
                    }`}
                    onMouseEnter={() => {
                      if (!option.disabled) setActiveIndex(index)
                    }}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => choose(option)}
                  >
                    <span className="custom-select-option-label">{option.label}</span>
                    {index === selectedIndex ? <Check size={14} aria-hidden="true" /> : null}
                  </button>
                </Fragment>
              ))}
            </div>,
            document.body
          )
        : null}
    </>
  )
}
