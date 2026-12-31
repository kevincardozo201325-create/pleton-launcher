import { Component, useEffect, useRef } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { BOOT_STAGE_IDS, useApp } from './store/app'
import { createT } from './lib/i18n'
import { loadCustomFont } from './lib/customFonts'
import { useT } from './lib/useT'
import { TitleBar } from './components/TitleBar'
import { Sidebar } from './components/Sidebar'
import { AppBackground } from './components/AppBackground'
import { PlayBar } from './components/PlayBar'
import { Modal } from './components/Modal'
import { Toasts } from './components/Toasts'
import { UpdateAlert } from './components/UpdateAlert'
import { HomePage } from './pages/HomePage'
import { DiscoverPage } from './pages/DiscoverPage'
import { ProjectPage } from './pages/ProjectPage'
import { ProfilesPage } from './pages/ProfilesPage'
import { SkinsPage } from './pages/SkinsPage'
import { InstanceDetailPage } from './pages/InstanceDetailPage'
import { DownloadsPage } from './pages/DownloadsPage'
import { SettingsPage } from './pages/SettingsPage'
import { EnchantmentPlannerPage } from './pages/EnchantmentPlannerPage'
import { OnboardingPage } from './pages/OnboardingPage'
import { PletonMark } from './components/PletonMark'
import { BootWorld } from './components/BootWorld'

function BootScreen() {
  const t = useT()
  const stages = useApp((state) => state.bootStages)
  const failures = useApp((state) => state.bootFailures)
  const retryBoot = useApp((state) => state.retryBoot)
  const continueOffline = useApp((state) => state.continueOffline)

  const total = BOOT_STAGE_IDS.length
  const done = BOOT_STAGE_IDS.filter((id) => stages[id] === 'done' || stages[id] === 'skipped').length
  const current =
    BOOT_STAGE_IDS.find((id) => stages[id] === 'running') ??
    BOOT_STAGE_IDS.find((id) => stages[id] === 'pending') ??
    BOOT_STAGE_IDS[0]
  const failed = failures.length > 0
  const fatal = failures.some((failure) => failure.stage === 'settings' || failure.stage === 'profiles')

  return (
    <div className="app">
      <TitleBar />
      <div className="boot-screen app-boot">
        <div className="boot-stage">
          <PletonMark className="boot-emblem" />
          {failed ? (
            <div className="boot-error" role="alert">
              {fatal ? (
                <>
                  <div className="boot-error-title">{t('app.bootErrorTitle')}</div>
                  <p className="boot-error-body">{t('app.bootErrorBody')}</p>
                  <code className="boot-error-detail">
                    {failures[0]?.timedOut
                      ? t('app.bootTimeout')
                      : failures[0]?.detail || t(`app.bootFailed.${failures[0]?.stage ?? 'settings'}`)}
                  </code>
                </>
              ) : (
                <ul className="boot-error-list">
                  {failures.map((failure) => (
                    <li key={failure.stage}>
                      <div className="boot-error-title">{t(`app.bootFailed.${failure.stage}`)}</div>
                      {failure.timedOut ? (
                        <p className="boot-error-body">{t('app.bootTimeout')}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              <div className="boot-error-actions">
                <button type="button" className="btn btn-primary" autoFocus onClick={() => void retryBoot()}>
                  <RefreshCw size={14} />
                  {t('common.retry')}
                </button>
                {!fatal ? (
                  <button type="button" className="btn btn-secondary" onClick={() => continueOffline()}>
                    {t('app.bootOffline')}
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              <div className="boot-status" aria-live="polite">
                {t(`app.bootStages.${current}`)}
              </div>
              <div
                className="progress boot-progress"
                role="progressbar"
                aria-label={t('app.bootProgress')}
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={done}
              >
                <div className="progress-bar" style={{ width: `${(done / total) * 100}%` }} />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

class PageErrorBoundary extends Component<
  { children: ReactNode; onBack: () => void },
  { error: Error | null }
> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('PLETON page rendering failed', error, info.componentStack)
  }

  render() {
    if (this.state.error) {
      return (
        <div className="page">
          <div className="notice danger">
            <AlertTriangle size={16} />
            <div className="grow">
              <div className="setting-label">No se pudo abrir esta pantalla</div>
              <div className="setting-desc">{this.state.error.message}</div>
            </div>
          </div>
          <button type="button" className="btn btn-secondary" onClick={this.props.onBack}>
            Volver a instancias
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

/** The loading scene stays mounted while the launcher replaces the boot screen under it. */
export function App() {
  return (
    <>
      <Launcher />
      <BootWorld />
    </>
  )
}

function Launcher() {
  const ready = useApp((state) => state.ready)
  const settings = useApp((state) => state.settings)
  const route = useApp((state) => state.route)
  const init = useApp((state) => state.init)
  const booted = useRef(false)
  const scrollRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (booted.current) return
    booted.current = true
    void init()
  }, [init])

  useEffect(() => {
    const unsubscribers = [
      window.pleton.events.onDownloads((items) => {
        useApp.getState().setDownloads(items)
      }),
      window.pleton.events.onGameState((state) => {
        useApp.getState().setGame(state)
      }),
      window.pleton.events.onGameLog((event) => {
        useApp.getState().appendGameLog(event)
      }),
      window.pleton.events.onGameExit((event) => {
        if (event.crashed && event.edition === 'java') {
          useApp.getState().openModal({ type: 'crash', profileId: event.profileId, diagnosis: event.diagnosis ?? null, code: event.code })
        }
        void useApp.getState().refreshProfiles()
      }),
      window.pleton.events.onDeviceCode((info) => {
        const store = useApp.getState()
        store.setDeviceCode(info)
        store.setAuthBusy(true)
      }),
      window.pleton.events.onAuthState((account) => {
        const store = useApp.getState()
        store.setActiveAccount(account)
        store.setAuthBusy(false)
        store.setDeviceCode(null)
        void store.refreshAccounts()
      }),
      window.pleton.events.onProfiles((profiles) => {
        useApp.getState().setProfiles(profiles)
      }),
      window.pleton.events.onSettings((next) => {
        const store = useApp.getState()
        const previous = store.settings
        store.setSettings(next)
        if (previous && previous.dataRoot !== next.dataRoot) {
          void store.refreshProfiles()
          void store.refreshJava()
          void store.refreshDownloads()
        }
      }),
      window.pleton.events.onToast((payload) => {
        const store = useApp.getState()
        const translate = createT(store.settings?.locale ?? 'es')
        const title = payload.titleKey
          ? translate(payload.titleKey, payload.params)
          : payload.title
        const message = payload.messageKey
          ? translate(payload.messageKey, payload.params)
          : payload.message
        store.pushToast({
          kind: payload.kind,
          title,
          message,
          durationMs: payload.durationMs
        })
      }),
      window.pleton.events.onBedrock((status) => {
        useApp.getState().setBedrock(status)
      }),
      window.pleton.events.onUpdate((status) => {
        useApp.getState().setUpdateStatus(status)
      })
    ]

    return () => {
      for (const unsubscribe of unsubscribers) unsubscribe()
    }
  }, [])

  useEffect(() => {
    const root = document.documentElement
    document.title = 'PLETON'
    // The external theme-boot script already applied the cached mode before
    // the first paint. Do not replace it with the default while settings load.
    if (!settings) return
    root.classList.toggle('dark', settings.theme !== 'light')
    root.dataset.animations = settings.animations === false ? 'off' : 'on'
    root.lang = settings.locale
    try {
      // Cache the mode so the next boot screen renders in the right palette
      // instead of defaulting to dark until bootstrap finishes.
      localStorage.setItem('pleton.theme', settings.theme)
      localStorage.setItem('pleton.font', settings.fontFamily ?? 'pleton')
      localStorage.setItem('pleton.animations', settings.animations === false ? 'off' : 'on')
    } catch {
      /* storage can be unavailable; the boot screen just falls back to dark */
    }
  }, [settings?.theme, settings?.fontFamily, settings?.animations, settings?.locale])

  useEffect(() => {
    if (!settings) return
    const root = document.documentElement
    const font = settings.fontFamily ?? 'pleton'
    let current = true
    if (font.startsWith('custom:')) {
      root.dataset.font = 'pleton'
      void loadCustomFont(font as `custom:${string}`).then((face) => {
        if (!current) return
        root.style.setProperty('--custom-font', `"${face.family}"`)
        root.dataset.font = 'custom'
      }).catch(() => {
        if (current) root.dataset.font = 'pleton'
      })
    } else {
      root.dataset.font = font
      root.style.removeProperty('--custom-font')
    }
    return () => { current = false }
  }, [settings?.fontFamily])

  // Ctrl+V anywhere outside a text field opens a friend's invite.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const text = event.clipboardData?.getData('text') ?? ''
      if (!text.includes('PLETON1-')) return
      if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable]')) return
      const store = useApp.getState()
      if (store.modal || !store.settings?.onboarded || !store.settings.editions.java) return
      event.preventDefault()
      store.openModal({ type: 'code', code: text })
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [])

  const routeKey = `${route.page}:${route.edition ?? ''}:${route.section ?? ''}:${route.instanceId ?? ''}:${route.project?.provider ?? ''}:${route.project?.id ?? ''}`

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, left: 0 })
  }, [routeKey])

  if (!ready || !settings) {
    return <BootScreen />
  }

  if (!settings.onboarded) {
    return (
      <div className="app app-ready">
        <AppBackground />
        <TitleBar />
        <OnboardingPage />
        <Modal />
        <Toasts />
        <UpdateAlert />
      </div>
    )
  }

  let page = <HomePage />
  switch (route.page) {
    case 'discover':
      page = <DiscoverPage />
      break
    case 'enchantments':
      page = <EnchantmentPlannerPage />
      break
    case 'project':
      page = <ProjectPage />
      break
    case 'profiles':
      page = <ProfilesPage />
      break
    case 'skins':
      page = <SkinsPage />
      break
    case 'instance':
      page = <InstanceDetailPage profileId={route.instanceId ?? ''} />
      break
    case 'downloads':
      page = <DownloadsPage />
      break
    case 'settings':
      page = <SettingsPage />
      break
  }

  return (
    <div className="app app-ready">
      <AppBackground />
      <TitleBar />
      <div className="app-body">
        <Sidebar />
        <div className="app-column">
        <div className="main-stage on-pattern">
          <main className="main-scroll" ref={scrollRef}>
            <PageErrorBoundary key={routeKey} onBack={() => useApp.getState().navigate({ page: 'profiles' })}>
              {page}
            </PageErrorBoundary>
          </main>
        </div>
        <PlayBar />
        </div>
      </div>
      <Modal />
      <Toasts />
      <UpdateAlert />
    </div>
  )
}
