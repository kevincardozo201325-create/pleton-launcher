import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react'
import { useApp } from '../store/app'
import { useT } from '../lib/useT'
import {
  MASCOT_RESET_EVENT,
  MASCOT_STORAGE_KEY,
  defaultSpot,
  mascotMood,
  parseSpots,
  pixelsToSpot,
  spotToPixels,
  type MascotMood,
  type MascotSpot
} from '../lib/mascot'
import '../styles/mascot.css'

const BODY = 'M7 44C7 30 15 21 27 19C38 17 43 5 58 5C51 9.5 50 15 53.5 22C56.5 28 57 35 57 44c0 10-8 13-25 13S7 54 7 44z'
const SMILE = 'M26 43h13c0 4.5-2.7 7-6.5 7S26 47.5 26 43z'

const eyes = (rx = 4, ry = 6.5, y = 34, left = 22, right = 43): ReactNode =>
  [left, right].map((x) => (
    <g key={x}>
      <ellipse className="mascot-ink" cx={x} cy={y} rx={rx} ry={ry} />
      <circle className="mascot-glint" cx={x + 1.2} cy={y - 2.8} r={1.4} />
    </g>
  ))
const line = (d: string, width = 3): ReactNode => <path className="mascot-line" strokeWidth={width} d={d} />
const ink = (d: string): ReactNode => <path className="mascot-ink" d={d} />
const heart = (x: number): string =>
  `M${x} 40c-9-5.5-6-13-2.5-12 1.5.3 2.5 1.5 2.5 2.5 0-1 1-2.2 2.5-2.5 3.5-1 6.5 6.5-2.5 12z`

function face(mood: MascotMood): ReactNode {
  switch (mood) {
    case 'ready': return <>{eyes(4, 6.5, 34, 22, 22)}{line('M39 36q4-5 8 0', 3.2)}{ink(SMILE)}</>
    case 'downloading': return <>{line('M17 36h9M39 36h9')}{line('M29 45h6', 2.5)}</>
    case 'success': return <>{line('M17 37q4-6 8 0M39 37q4-6 8 0')}{ink('M25 43h15c0 5-3.2 8-7.5 8S25 48 25 43z')}</>
    case 'error': return <>{eyes(4.2, 6.6, 35)}{line('M27 47q2.5-3 5 0t5 0', 2.2)}</>
    case 'empty': return <>{eyes(3.6, 5.5, 37, 18, 37)}{line('M24 48h6', 2.5)}</>
    case 'surprised': return <>{eyes(4.6, 7.2, 33)}<ellipse className="mascot-ink" cx={32.5} cy={47} rx={3.2} ry={4.2} /></>
    case 'sleep': return <>{line('M17 36q4 4 8 0M39 36q4 4 8 0')}<ellipse className="mascot-ink" cx={32.5} cy={46} rx={2} ry={2.2} /></>
    case 'sad': return <>{eyes(3.6, 5, 37)}{line('M17 29l8-3M48 29l-8-3', 2.5)}{line('M27.5 48q5-5 10 0', 2.6)}</>
    case 'laugh': return <>{line('M18 31l7 4-7 4M47 31l-7 4 7 4')}{ink('M23 43h19c0 6-4 10-9.5 10S23 49 23 43z')}</>
    case 'thanks': return <>{ink(heart(22))}{ink(heart(43))}{ink(SMILE)}</>
    case 'focused': return (
      <>
        {[22, 43].map((x) => <ellipse key={x} className="mascot-ink" cx={x} cy={36} rx={4} ry={4.8} />)}
        {line('M17 27l9 3M48 27l-9 3', 2.8)}{line('M28 46h9', 2.6)}
      </>
    )
    default: return <>{eyes()}{ink(SMILE)}</>
  }
}

function MascotArt({ mood }: { mood: MascotMood }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <g className="mascot-body">
        {mood === 'playing' ? <path className="mascot-prop-line" strokeWidth={3} d="M9 34C6 2 58 2 55 34" /> : null}
        <g transform="rotate(-4 32 57)">
          <path className="mascot-skin" d={BODY} />
          {face(mood)}
        </g>
        {mood === 'playing' ? (
          <g className="mascot-prop">
            <rect x={3} y={28} width={9} height={14} rx={4.5} />
            <rect x={52} y={26} width={9} height={14} rx={4.5} />
          </g>
        ) : null}
        {mood === 'downloading' ? (
          <g className="mascot-prop">
            <circle cx={7} cy={16} r={2.2} />
            <circle cx={13} cy={11.5} r={2.8} />
            <circle cx={20.5} cy={8} r={3.4} />
          </g>
        ) : null}
        {mood === 'sleep' ? <path className="mascot-prop-line" strokeWidth={2.6} d="M5 16h6l-6 7h6M14 6h8l-8 9h8" /> : null}
        {mood === 'error' ? <path className="mascot-drop" d="M60 16c2 4 3.5 6 3.5 8a3.5 3.5 0 0 1-7 0c0-2 1.5-4 3.5-8z" /> : null}
      </g>
    </svg>
  )
}

function readSpots(): Record<string, MascotSpot> {
  try {
    return parseSpots(localStorage.getItem(MASCOT_STORAGE_KEY))
  } catch {
    return {}
  }
}

/** Optional draggable mascot. Each screen remembers where the player left it. */
export function Mascot() {
  const t = useT()
  const screen = useApp((state) => state.route.page)
  const downloads = useApp((state) => state.downloads)
  const toasts = useApp((state) => state.toasts)
  const gameRunning = useApp((state) => state.game.running)
  const updateState = useApp((state) => state.updateStatus?.state)
  const modalType = useApp((state) => state.modal?.type)

  const [spots, setSpots] = useState(readSpots)
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight })
  const [online, setOnline] = useState(navigator.onLine)
  const [flash, setFlash] = useState<MascotMood | null>(null)
  const [drag, setDrag] = useState<{ left: number; top: number } | null>(null)
  const grab = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null)
  const flashTimer = useRef<number | undefined>(undefined)
  const skipClick = useRef(false)

  const react = (mood: MascotMood, ms: number): void => {
    window.clearTimeout(flashTimer.current)
    setFlash(mood)
    flashTimer.current = window.setTimeout(() => setFlash(null), ms)
  }
  useEffect(() => () => window.clearTimeout(flashTimer.current), [])

  useEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight })
    const onNetwork = () => setOnline(navigator.onLine)
    const onReset = () => setSpots({})
    window.addEventListener('resize', onResize)
    window.addEventListener('online', onNetwork)
    window.addEventListener('offline', onNetwork)
    window.addEventListener(MASCOT_RESET_EVENT, onReset)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('online', onNetwork)
      window.removeEventListener('offline', onNetwork)
      window.removeEventListener(MASCOT_RESET_EVENT, onReset)
    }
  }, [])

  // React only to changes, never to what was already there when it appeared.
  const previousStatus = useRef(new Map(downloads.map((item) => [item.id, item.status])))
  useEffect(() => {
    for (const item of downloads) {
      const before = previousStatus.current.get(item.id)
      if (before && before !== item.status) {
        if (item.status === 'failed') react('error', 4000)
        else if (item.status === 'completed') react('success', 3000)
      }
    }
    previousStatus.current = new Map(downloads.map((item) => [item.id, item.status]))
  }, [downloads])

  const seenToasts = useRef(new Set(toasts.map((toast) => toast.id)))
  useEffect(() => {
    if (toasts.some((toast) => toast.kind === 'error' && !seenToasts.current.has(toast.id))) react('error', 4000)
    seenToasts.current = new Set(toasts.map((toast) => toast.id))
  }, [toasts])

  // The support modal covers the mascot, so it says thanks once the modal closes.
  const previousModal = useRef(modalType)
  useEffect(() => {
    if (previousModal.current === 'support' && modalType !== 'support') react('thanks', 3000)
    previousModal.current = modalType
  }, [modalType])

  const spot = spots[screen] ?? defaultSpot(screen)
  let position = drag ?? spotToPixels(spot, viewport.width, viewport.height)
  // Until it is moved, stay above the game dock.
  if (!drag && !spots[screen] && gameRunning && spot.y > 0.8) position = { ...position, top: position.top - 84 }

  const save = (left: number, top: number): void => {
    const next = { ...spots, [screen]: pixelsToSpot(left, top, viewport.width, viewport.height) }
    setSpots(next)
    try {
      localStorage.setItem(MASCOT_STORAGE_KEY, JSON.stringify(next))
    } catch {
      /* without storage it just returns to its default spot next time */
    }
  }

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return
    skipClick.current = false
    event.currentTarget.setPointerCapture(event.pointerId)
    grab.current = { x: event.clientX, y: event.clientY, ...position, moved: false }
  }
  const dragTarget = (event: PointerEvent) => {
    const start = grab.current!
    const spotNow = pixelsToSpot(start.left + event.clientX - start.x, start.top + event.clientY - start.y, viewport.width, viewport.height)
    return spotToPixels(spotNow, viewport.width, viewport.height)
  }
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const start = grab.current
    if (!start) return
    if (!start.moved && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 4) return
    start.moved = true
    setDrag(dragTarget(event))
  }
  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const start = grab.current
    if (!start) return
    if (start.moved) {
      const target = dragTarget(event)
      save(target.left, target.top)
      skipClick.current = true
      react('ready', 1400)
    }
    grab.current = null
    setDrag(null)
  }
  const onPointerCancel = () => {
    grab.current = null
    setDrag(null)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.shiftKey ? 64 : 16
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step]
    }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault()
    save(position.left + move[0], position.top + move[1])
  }

  const mood = mascotMood({
    dragging: drag !== null,
    flash,
    gameRunning,
    downloads,
    online,
    updateAvailable: updateState === 'available' || updateState === 'downloaded',
    screen
  })

  return (
    <button
      type="button"
      className={`mascot mascot-${mood}${drag ? ' dragging' : ''}`}
      style={{ left: position.left, top: position.top }}
      aria-label={t('mascot.label')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onKeyDown={onKeyDown}
      onClick={() => {
        if (skipClick.current) skipClick.current = false
        else react('laugh', 1500)
      }}
    >
      <MascotArt mood={mood} />
    </button>
  )
}
