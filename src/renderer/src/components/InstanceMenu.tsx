import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown } from 'lucide-react'
import type { Profile } from '@shared/types'
import { useT } from '../lib/useT'
import { loaderShortLabel } from '../lib/content'

export function InstanceMenu({ profiles, selectedId, onSelect }: { profiles: Profile[]; selectedId: string; onSelect: (id: string) => void }) {
  const t = useT()
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState({ left: 0, top: 0, origin: 'top right' })

  useLayoutEffect(() => {
    if (!open || !trigger.current || !menu.current) return
    const anchor = trigger.current.getBoundingClientRect()
    const bounds = menu.current.getBoundingClientRect()
    const above = window.innerHeight - anchor.bottom < bounds.height + 12 && anchor.top > window.innerHeight - anchor.bottom
    const left = Math.max(8, Math.min(anchor.right - bounds.width, window.innerWidth - bounds.width - 8))
    const top = Math.max(8, Math.min(window.innerHeight - bounds.height - 8, above ? anchor.top - bounds.height - 6 : anchor.bottom + 6))
    setPosition({ left, top, origin: above ? 'bottom right' : 'top right' })
    menu.current.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    const pointer = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) close()
    }
    const scroll = (event: Event) => { if (!menu.current?.contains(event.target as Node)) close() }
    const focus = (event: FocusEvent) => {
      if (!menu.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) close()
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { close(); trigger.current?.focus() }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const items = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])
        const index = items.indexOf(document.activeElement as HTMLButtonElement)
        if (items.length) { event.preventDefault(); items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus() }
      }
    }
    document.addEventListener('pointerdown', pointer)
    document.addEventListener('focusin', focus)
    document.addEventListener('keydown', key)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', scroll, true)
    return () => {
      document.removeEventListener('pointerdown', pointer)
      document.removeEventListener('focusin', focus)
      document.removeEventListener('keydown', key)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', scroll, true)
    }
  }, [open])

  return <>
    <button ref={trigger} type="button" className="btn btn-secondary" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
      {t('home.changeInstance')} <ChevronDown size={15} />
    </button>
    {open ? createPortal(
      <div ref={menu} className="instance-popover" data-origin={position.origin.startsWith('bottom') ? 'bottom' : 'top'} role="menu" aria-label={t('home.changeInstance')} style={{ left: position.left, top: position.top, transformOrigin: position.origin }}>
        {profiles.map((profile) => <button key={profile.id} type="button" role="menuitemradio" aria-checked={profile.id === selectedId} onClick={() => { onSelect(profile.id); setOpen(false); trigger.current?.focus() }}>
          <span className="instance-popover-mark">{profile.name.slice(0, 1).toUpperCase()}</span>
          <span><strong>{profile.name}</strong><small>{profile.java ? `${loaderShortLabel(profile.java.loader)} · ${profile.java.versionId}` : t(`edition.${profile.edition}`)}</small></span>
        </button>)}
      </div>, document.body
    ) : null}
  </>
}
