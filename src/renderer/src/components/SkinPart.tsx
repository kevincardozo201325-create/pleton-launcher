import { useEffect, useRef, useState } from 'react'
import type { SkinPartDef } from '../lib/skinParts'

interface SkinPartProps {
  src: string | null
  part: SkinPartDef
}

/** Flat front view of one body part of a skin, with its outer layer. */
export function SkinPart({ src, part }: SkinPartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (!src) {
      setReady(false)
      return
    }
    let cancelled = false
    const image = new Image()
    image.onload = () => {
      if (cancelled) return
      const [bx, by, bw, bh] = part.frontBase
      canvas.width = bw
      canvas.height = bh
      const context = canvas.getContext('2d')
      if (!context) return
      context.imageSmoothingEnabled = false
      context.clearRect(0, 0, bw, bh)
      context.drawImage(image, bx, by, bw, bh, 0, 0, bw, bh)
      if (image.naturalWidth >= 64 && image.naturalHeight >= 64) {
        const [ox, oy] = part.frontOverlay
        context.drawImage(image, ox, oy, bw, bh, 0, 0, bw, bh)
      }
      setReady(true)
    }
    image.onerror = () => {
      if (!cancelled) setReady(false)
    }
    image.src = src
    return () => {
      cancelled = true
    }
  }, [src, part])

  return (
    <canvas
      ref={canvasRef}
      className="skin-part-canvas"
      style={{ opacity: ready ? 1 : 0 }}
      aria-hidden="true"
    />
  )
}
