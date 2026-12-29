import { useEffect, useRef, useState } from 'react'
import { Check, ChevronUp, Play, Square } from 'lucide-react'
import { useApp } from '../store/app'
import { useLocale, useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { instanceSummary } from '../lib/content'
import { selectedProfile } from '../lib/selection'
import { InstanceIcon } from './InstanceArt'
import { Mascot } from './Mascot'

/** These screens already have their own Play button next to the instance. */
const OWN_PLAY = new Set(['profiles', 'instance'])

/** The bar at the bottom: which instance, what is going on, and Play or Stop. */
export function PlayBar() {
  const t = useT()
  const locale = useLocale()
  const page = useApp((state) => state.route.page)
  const profiles = useApp((state) => state.profiles)
  const selected = useApp(selectedProfile)
  const selectProfile = useApp((state) => state.selectProfile)
  const game = useApp((state) => state.game)
  const bedrock = useApp((state) => state.bedrock)
  const downloads = useApp((state) => state.downloads)
  const pushToast = useApp((state) => state.pushToast)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now())
  const picker = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!game.running) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [game.running])

  useEffect(() => setOpen(false), [page])

  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      if (!picker.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      picker.current?.querySelector('button')?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!game.running && (!selected || OWN_PLAY.has(page))) return null

  const run = async (task: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await task()
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setBusy(false)
    }
  }
  const launch = () => run(async () => {
    if (!selected) return
    if (selected.edition === 'bedrock') await useApp.getState().launchBedrock()
    else await window.pleton.game.launchJava(selected.id)
  })

  const elapsed = game.startedAt ? Math.max(0, Math.floor((now - game.startedAt) / 1000)) : 0
  const hours = Math.floor(elapsed / 3600)
  const clock = `${hours ? `${hours}:` : ''}${String(Math.floor((elapsed % 3600) / 60)).padStart(hours ? 2 : 1, '0')}:${String(elapsed % 60).padStart(2, '0')}`
  const download = downloads.find((item) => item.status === 'downloading' || item.status === 'installing' || item.status === 'verifying')
  const status = game.running
    ? `${game.startedAt ? t('home.runningSince', { time: new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(game.startedAt)) }) : t('game.running')} (${clock})`
    : download
      ? download.title
      : null
  const running = game.running ? profiles.find((profile) => profile.id === game.profileId) ?? selected : selected

  return (
    <div className="playbar">
      <div className="playbar-picker" ref={picker}>
        <button type="button" className="playbar-instance" aria-haspopup="true" aria-expanded={open} aria-label={t('home.changeInstance')} disabled={game.running} onClick={() => setOpen((value) => !value)}>
          {running ? <InstanceIcon profile={running} /> : null}
          <span>
            <strong>{(game.running ? game.profileName : null) ?? running?.name ?? t('game.running')}</strong>
            {running ? <small>{instanceSummary(t, running)}</small> : null}
          </span>
          {game.running ? null : <ChevronUp size={16} aria-hidden="true" />}
        </button>
        {open ? (
          <div className="playbar-menu" role="group" aria-label={t('home.yours')}>
            {profiles.map((profile) => (
              <button key={profile.id} type="button" aria-pressed={profile.id === selected?.id} onClick={() => { selectProfile(profile.id); setOpen(false) }}>
                <InstanceIcon profile={profile} />
                <span><strong>{profile.name}</strong><small>{instanceSummary(t, profile)}</small></span>
                {profile.id === selected?.id ? <Check size={16} aria-hidden="true" /> : null}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <Mascot spot="bar" />
      <p className="playbar-status" aria-live="polite">{status}</p>
      {game.running ? (
        <button type="button" className="btn btn-secondary playbar-play" disabled={busy} onClick={() => void run(() => window.pleton.game.stop())}>
          <Square size={16} />
          {t('game.stop')}
        </button>
      ) : (
        <button type="button" className="btn btn-primary playbar-play" disabled={busy || (selected?.edition === 'bedrock' && !bedrock?.installed)} onClick={() => void launch()}>
          {busy ? <span className="spinner sm" /> : <Play size={18} fill="currentColor" />}
          {busy ? t('home.launching') : t('common.play')}
        </button>
      )}
    </div>
  )
}
