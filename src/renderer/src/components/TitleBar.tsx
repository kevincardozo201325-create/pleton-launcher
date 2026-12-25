import { useEffect, useState } from 'react'
import { ChevronRight, Copy, Minus, Square, X } from 'lucide-react'
import { useApp } from '../store/app'
import { useT } from '../lib/useT'
import { Avatar } from './Avatar'
import { GithubButton } from './GithubButton'
import { SupportButton } from './SupportButton'
import { PletonMark } from './PletonMark'
import { ThemeToggle } from './ui/theme-toggle'

/** Where you are: the section, and the instance inside it. */
function Breadcrumb() {
  const t = useT()
  const route = useApp((state) => state.route)
  const navigate = useApp((state) => state.navigate)
  const instance = useApp((state) => state.profiles.find((profile) => profile.id === state.route.instanceId))
  const section = route.page === 'instance' ? 'profiles' : route.page === 'project' ? 'discover' : route.page
  const nested = route.page === 'instance' ? instance?.name : null

  return (
    <nav className="breadcrumb" aria-label={t('nav.location')}>
      {nested
        ? <button type="button" onClick={() => navigate({ page: 'profiles' })}>{t('nav.profiles')}</button>
        : <span aria-current="page">{t(`nav.${section}`)}</span>}
      {nested ? <><ChevronRight size={15} aria-hidden="true" /><span aria-current="page">{nested}</span></> : null}
    </nav>
  )
}

export function TitleBar() {
  const t = useT()
  const game = useApp((state) => state.game)
  const ready = useApp((state) => state.ready)
  const settings = useApp((state) => state.settings)
  const activeAccount = useApp((state) => state.activeAccount)
  const openModal = useApp((state) => state.openModal)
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
      {ready && settings?.onboarded ? <Breadcrumb /> : null}
      <div className="titlebar-center">
        {game.running ? (
          <span className="titlebar-status">
            <span className="dot success" />
            {t('game.running')}{game.profileName ? `: ${game.profileName}` : ''}
          </span>
        ) : null}
      </div>
      <GithubButton />
      <SupportButton />
      <ThemeToggle className="titlebar-theme-toggle" size="md" />
      {ready && settings?.onboarded ? (
        <button type="button" className="titlebar-account" title={t('account.title')} onClick={() => openModal({ type: 'account' })}>
          {activeAccount ? <Avatar name={activeAccount.name} skinUrl={activeAccount.skinUrl} size={24} /> : null}
          <span>{activeAccount?.name ?? t('home.addAccount')}</span>
        </button>
      ) : null}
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
          {maximized
            ? <Copy size={14} aria-hidden="true" style={{ transform: 'scaleX(-1)' }} />
            : <Square size={13} aria-hidden="true" />}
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
