import { useEffect, useRef, useState } from 'react'
import { Avatar } from './Avatar'

interface SkinFigureProps {
  src: string | null
  overlaySrc?: string | null
  view?: 'front' | 'back'
  name: string
  size: number
  alt?: string
}

type Face = [sx: number, sy: number, sw: number, sh: number, dx: number, dy: number]

const FRONT_FACES: Face[] = [
  [8, 8, 8, 8, 4, 0],
  [20, 20, 8, 12, 4, 8],
  [44, 20, 4, 12, 0, 8],
  [36, 52, 4, 12, 12, 8],
  [4, 20, 4, 12, 4, 20],
  [20, 52, 4, 12, 8, 20]
]

const FRONT_OVERLAYS: Face[] = [
  [40, 8, 8, 8, 4, 0],
  [20, 36, 8, 12, 4, 8],
  [44, 36, 4, 12, 0, 8],
  [52, 52, 4, 12, 12, 8],
  [4, 36, 4, 12, 4, 20],
  [4, 52, 4, 12, 8, 20]
]

const BACK_FACES: Face[] = [
  [24, 8, 8, 8, 4, 0],
  [32, 20, 8, 12, 4, 8],
  [52, 20, 4, 12, 12, 8],
  [44, 52, 4, 12, 0, 8],
  [12, 20, 4, 12, 8, 20],
  [28, 52, 4, 12, 4, 20]
]

const BACK_OVERLAYS: Face[] = [
  [56, 8, 8, 8, 4, 0],
  [32, 36, 8, 12, 4, 8],
  [52, 36, 4, 12, 12, 8],
  [60, 52, 4, 12, 0, 8],
  [12, 36, 4, 12, 8, 20],
  [12, 52, 4, 12, 4, 20]
]

function paintFigure(
  canvas: HTMLCanvasElement,
  base: HTMLImageElement,
  overlay: HTMLImageElement | null,
  view: 'front' | 'back'
): boolean {
  const context = canvas.getContext('2d')
  if (!context) return false
  context.imageSmoothingEnabled = false
  context.clearRect(0, 0, 16, 32)
  for (const [sx, sy, sw, sh, dx, dy] of view === 'back' ? BACK_FACES : FRONT_FACES) {
    context.drawImage(base, sx, sy, sw, sh, dx, dy, sw, sh)
  }
  if (overlay && overlay.naturalWidth >= 64 && overlay.naturalHeight >= 64) {
    for (const [sx, sy, sw, sh, dx, dy] of view === 'back' ? BACK_OVERLAYS : FRONT_OVERLAYS) {
      context.drawImage(overlay, sx, sy, sw, sh, dx, dy, sw, sh)
    }
  }
  return true
}

/** Flat 2D full-body preview used for body, hand and leg cosmetics. */
export function SkinFigure({
  src,
  overlaySrc = null,
  view = 'front',
  name,
  size,
  alt
}: SkinFigureProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>(src ? 'loading' : 'error')

  useEffect(() => {
    const canvas = canvasRef.current
    if (!src || !canvas) {
      setState('error')
      return
    }
    let cancelled = false
    setState('loading')
    const base = new Image()
    base.onload = () => {
      if (cancelled) return
      if (base.naturalWidth < 64 || base.naturalHeight < 64) {
        setState('error')
        return
      }
      if (!overlaySrc) {
        if (paintFigure(canvas, base, null, view)) setState('ready')
        else setState('error')
        return
      }
      const overlay = new Image()
      overlay.onload = () => {
        if (cancelled) return
        if (paintFigure(canvas, base, overlay, view)) setState('ready')
        else setState('error')
      }
      overlay.onerror = () => {
        if (cancelled) return
        if (paintFigure(canvas, base, null, view)) setState('ready')
        else setState('error')
      }
      overlay.src = overlaySrc
    }
    base.onerror = () => {
      if (!cancelled) setState('error')
    }
    base.src = src
    return () => {
      cancelled = true
    }
  }, [src, overlaySrc, view])

  return (
    <div className="skin-head-stack skin-figure-stack">
      <canvas
        ref={canvasRef}
        className="skin-figure"
        width={16}
        height={32}
        style={{
          width: size / 2,
          height: size,
          opacity: state === 'ready' ? 1 : 0
        }}
        role={alt ? 'img' : undefined}
        aria-label={alt}
        aria-hidden={alt ? undefined : true}
      />
      {state === 'error' ? (
        <Avatar name={name} size={size / 2} className="skin-figure skin-figure-avatar" />
      ) : null}
    </div>
  )
}
