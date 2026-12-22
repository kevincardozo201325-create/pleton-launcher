import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'

export function DialogLayer({ children, className, titleId, active = true, depth = 0, onDismiss }: {
  children: ReactNode
  className: string
  titleId: string
  active?: boolean
  depth?: number
  onDismiss: () => void
}) {
  const dialog = useRef<HTMLDivElement>(null)
  const dismiss = useRef(onDismiss)
  dismiss.current = onDismiss

  useEffect(() => {
    if (!active || !dialog.current) return
    const element = dialog.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusable = () => [...element.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((item) => item.getClientRects().length > 0)
    if (!element.contains(document.activeElement)) (focusable()[0] ?? element).focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        dismiss.current()
      } else if (event.key === 'Tab') {
        const items = focusable()
        if (!items.length) { event.preventDefault(); element.focus(); return }
        const first = items[0]
        const last = items[items.length - 1]
        if (event.shiftKey && (document.activeElement === first || !element.contains(document.activeElement))) {
          event.preventDefault(); last.focus()
        } else if (!event.shiftKey && (document.activeElement === last || !element.contains(document.activeElement))) {
          event.preventDefault(); first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      if (previous?.isConnected) previous.focus()
    }
  }, [active])

  return createPortal(
    <div className="modal-backdrop" data-depth={depth} style={{ zIndex: 100 + depth * 2 }}
      aria-hidden={!active || undefined} inert={!active}
      onMouseDown={(event) => { if (active && event.target === event.currentTarget) onDismiss() }}>
      <div ref={dialog} className={className} role="dialog" aria-modal={active || undefined} aria-labelledby={titleId} tabIndex={-1}>
        {children}
      </div>
    </div>, document.body
  )
}
