import { useEffect, useState } from 'react'
import { Square } from 'lucide-react'
import { useApp } from '../store/app'
import { useLocale, useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'

export function GameDock() {
  const t = useT()
  const locale = useLocale()
  const game = useApp((state) => state.game)
  const pushToast = useApp((state) => state.pushToast)
  const [now, setNow] = useState(Date.now())
  const [stopping, setStopping] = useState(false)

  useEffect(() => {
    if (!game.running) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [game.running])

  if (!game.running) return null

  const elapsed = game.startedAt ? Math.max(0, Math.floor((now - game.startedAt) / 1000)) : 0
  const hours = Math.floor(elapsed / 3600)
  const minutes = Math.floor((elapsed % 3600) / 60)
  const seconds = elapsed % 60
  const elapsedLabel =
    hours > 0
      ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
      : `${minutes}:${String(seconds).padStart(2, '0')}`
  const startedAt = game.startedAt
    ? new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(
        new Date(game.startedAt)
      )
    : null

  const stop = async () => {
    setStopping(true)
    try {
      await window.pleton.game.stop()
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setStopping(false)
    }
  }

  return (
    <div className="game-dock">
      <div className="game-dock-inner">
        <span className="pulse-dot" />
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="game-dock-title truncate">
            {game.profileName ?? t('game.running')}
          </div>
          <div className="game-dock-sub">
            {game.edition === 'bedrock' ? t('edition.bedrockShort') : t('edition.javaShort')}
            {' · '}
            {elapsedLabel}
            {startedAt ? ` · ${startedAt}` : ''}
          </div>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={stopping}
          onClick={() => void stop()}
        >
          <Square size={12} />
          {t('game.stop')}
        </button>
      </div>
    </div>
  )
}
