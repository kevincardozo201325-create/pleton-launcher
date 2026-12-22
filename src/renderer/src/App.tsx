import { Component, useEffect, useRef, useState } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { useApp } from './store/app'
import { createT } from './lib/i18n'
import { loadCustomFont } from './lib/customFonts'
import { useT } from './lib/useT'
import { TitleBar } from './components/TitleBar'
import { Sidebar } from './components/Sidebar'
import { GameDock } from './components/GameDock'
import { Modal } from './components/Modal'
import { Toasts } from './components/Toasts'
import { HomePage } from './pages/HomePage'
import { MinecraftHomePage } from './pages/MinecraftHomePage'
import { MinecraftHeader, MinecraftSidebar } from './components/MinecraftNavigation'
import { DiscoverPage } from './pages/DiscoverPage'
import { ProjectPage } from './pages/ProjectPage'
import { ProfilesPage } from './pages/ProfilesPage'
import { InstanceDetailPage } from './pages/InstanceDetailPage'
import { DownloadsPage } from './pages/DownloadsPage'
import { SettingsPage } from './pages/SettingsPage'
import { EnchantmentPlannerPage } from './pages/EnchantmentPlannerPage'
import { OnboardingPage } from './pages/OnboardingPage'
import { PletonMark } from './components/PletonMark'

function BootScreen({
  error,
  retrying,
  onRetry
}: {
  error: string | null
  retrying: boolean
  onRetry: () => void
}) {
  const t = useT()

  return (
    <div className="app">
      <TitleBar />
      <div className="boot-screen app-boot">
        <div className="boot-stage">
          {error ? (
            <div className="boot-error">
              <div className="boot-error-icon">
                <AlertTriangle size={22} />
              </div>
              <div className="boot-error-title">{t('app.bootErrorTitle')}</div>
              <p className="boot-error-body">{t('app.bootErrorBody')}</p>
              <div className="notice danger mono small" style={{ maxWidth: 640 }}>
                {error}
              </div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={retrying}
                onClick={onRetry}
              >
                <RefreshCw size={14} className={retrying ? 'spin' : undefined} />
                {t('common.retry')}
              </button>
            </div>
          ) : (
            <>
              <div className="boot-emblem" aria-hidden="true">
                <span className="boot-emblem-halo" />
                <span className="boot-emblem-orbit" />
                <span className="boot-emblem-orbit boot-emblem-orbit-outer" />
                <span className="boot-emblem-core">
                  <PletonMark className="boot-logo-mark" />
                </span>
              </div>
              <div className="boot-heading">
                <div className="boot-logo">PLETON</div>
                <div className="boot-tagline">{t('app.tagline')}</div>
              </div>
              <div
                className="boot-progress"
                role="progressbar"
                aria-label={t('app.loading')}
              >
                <span className="boot-progress-bar" />
              </div>
              <div className="boot-sub">{t('app.loading')}</div>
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

export function App() {
  const ready = useApp((state) => state.ready)
  const fatalError = useApp((state) => state.fatalError)
  const settings = useApp((state) => state.settings)
  const route = useApp((state) => state.route)
  const init = useApp((state) => state.init)
  const [retrying, setRetrying] = useState(false)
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
      window.pleton.events.onGameExit(() => {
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
    // The external theme-boot script already applied the cached palette before
    // the first paint. Do not replace it with the default while settings load.
    if (!settings) return
    root.dataset.theme = settings.theme
    root.dataset.animations = settings.animations === false ? 'off' : 'on'
    root.lang = settings.locale
    try {
      // Cache the theme so the next boot screen renders in the right palette
      // instead of defaulting to Aurora until bootstrap finishes.
      localStorage.setItem('pleton.theme', settings.theme)
      localStorage.setItem('pleton.font', settings.fontFamily ?? 'pleton')
      localStorage.setItem('pleton.animations', settings.animations === false ? 'off' : 'on')
    } catch {
      /* storage can be unavailable; the boot screen just falls back to Aurora */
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

  const routeKey = `${route.page}:${route.edition ?? ''}:${route.section ?? ''}:${route.instanceId ?? ''}:${route.project?.provider ?? ''}:${route.project?.id ?? ''}`

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, left: 0 })
  }, [routeKey])

  const retry = async () => {
    setRetrying(true)
    try {
      await init()
    } finally {
      setRetrying(false)
    }
  }

  if (!ready || retrying) {
    return <BootScreen error={null} retrying={retrying} onRetry={() => void retry()} />
  }

  if (fatalError) {
    return <BootScreen error={fatalError} retrying={retrying} onRetry={() => void retry()} />
  }

  if (!settings) {
    return <BootScreen error={null} retrying={retrying} onRetry={() => void retry()} />
  }

  if (!settings.onboarded) {
    return (
      <div className="app">
        <TitleBar />
        <OnboardingPage />
        <Modal />
        <Toasts />
      </div>
    )
  }

  let page = <HomePage />
  switch (route.page) {
    case 'home':
      page = settings.minecraftStyle ? <MinecraftHomePage /> : <HomePage />
      break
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
    <div className={`app ${settings.minecraftStyle ? 'minecraft-mode' : ''}`}>
      <TitleBar />
      <div className="app-body">
        {settings.minecraftStyle ? <MinecraftSidebar /> : <Sidebar />}
        <main className="main-scroll" ref={scrollRef}>
          {settings.minecraftStyle && ['home', 'profiles', 'instance'].includes(route.page) && <MinecraftHeader />}
          <PageErrorBoundary key={routeKey} onBack={() => useApp.getState().navigate({ page: 'profiles' })}>
            {page}
          </PageErrorBoundary>
        </main>
      </div>
      <GameDock />
      <Modal />
      <Toasts />
    </div>
  )
}
