import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Check, Trash2, type LucideIcon } from 'lucide-react'
import { useT } from '../lib/useT'

// Behaviour based on Sona UI's "Hold To Delete": https://21st.dev/@sona-ui/components/sona-hold-to-delete-button
const HOLD_MS = 2000
const DONE_MS = 1200

type Phase = 'idle' | 'holding' | 'working' | 'done'

interface HoldButtonProps {
  /** What happens when the hold completes. Returning false means it failed. */
  onConfirm: () => Promise<boolean | void> | boolean | void
  label?: string
  /** Full description for screen readers and the tooltip, such as "Eliminar: Sodium". */
  description?: string
  icon?: LucideIcon
  tone?: 'danger' | 'accent'
  /** `icon` starts as a round icon button and opens when it is pointed at or focused. */
  size?: 'md' | 'icon'
  disabled?: boolean
}

const animationsOn = () =>
  document.documentElement.dataset.animations !== 'off' &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function HoldButton({ onConfirm, label, description, icon: Icon = Trash2, tone = 'danger', size = 'md', disabled }: HoldButtonProps) {
  const t = useT()
  const button = useRef<HTMLButtonElement>(null)
  const fill = useRef<HTMLSpanElement>(null)
  const filling = useRef<Animation | null>(null)
  const alive = useRef(true)
  const [phase, setPhase] = useState<Phase>('idle')

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false; filling.current?.cancel() }
  }, [])

  useEffect(() => {
    if (phase !== 'done') return
    const timer = window.setTimeout(() => setPhase('idle'), DONE_MS)
    return () => window.clearTimeout(timer)
  }, [phase])

  const finish = async () => {
    setPhase('working')
    let ok = false
    try {
      ok = (await onConfirm()) !== false
    } catch { /* The caller reports its own errors. */ }
    if (!alive.current) return
    filling.current?.cancel()
    filling.current = null
    setPhase(ok ? 'done' : 'idle')
  }

  const start = () => {
    if (disabled || phase !== 'idle' || !fill.current) return
    setPhase('holding')
    const animation = fill.current.animate(
      { clipPath: ['inset(0 100% 0 0)', 'inset(0 0% 0 0)'] },
      { duration: HOLD_MS, easing: 'linear', fill: 'forwards' }
    )
    filling.current = animation
    animation.onfinish = () => { void finish() }
  }

  /** Released too early: the fill runs back and the button shakes more the closer it was. */
  const release = () => {
    const animation = filling.current
    if (phase !== 'holding' || !animation) return
    const held = Number(animation.currentTime ?? 0) / HOLD_MS
    filling.current = null
    animation.onfinish = null
    animation.cancel()
    setPhase('idle')
    fill.current?.animate(
      { clipPath: [`inset(0 ${100 - held * 100}% 0 0)`, 'inset(0 100% 0 0)'] },
      { duration: animationsOn() ? 300 : 0, easing: 'cubic-bezier(.23, 1, .32, 1)' }
    )
    if (held < 0.15 || !animationsOn()) return
    const far = held >= 0.5
    button.current?.animate(
      { translate: far ? ['0', '-7px', '6px', '-4px', '2px', '0'] : ['0', '-3px', '3px', '-2px', '0'] },
      { duration: far ? 380 : 240, easing: 'ease-out' }
    )
  }

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    start()
  }
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (phase !== 'holding') return
    const box = event.currentTarget.getBoundingClientRect()
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) release()
  }
  const isPressKey = (event: KeyboardEvent) => event.key === ' ' || event.key === 'Enter'

  const idleLabel = label ?? t('common.holdToDelete')
  const doneLabel = tone === 'danger' ? t('common.deleted') : t('common.done')
  const words = (
    <span className="hold-words">
      <span data-on={phase === 'idle' || undefined}>{idleLabel}</span>
      <span data-on={phase === 'holding' || phase === 'working' || undefined}>{t('common.keepHolding')}</span>
      <span data-on={phase === 'done' || undefined}>{doneLabel}</span>
    </span>
  )
  const face = (
    <>
      <span className="hold-icon">
        {phase === 'working' ? <span className="spinner sm" /> : phase === 'done' ? <Check size={17} /> : <Icon size={17} />}
      </span>
      {words}
    </>
  )

  const control = (
    <button
      ref={button}
      type="button"
      className={`hold-button hold-${size} hold-${tone}`}
      data-phase={phase}
      disabled={disabled}
      aria-label={description ? `${description}. ${t('common.holdHint')}` : `${idleLabel}. ${t('common.holdHint')}`}
      title={description}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onBlur={release}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (!isPressKey(event)) return
        event.preventDefault()
        if (!event.repeat) start()
      }}
      onKeyUp={(event) => {
        if (!isPressKey(event)) return
        event.preventDefault()
        release()
      }}
    >
      <span className="hold-face">{face}</span>
      <span ref={fill} className="hold-face hold-fill" aria-hidden="true">{face}</span>
      <span className="sr-only" aria-live="polite">{phase === 'holding' ? t('common.keepHolding') : phase === 'done' ? doneLabel : ''}</span>
    </button>
  )

  // The slot keeps its width, so opening the round version never moves its neighbours.
  return size === 'icon' ? <span className="hold-slot">{control}</span> : control
}
