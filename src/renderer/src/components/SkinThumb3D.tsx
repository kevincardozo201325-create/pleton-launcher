import { useEffect, useState } from 'react'
import type { SkinVariant } from '@shared/types'
import { Avatar } from './Avatar'
import { requestSkinThumb } from '../lib/skinThumb3d'

interface SkinThumb3DProps {
  src: string | null
  overlaySrc?: string | null
  view?: 'front' | 'back'
  variant?: SkinVariant
  name: string
  width: number
  height: number
}

/** 3D thumbnail of a skin with an optional cosmetic overlay. */
export function SkinThumb3D({
  src,
  overlaySrc = null,
  view = 'front',
  variant = 'classic',
  name,
  width,
  height
}: SkinThumb3DProps) {
  const [thumb, setThumb] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!src) {
      setThumb(null)
      setFailed(false)
      return
    }
    let cancelled = false
    setFailed(false)
    requestSkinThumb({ src, overlaySrc, view, variant })
      .then((url) => {
        if (!cancelled) setThumb(url)
      })
      .catch(() => {
        if (!cancelled) {
          setThumb(null)
          setFailed(true)
        }
      })
    return () => {
      cancelled = true
    }
  }, [src, overlaySrc, view, variant])

  return (
    <span className="skin-thumb-3d-stack" style={{ width, height }}>
      {failed ? (
        <Avatar name={name} size={Math.min(width, height)} className="skin-thumb-3d" />
      ) : thumb ? (
        <img
          src={thumb}
          alt=""
          className="skin-thumb-3d"
          width={width}
          height={height}
          draggable={false}
        />
      ) : null}
    </span>
  )
}
