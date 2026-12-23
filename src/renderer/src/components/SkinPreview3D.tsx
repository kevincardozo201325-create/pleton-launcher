import { useEffect, useRef, useState } from 'react'
import * as skinview3d from 'skinview3d'
import type { SkinVariant } from '@shared/types'
import { Avatar } from './Avatar'

interface SkinPreview3DProps {
  src: string | null
  overlaySrc?: string | null
  variant: SkinVariant
  name: string
  alt?: string
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('IMAGE_LOAD_FAILED'))
    image.src = src
  })
}

async function composeTexture(src: string, overlaySrc: string | null): Promise<string> {
  if (!overlaySrc) return src
  try {
    const [base, overlay] = await Promise.all([loadImage(src), loadImage(overlaySrc)])
    if (base.naturalWidth < 64 || base.naturalHeight < 64) return src
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    const context = canvas.getContext('2d')
    if (!context) return src
    context.imageSmoothingEnabled = false
    context.clearRect(0, 0, 64, 64)
    context.drawImage(base, 0, 0)
    if (overlay.naturalWidth >= 64 && overlay.naturalHeight >= 64) context.drawImage(overlay, 0, 0)
    return canvas.toDataURL('image/png')
  } catch {
    return src
  }
}

/** Full-body 3D skin preview with automatic rotation and drag control. */
export function SkinPreview3D({ src, overlaySrc = null, variant, name, alt }: SkinPreview3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>(src ? 'loading' : 'error')

  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!src || !container || !canvas) {
      setState('error')
      return
    }
    let cancelled = false
    let viewer: skinview3d.SkinViewer | null = null
    let observer: ResizeObserver | null = null
    setState('loading')

    const width = Math.max(container.clientWidth, 220)
    const height = Math.max(container.clientHeight, 280)

    void composeTexture(src, overlaySrc).then((texture) => {
      if (cancelled) return
      try {
        viewer = new skinview3d.SkinViewer({
          canvas,
          width,
          height,
          fov: 50,
          zoom: 0.86,
          enableControls: true
        })
        const current = viewer
        current.autoRotate = true
        current.autoRotateSpeed = 0.7
        current.controls.enablePan = false
        current.controls.enableZoom = false
        current.controls.enableDamping = true
        current.controls.dampingFactor = 0.08
        current.animation = new skinview3d.IdleAnimation()
        observer = new ResizeObserver(() => {
          const nextWidth = Math.max(container.clientWidth, 220)
          const nextHeight = Math.max(container.clientHeight, 280)
          if (!cancelled && viewer && nextWidth > 0 && nextHeight > 0) {
            viewer.setSize(nextWidth, nextHeight)
          }
        })
        observer.observe(container)
        current
          .loadSkin(texture, { model: variant === 'slim' ? 'slim' : 'default' })
          .then(() => {
            if (!cancelled) setState('ready')
          })
          .catch(() => {
            if (!cancelled) setState('error')
          })
      } catch {
        if (!cancelled) setState('error')
      }
    })

    return () => {
      cancelled = true
      observer?.disconnect()
      if (viewer && !viewer.disposed) viewer.dispose()
    }
  }, [src, overlaySrc, variant])

  return (
    <div
      ref={containerRef}
      className="skin-viewer-3d"
      role={alt ? 'img' : undefined}
      aria-label={alt}
    >
      <canvas ref={canvasRef} className="skin-viewer-canvas" aria-hidden="true" />
      {state === 'loading' ? (
        <span className="skin-viewer-loading">
          <span className="spinner sm" />
        </span>
      ) : null}
      {state === 'error' ? (
        <div className="skin-viewer-fallback">
          <Avatar name={name} size={96} />
        </div>
      ) : null}
    </div>
  )
}
