import { useEffect, useState } from 'react'
import { Minus, Square, X } from 'lucide-react'
import { useApp } from '../store/app'
import { useT } from '../lib/useT'
import { PletonMark } from './PletonMark'

export function TitleBar() {
  const t = useT()
  const game = useApp((state) => state.game)
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    void window.pleton.window.isMaximized().then(setMaximized)
    return window.pleton.events.onWindowMaximized(setMaximized)
  }, [])

  return (
    <header className="titlebar">
      <div className="brand">
        <PletonMark className="brand-mark" />
        <span>PLETON</span>
      </div>
      <div className="titlebar-center">
        {game.running ? (
          <span className="titlebar-status">
            <span className="dot success" />
            {game.edition === 'bedrock' ? t('edition.bedrockShort') : t('edition.javaShort')}
            {' · '}
            {game.profileName ?? t('game.running')}
          </span>
        ) : (
          t('app.tagline')
        )}
      </div>
      <div className="window-controls">
        <button
          type="button"
          className="window-btn"
          aria-label="Minimize"
          onClick={() => void window.pleton.window.minimize()}
        >
          <Minus size={15} />
        </button>
        <button
          type="button"
          className="window-btn"
          aria-label={maximized ? 'Restore' : 'Maximize'}
          onClick={() => void window.pleton.window.maximize()}
        >
          <Square size={13} />
        </button>
        <button
          type="button"
          className="window-btn close"
          aria-label="Close"
          onClick={() => void window.pleton.window.close()}
        >
          <X size={16} />
        </button>
      </div>
    </header>
  )
}
