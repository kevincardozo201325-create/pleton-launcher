import { useMemo } from 'react'
import { initials } from '../lib/format'

interface AvatarProps {
  name: string
  skinUrl?: string | null
  size?: number
  square?: boolean
  className?: string
}

function hueFor(name: string): number {
  let hash = 0
  for (let index = 0; index < name.length; index++) hash = (hash * 31 + name.charCodeAt(index)) % 360
  return hash
}

export function Avatar({ name, skinUrl, size = 36, square = false, className = '' }: AvatarProps) {
  const style = useMemo(() => {
    if (skinUrl) {
      return {
        width: size,
        height: size,
        backgroundImage: `url("${skinUrl}")`,
        imageRendering: 'pixelated' as const
      }
    }
    const hue = hueFor(name || '?')
    return {
      width: size,
      height: size,
      fontSize: Math.max(10, Math.round(size * 0.36)),
      background: `linear-gradient(135deg, hsl(${hue} 42% 26%), hsl(${(hue + 48) % 360} 45% 15%))`,
      color: `hsl(${hue} 75% 78%)`
    }
  }, [name, skinUrl, size])

  return (
    <div
      className={`avatar ${skinUrl ? 'skin' : ''} ${square ? 'square' : ''} ${className}`}
      style={style}
      title={name}
      aria-hidden="true"
    >
      {skinUrl ? null : initials(name || '?')}
    </div>
  )
}
