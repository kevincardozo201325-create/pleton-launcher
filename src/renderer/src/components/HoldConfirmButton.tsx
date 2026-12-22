import { useEffect, useRef, useState } from 'react'

const HOLD_MS = 2000

export function HoldConfirmButton({ label, hint, busy, danger, onConfirm }: {
  label: string; hint: string; busy: boolean; danger: boolean; onConfirm: () => void
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const confirm = useRef(onConfirm)
  const [holding, setHolding] = useState(false)
  useEffect(() => { confirm.current = onConfirm }, [onConfirm])
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const cancel = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    setHolding(false)
  }
  const start = () => {
    if (busy || timer.current) return
    setHolding(true)
    timer.current = setTimeout(() => {
      timer.current = null
      setHolding(false)
      confirm.current()
    }, HOLD_MS)
  }

  return <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'} hold-confirm ${holding ? 'holding' : ''}`}
    disabled={busy} aria-label={`${label}. ${hint}`} title={hint}
    onPointerDown={(event) => {
      if (event.button === 0) { event.currentTarget.setPointerCapture(event.pointerId); start() }
    }}
    onPointerMove={(event) => {
      if (!timer.current) return
      const rect = event.currentTarget.getBoundingClientRect()
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) cancel()
    }}
    onPointerUp={cancel} onPointerCancel={cancel} onLostPointerCapture={cancel} onBlur={cancel}
    onKeyDown={(event) => {
      if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); if (!event.repeat) start() }
    }}
    onKeyUp={(event) => {
      if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); cancel() }
    }}
    onClick={(event) => event.preventDefault()}>
    <span>{label}</span>{!busy && <small>{hint}</small>}
  </button>
}
