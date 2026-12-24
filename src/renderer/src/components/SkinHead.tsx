import { useEffect, useRef, useState } from 'react'
import { Avatar } from './Avatar'

interface SkinHeadProps {
  src: string | null
  name: string
  size: number
  alt?: string
}

function paintHead(canvas: HTMLCanvasElement, base: HTMLImageElement, size: number): boolean {
  const context = canvas.getContext('2d')
  if (!context) return false
  context.imageSmoothingEnabled = false
  context.clearRect(0, 0, size, size)
  context.drawImage(base, 8, 8, 8, 8, 0, 0, size, size)
  if (base.naturalHeight >= 64) {
    context.drawImage(base, 40, 8, 8, 8, 0, 0, size, size)
  }
  return true
}

/** Renders the front face of a 64x64 skin, including its hat layer. */
export function SkinHead({ src, name, size, alt }: SkinHeadProps) {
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
      if (base.naturalWidth < 64 || base.naturalHeight < 32) {
        setState('error')
        return
      }
      if (paintHead(canvas, base, size)) setState('ready')
      else setState('error')
    }
    base.onerror = () => {
      if (!cancelled) setState('error')
    }
    base.src = src
    return () => {
      cancelled = true
    }
  }, [src, size])

  return (
    <div className="skin-head-stack">
      <canvas
        ref={canvasRef}
        className="skin-head"
        width={size}
        height={size}
        style={{ width: size, height: size, opacity: state === 'ready' ? 1 : 0 }}
        role={alt ? 'img' : undefined}
        aria-label={alt}
        aria-hidden={alt ? undefined : true}
      />
      {state === 'error' ? (
        <Avatar name={name} size={size} className="skin-head skin-head-avatar" />
      ) : null}
    </div>
  )
}
