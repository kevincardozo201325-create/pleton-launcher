import { useLayoutEffect, useRef, useState } from 'react'
import type { Profile } from '@shared/types'
import { loadWorld, readyWorld, type WorldTime, type WorldView } from '../lib/world'
import { worldImageForTime } from '../lib/worldImages'

/** A block world rendered from the instance id. It fades in when the picture is ready. With a time of day it shows the picture for that hour. */
export function InstanceWorld({ id, view, time, className }: { id: string; view: WorldView; time?: WorldTime; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(() => Boolean(time || readyWorld(id, view, time)))

  useLayoutEffect(() => {
    if (time) {
      setReady(true)
      return
    }
    let current = true
    const show = (picture: HTMLCanvasElement) => {
      const target = canvas.current
      if (!current || !target) return
      target.width = picture.width
      target.height = picture.height
      target.getContext('2d')?.drawImage(picture, 0, 0)
      setReady(true)
    }
    const cached = readyWorld(id, view, time)
    if (cached) show(cached)
    else {
      setReady(false)
      void loadWorld(id, view, time).then(show, () => undefined)
    }
    return () => { current = false }
  }, [id, view, time])

  if (time) return <img className={`instance-world ${className ?? ''}`} src={worldImageForTime(time)} data-ready alt="" aria-hidden="true" />
  return <canvas ref={canvas} className={`instance-world ${className ?? ''}`} data-ready={ready || undefined} aria-hidden="true" />
}

/** Small square icon: the instance's own image, or a crop of its world. */
export function InstanceIcon({ profile, className }: { profile: Profile; className?: string }) {
  return profile.icon
    ? <img className={`instance-icon own ${className ?? ''}`} src={profile.icon} alt="" />
    : <InstanceWorld id={profile.id} view="cover" className={`instance-icon ${className ?? ''}`} />
}
