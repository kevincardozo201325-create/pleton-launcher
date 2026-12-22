import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  Coffee,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Info,
  KeyRound,
  Languages,
  Monitor,
  Palette,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Plus,
  Trash2,
  Users
} from 'lucide-react'
import type {
  CustomFont,
  Edition,
  FontId,
  Locale,
  ResetOptions,
  Settings,
  SettingsPatch,
  UpdateStatus
} from '@shared/types'
import { MAX_MEMORY_MB, MIN_MEMORY_MB } from '@shared/catalog'
import { useApp } from '../store/app'
import { useSettings } from '../lib/hooks'
import { useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { FONT_OPTIONS, THEME_OPTIONS } from '../lib/theme'
import { forgetCustomFont, loadCustomFont } from '../lib/customFonts'
import { ThemeSwatch } from '../components/ThemeSwatch'
import { AccountsPanel } from '../components/AccountsPanel'

type Section =
  | 'general'
  | 'appearance'
  | 'java'
  | 'storage'
  | 'content'
  | 'updates'
  | 'accounts'
  | 'about'

const SECTIONS: Array<{ id: Section; labelKey: string; icon: typeof Info }> = [
  { id: 'general', labelKey: 'settings.general', icon: Monitor },
  { id: 'appearance', labelKey: 'settings.appearance', icon: Palette },
  { id: 'java', labelKey: 'settings.java', icon: Coffee },
  { id: 'storage', labelKey: 'settings.storage', icon: HardDrive },
  { id: 'content', labelKey: 'settings.content', icon: KeyRound },
  { id: 'updates', labelKey: 'settings.updates', icon: Download },
  { id: 'accounts', labelKey: 'settings.accounts', icon: Users },
  { id: 'about', labelKey: 'settings.about', icon: Info }
]

const UPDATE_LABEL_KEYS: Record<UpdateStatus['state'], string> = {
  idle: 'settings.updateIdle',
  checking: 'settings.updateChecking',
  available: 'settings.updateAvailable',
  'not-available': 'settings.updateNotAvailable',
  downloading: 'settings.updateDownloading',
  downloaded: 'settings.updateDownloaded',
  error: 'settings.updateError',
  unconfigured: 'settings.updateUnconfigured'
}

const RESET_ITEMS: Array<{ key: keyof ResetOptions; labelKey: string }> = [
  { key: 'resetAppearance', labelKey: 'settings.resetAppearance' },
  { key: 'resetJava', labelKey: 'settings.resetJava' },
  { key: 'resetDownloads', labelKey: 'settings.resetDownloads' },
  { key: 'resetUpdates', labelKey: 'settings.resetUpdates' }
]

function SectionHead({
  icon,
  title,
  subtitle,
  action
}: {
  icon: ReactNode
  title: string
  subtitle?: string
  action?: ReactNode
}) {
  return (
    <div className="settings-section-head">
      <div className="settings-section-icon">{icon}</div>
      <div className="grow">
        <div className="settings-section-title">{title}</div>
        {subtitle ? <div className="settings-section-sub">{subtitle}</div> : null}
      </div>
      {action}
    </div>
  )
}

function updateBadgeClass(state: UpdateStatus['state']): string {
  if (state === 'error') return 'badge-danger'
  if (state === 'available' || state === 'downloaded') return 'badge-success'
  if (state === 'downloading' || state === 'checking') return 'badge-accent'
  if (state === 'not-available') return 'badge-success'
  return ''
}

export function SettingsPage() {
  const t = useT()
  const settings = useSettings()
  const setSettings = useApp((state) => state.setSettings)
  const pushToast = useApp((state) => state.pushToast)
  const openModal = useApp((state) => state.openModal)
  const javaEnvironment = useApp((state) => state.javaEnvironment)
  const refreshJava = useApp((state) => state.refreshJava)
  const refreshProfiles = useApp((state) => state.refreshProfiles)
  const updateStatus = useApp((state) => state.updateStatus)
  const setUpdateStatus = useApp((state) => state.setUpdateStatus)
  const game = useApp((state) => state.game)
  const appVersion = useApp((state) => state.appVersion)
  const platform = useApp((state) => state.platform)

  const [section, setSection] = useState<Section>('general')
  const [memoryDraft, setMemoryDraft] = useState(settings.java.defaultMemoryMb)
  const [jvmDraft, setJvmDraft] = useState(settings.java.defaultJvmArgs)
  const [widthDraft, setWidthDraft] = useState(settings.java.resolution.width)
  const [heightDraft, setHeightDraft] = useState(settings.java.resolution.height)
  const [feedDraft, setFeedDraft] = useState(settings.updates.feedUrl ?? '')
  const [javaLoading, setJavaLoading] = useState(false)
  const [migrating, setMigrating] = useState(false)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [savingFeed, setSavingFeed] = useState(false)
  const [customFonts, setCustomFonts] = useState<CustomFont[]>([])
  const [fontBusy, setFontBusy] = useState(false)
  const [resetOptions, setResetOptions] = useState<ResetOptions>({
    resetAppearance: true,
    resetJava: true,
    resetDownloads: false,
    resetUpdates: false
  })

  useEffect(() => {
    setMemoryDraft(settings.java.defaultMemoryMb)
  }, [settings.java.defaultMemoryMb])

  useEffect(() => {
    setJvmDraft(settings.java.defaultJvmArgs)
  }, [settings.java.defaultJvmArgs])

  useEffect(() => {
    setWidthDraft(settings.java.resolution.width)
    setHeightDraft(settings.java.resolution.height)
  }, [settings.java.resolution.width, settings.java.resolution.height])

  useEffect(() => {
    setFeedDraft(settings.updates.feedUrl ?? '')
  }, [settings.updates.feedUrl])

  useEffect(() => {
    let active = true
    void window.pleton.fonts.list().then((fonts) => {
      if (active) setCustomFonts(fonts)
    }).catch(() => undefined)
    return () => { active = false }
  }, [])

  useEffect(() => {
    document.querySelector('.main-scroll')?.scrollTo({ top: 0 })
  }, [section])

  useEffect(() => {
    void refreshJava()
    void window.pleton.update
      .status()
      .then(setUpdateStatus)
      .catch(() => undefined)
  }, [refreshJava, setUpdateStatus])

  const maxMemory = useMemo(
    () =>
      Math.max(
        MIN_MEMORY_MB,
        Math.min(
          MAX_MEMORY_MB,
          Math.round(
            Math.max(
              javaEnvironment?.totalMemoryMb ?? 8192,
              settings.java.defaultMemoryMb + 1024
            ) / 512
          ) * 512
        )
      ),
    [javaEnvironment?.totalMemoryMb, settings.java.defaultMemoryMb]
  )

  const update = async (patch: SettingsPatch): Promise<Settings | null> => {
    try {
      const next = await window.pleton.settings.update(patch)
      setSettings(next)
      return next
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
      return null
    }
  }

  const selectFont = async (id: FontId) => {
    setFontBusy(true)
    try {
      if (id.startsWith('custom:')) await loadCustomFont(id as CustomFont['id'])
      await update({ fontFamily: id })
    } catch {
      pushToast({ kind: 'error', title: t('settings.fontLoadError') })
    } finally {
      setFontBusy(false)
    }
  }

  const addFont = async () => {
    setFontBusy(true)
    let imported: CustomFont | null = null
    try {
      imported = await window.pleton.fonts.import(t('settings.addFont'))
      if (!imported) return
      await loadCustomFont(imported.id)
      setCustomFonts((fonts) => [...fonts, imported!])
      await update({ fontFamily: imported.id })
    } catch (error) {
      if (imported) {
        await forgetCustomFont(imported.id)
        await window.pleton.fonts.remove(imported.id).catch(() => undefined)
      }
      pushToast({ kind: 'error', title: imported ? t('settings.fontLoadError') : friendlyError(error, t) })
    } finally {
      setFontBusy(false)
    }
  }

  const removeFont = (font: CustomFont) => {
    openModal({
      type: 'confirm',
      title: t('settings.removeFont'),
      body: t('settings.removeFontBody'),
      confirmLabel: t('common.remove'),
      danger: true,
      hold: true,
      onConfirm: async () => {
        await window.pleton.fonts.remove(font.id)
        await forgetCustomFont(font.id)
        setCustomFonts((fonts) => fonts.filter((entry) => entry.id !== font.id))
      }
    })
  }

  const toggleEdition = async (edition: Edition) => {
    const editions = { ...settings.editions, [edition]: !settings.editions[edition] }
    if (!editions.java && !editions.bedrock) {
      pushToast({ kind: 'warning', title: t('onboarding.editionsNone') })
      return
    }
    const patch: SettingsPatch = { editions }
    if (!editions[settings.defaultEdition]) {
      patch.defaultEdition = editions.java ? 'java' : 'bedrock'
    }
    await update(patch)
  }

  const commitMemory = async () => {
    const value = Math.min(maxMemory, Math.max(MIN_MEMORY_MB, Math.round(memoryDraft / 512) * 512))
    setMemoryDraft(value)
    if (value === settings.java.defaultMemoryMb) return
    await update({ java: { defaultMemoryMb: value } })
  }

  const commitJvm = async () => {
    if (jvmDraft === settings.java.defaultJvmArgs) return
    await update({ java: { defaultJvmArgs: jvmDraft } })
  }

  const commitResolution = async () => {
    const width = Math.min(7680, Math.max(320, Math.round(widthDraft) || 1280))
    const height = Math.min(4320, Math.max(240, Math.round(heightDraft) || 720))
    setWidthDraft(width)
    setHeightDraft(height)
    if (
      width === settings.java.resolution.width &&
      height === settings.java.resolution.height
    ) {
      return
    }
    await update({ java: { resolution: { ...settings.java.resolution, width, height } } })
  }

  const chooseJava = async () => {
    try {
      const choice = await window.pleton.dialogs.pickFiles(
        t('settings.chooseJava'),
        [
          { name: t('editor.fileFilter'), extensions: ['exe'] },
          { name: t('common.all'), extensions: ['*'] }
        ],
        false
      )
      const path = choice.paths[0]
      if (!path) return
      const next = await update({ java: { defaultJavaPath: path } })
      if (next) await refreshJava()
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    }
  }

  const clearJava = async () => {
    const next = await update({ java: { defaultJavaPath: null } })
    if (next) await refreshJava()
  }

  const openDataFolder = async () => {
    try {
      await window.pleton.shell.openPath(settings.dataRoot)
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    }
  }

  const changeDataFolder = async () => {
    if (game.running || migrating) return
    try {
      const choice = await window.pleton.dialogs.pickDirectory(
        t('settings.changeFolder'),
        settings.dataRoot
      )
      const target = choice.path
      if (!target || target === settings.dataRoot) return
      openModal({
        type: 'confirm',
        title: t('settings.changeFolder'),
        body: t('settings.migrateHint'),
        confirmLabel: t('settings.changeFolder'),
        hold: true,
        onConfirm: async () => {
          setMigrating(true)
          try {
            const next = await window.pleton.settings.migrateData(target)
            setSettings(next)
            await Promise.all([refreshProfiles(), refreshJava()])
            pushToast({ kind: 'success', title: t('settings.migrationDone') })
          } finally {
            setMigrating(false)
          }
        }
      })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    }
  }

  const checkUpdates = async () => {
    if (checkingUpdate || !settings.updates.enabled) return
    setCheckingUpdate(true)
    try {
      const status = await window.pleton.update.check()
      setUpdateStatus(status)
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setCheckingUpdate(false)
    }
  }

  const saveFeed = async () => {
    if (savingFeed) return
    const feed = feedDraft.trim()
    if (feed && !/^https?:\/\//i.test(feed)) {
      pushToast({ kind: 'warning', title: t('settings.updateFeedInvalid') })
      return
    }
    setSavingFeed(true)
    try {
      const next = await update({ updates: { feedUrl: feed || null } })
      if (next) {
        setFeedDraft(next.updates.feedUrl ?? '')
        pushToast({ kind: 'success', title: t('settings.updateFeedSaved') })
      }
    } finally {
      setSavingFeed(false)
    }
  }

  const viewLogs = () => {
    openModal({ type: 'logs' })
  }

  const openLogFolder = async () => {
    try {
      const log = await window.pleton.logs()
      await window.pleton.shell.showItem(log.path)
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    }
  }

  const resetSettings = () => {
    if (!Object.values(resetOptions).some(Boolean)) {
      pushToast({ kind: 'warning', title: t('common.none') })
      return
    }
    openModal({
      type: 'confirm',
      title: t('settings.resetTitle'),
      body: t('settings.resetBody'),
      confirmLabel: t('settings.resetButton'),
      danger: true,
      onConfirm: async () => {
        const next = await window.pleton.settings.reset(resetOptions)
        setSettings(next)
        await refreshJava()
        pushToast({ kind: 'success', title: t('settings.resetDone') })
      }
    })
  }

  const effectiveUpdateState: UpdateStatus['state'] = settings.updates.enabled
    ? updateStatus?.state ?? 'idle'
    : 'unconfigured'

  let updateHint: string | null = null
  if (effectiveUpdateState === 'unconfigured') {
    updateHint = t('settings.updateUnconfiguredHint')
  } else if (effectiveUpdateState === 'available') {
    updateHint = t('settings.updateAvailableHint', {
      version: updateStatus?.availableVersion ?? '—'
    })
  } else if (effectiveUpdateState === 'downloaded') {
    updateHint = t('settings.updateDownloadedHint')
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('settings.title')}</h1>
          <p className="page-subtitle">{t('settings.subtitle')}</p>
        </div>
      </div>

      <div className="settings-layout">
        <nav className="settings-nav" aria-label={t('settings.title')}>
          {SECTIONS.map((entry) => {
            const Icon = entry.icon
            return (
              <button
                key={entry.id}
                type="button"
                className={section === entry.id ? 'active' : undefined}
                onClick={() => setSection(entry.id)}
              >
                <Icon size={15} />
                {t(entry.labelKey)}
              </button>
            )
          })}
        </nav>

        <div className="settings-columns">
          {section === 'general' ? (
            <section className="settings-section">
              <SectionHead
                icon={<Monitor size={18} />}
                title={t('settings.general')}
                subtitle={t('settings.generalHint')}
              />
              <div className="setting-row">
                <div className="setting-info">
                  <div className="setting-label">{t('settings.defaultEdition')}</div>
                  <div className="setting-desc">{t('settings.defaultEditionHint')}</div>
                </div>
                <div className="setting-control">
                  <select
                    className="select"
                    value={settings.defaultEdition}
                    onChange={(event) =>
                      void update({ defaultEdition: event.target.value as Edition })
                    }
                  >
                    {settings.editions.java ? (
                      <option value="java">{t('edition.javaShort')}</option>
                    ) : null}
                    {settings.editions.bedrock ? (
                      <option value="bedrock">{t('edition.bedrockShort')}</option>
                    ) : null}
                  </select>
                </div>
              </div>
              <div className="setting-row">
                <div className="setting-info">
                  <div className="setting-label">{t('settings.editions')}</div>
                  <div className="setting-desc">{t('settings.editionsHint')}</div>
                </div>
                <div className="setting-control" style={{ gap: 18 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <span className="small">{t('edition.javaShort')}</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.editions.java}
                      aria-label={t('edition.javaShort')}
                      className={`switch ${settings.editions.java ? 'on' : ''}`}
                      onClick={() => void toggleEdition('java')}
                    />
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <span className="small">{t('edition.bedrockShort')}</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.editions.bedrock}
                      aria-label={t('edition.bedrockShort')}
                      className={`switch ${settings.editions.bedrock ? 'on' : ''}`}
                      onClick={() => void toggleEdition('bedrock')}
                    />
                  </div>
                </div>
              </div>
              <div className="setting-row">
                <div className="setting-info">
                  <div className="setting-label">{t('settings.closeOnPlay')}</div>
                  <div className="setting-desc">{t('settings.closeOnPlayHint')}</div>
                </div>
                <div className="setting-control">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.java.closeLauncherOnPlay}
                    aria-label={t('settings.closeOnPlay')}
                    className={`switch ${settings.java.closeLauncherOnPlay ? 'on' : ''}`}
                    onClick={() =>
                      void update({
                        java: { closeLauncherOnPlay: !settings.java.closeLauncherOnPlay }
                      })
                    }
                  />
                </div>
              </div>
              <div className="setting-row">
                <div className="setting-info">
                  <div className="setting-label">{t('settings.downloadConcurrency')}</div>
                  <div className="setting-desc">{t('settings.downloadConcurrencyHint')}</div>
                </div>
                <div className="setting-control">
                  <select
                    className="select"
                    value={settings.downloads.concurrency}
                    onChange={(event) =>
                      void update({ downloads: { concurrency: Number(event.target.value) } })
                    }
                  >
                    {Array.from({ length: 8 }, (_, index) => index + 1).map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>
          ) : null}

          {section === 'appearance' ? (
            <section className="settings-section">
              <SectionHead
                icon={<Palette size={18} />}
                title={t('settings.appearance')}
                subtitle={t('settings.appearanceHint')}
              />
              <div className="setting-row">
                <div className="setting-info">
                  <div className="setting-label">{t('settings.minecraftStyle')}</div>
                  <div className="setting-desc">{t('settings.minecraftStyleHint')}</div>
                </div>
                <div className="setting-control">
                  <button type="button" role="switch" aria-label={t('settings.minecraftStyle')}
                    aria-checked={settings.minecraftStyle} className={`switch ${settings.minecraftStyle ? 'on' : ''}`}
                    onClick={() => void update({ minecraftStyle: !settings.minecraftStyle })} />
                </div>
              </div>
              <div className="setting-row">
                <div className="setting-info">
                  <div className="setting-label">
                    <span className="row" style={{ gap: 7 }}>
                      <Languages size={14} />
                      {t('settings.language')}
                    </span>
                  </div>
                  <div className="setting-desc">{t('settings.languageHint')}</div>
                </div>
                <div className="setting-control">
                  <select
                    className="select"
                    value={settings.locale}
                    onChange={(event) =>
                      void update({ locale: event.target.value as Locale })
                    }
                  >
                    <option value="es">Español</option>
                    <option value="en">English</option>
                  </select>
                </div>
              </div>
              <div className="setting-row" style={{ alignItems: 'flex-start' }}>
                <div className="setting-info">
                  <div className="setting-label">{t('settings.theme')}</div>
                  <div className="setting-desc">{t('settings.themeHint')}</div>
                </div>
                <div className="setting-control">
                  <div className="theme-grid">
                    {THEME_OPTIONS.map((theme) => (
                      <button
                        key={theme.id}
                        type="button"
                        className={`theme-option ${
                          settings.theme === theme.id ? 'selected' : ''
                        }`}
                        title={t(theme.descriptionKey)}
                        aria-pressed={settings.theme === theme.id}
                        onClick={() => void update({ theme: theme.id })}
                      >
                        <ThemeSwatch colors={theme.colors} />
                        <span className="theme-name">{t(theme.nameKey)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="setting-row">
                <div className="setting-info">
                  <div className="setting-label">{t('settings.fontFamily')}</div>
                  <div className="setting-desc">{t('settings.fontFamilyHint')}</div>
                  <div className="setting-desc">{t('settings.fontImportHint')}</div>
                </div>
                <div className="setting-control font-setting-control">
                  <select className="select" aria-label={t('settings.fontFamily')} value={settings.fontFamily ?? 'pleton'}
                    disabled={fontBusy} onChange={(event) => void selectFont(event.target.value as FontId)}>
                    {FONT_OPTIONS.map((font) => <option key={font.id} value={font.id}>{font.id === 'mono' ? t('settings.fontMono') : font.label}</option>)}
                    {customFonts.length > 0 && <optgroup label={t('settings.customFonts')}>
                      {customFonts.map((font) => <option key={font.id} value={font.id}>{font.name}</option>)}
                    </optgroup>}
                  </select>
                  <button type="button" className="btn btn-secondary" disabled={fontBusy} onClick={() => void addFont()}>
                    <Plus size={14} /> {t('settings.addFont')}
                  </button>
                  {customFonts.filter((font) => font.id === settings.fontFamily).map((font) => (
                    <button type="button" key={font.id} className="icon-btn" title={t('settings.removeFont')}
                      aria-label={t('settings.removeFont')} onClick={() => removeFont(font)}>
                      <Trash2 size={15} />
                    </button>
                  ))}
                </div>
              </div>
              <div className="setting-row">
                <div className="setting-info">
                  <div className="setting-label">{t('settings.animations')}</div>
                  <div className="setting-desc">{t('settings.animationsHint')}</div>
                </div>
                <div className="setting-control">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.animations}
                    aria-label={t('settings.animations')}
                    className={`switch ${settings.animations ? 'on' : ''}`}
                    onClick={() => void update({ animations: !settings.animations })}
                  />
                </div>
              </div>
            </section>
          ) : null}

          {section === 'java' ? (
            <section className="settings-section">
              <SectionHead
                icon={<Coffee size={18} />}
                title={t('settings.java')}
                subtitle={t('editor.javaHint')}
              />
              <div className="setting-row">
                <div className="setting-info">
                  <div className="setting-label">{t('settings.memoryDefault')}</div>
                  <div className="setting-desc">
                    {t('settings.memoryDefaultHint')}{' '}
                    {t('editor.memoryHint', {
                      recommended: javaEnvironment?.recommendedMemoryMb ?? 4096
                    })}
                  </div>
                </div>
                <div className="setting-control">
                  <input
                    className="range"
                    style={{ width: 180 }}
                    type="range"
                    min={MIN_MEMORY_MB}
                    max={maxMemory}
                    step={512}
                    value={memoryDraft}
                    onChange={(event) => setMemoryDraft(Number(event.target.value))}
                    onPointerUp={() => void commitMemory()}
                    onKeyUp={() => void commitMemory()}
                    onBlur={() => void commitMemory()}
                  />
                  <span className="badge badge-accent">{memoryDraft} MB</span>
                </div>
              </div>
              <div className="setting-row" style={{ alignItems: 'flex-start' }}>
                <div className="setting-info">
                  <div className="setting-label">{t('settings.jvmDefault')}</div>
                  <div className="setting-desc">{t('settings.jvmDefaultHint')}</div>
                </div>
                <div
                  className="setting-control"
                  style={{ flex: 1, maxWidth: 420, alignItems: 'stretch' }}
                >
                  <textarea
                    className="textarea"
                    rows={3}
                    value={jvmDraft}
                    spellCheck={false}
                    onChange={(event) => setJvmDraft(event.target.value)}
                    onBlur={() => void commitJvm()}
                  />
                </div>
              </div>
              <div className="setting-row">
                <div className="setting-info">
                  <div className="setting-label">{t('settings.resolutionDefault')}</div>
                  <div className="setting-desc">{t('settings.resolutionHint')}</div>
                </div>
                <div className="setting-control">
                  <input
                    className="input input-sm"
                    style={{ width: 82 }}
                    type="number"
                    min={320}
                    max={7680}
                    value={widthDraft}
                    aria-label={t('editor.width')}
                    onChange={(event) => setWidthDraft(Number(event.target.value))}
                    onBlur={() => void commitResolution()}
                  />
                  <span className="faint">×</span>
                  <input
                    className="input input-sm"
                    style={{ width: 82 }}
                    type="number"
                    min={240}
                    max={4320}
                    value={heightDraft}
                    aria-label={t('editor.height')}
                    onChange={(event) => setHeightDraft(Number(event.target.value))}
                    onBlur={() => void commitResolution()}
                  />
                  <label className="checkbox" style={{ whiteSpace: 'nowrap' }}>
                    <input
                      type="checkbox"
                      checked={settings.java.resolution.fullscreen}
                      onChange={(event) =>
                        void update({
                          java: {
                            resolution: {
                              ...settings.java.resolution,
                              fullscreen: event.target.checked
                            }
                          }
                        })
                      }
                    />
                    {t('editor.fullscreen')}
                  </label>
                </div>
              </div>
              <div className="setting-row">
                <div className="setting-info">
                  <div className="setting-label">{t('settings.javaDefaultPath')}</div>
                  <div className="setting-desc">{t('settings.javaDefaultPathHint')}</div>
                </div>
                <div className="setting-control">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void chooseJava()}>
                    <FolderOpen size={13} />
                    {t('settings.chooseJava')}
                  </button>
                  {settings.java.defaultJavaPath ? (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => void clearJava()}>
                      <Trash2 size={13} />
                      {t('settings.autoJava')}
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="folder-box">
                <Coffee size={14} />
                <span className="mono grow truncate">
                  {settings.java.defaultJavaPath || t('settings.autoJava')}
                </span>
              </div>

              <div className="row mt-16" style={{ justifyContent: 'space-between' }}>
                <span className="label">{t('versions.detected')}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={javaLoading}
                  onClick={() => {
                    setJavaLoading(true)
                    void refreshJava().finally(() => setJavaLoading(false))
                  }}
                >
                  <RefreshCw size={13} className={javaLoading ? 'spin' : undefined} />
                  {t('common.refresh')}
                </button>
              </div>
              {javaEnvironment && javaEnvironment.runtimes.length > 0 ? (
                <div className="stack mt-6" style={{ gap: 0 }}>
                  {javaEnvironment.runtimes.map((runtime) => (
                    <div key={`${runtime.source}-${runtime.path}`} className="account-row">
                      <div className="settings-section-icon">
                        <Coffee size={15} />
                      </div>
                      <div className="account-row-info">
                        <div className="account-row-name">
                          Java {runtime.major}
                          <span
                            className={`badge ${
                              runtime.source === 'managed'
                                ? 'badge-accent'
                                : runtime.source === 'custom'
                                  ? 'badge-success'
                                  : 'badge-java'
                            }`}
                          >
                            {runtime.source === 'managed'
                              ? t('versions.managed')
                              : runtime.source === 'custom'
                                ? t('versions.custom')
                                : t('versions.system')}
                          </span>
                          <span className="badge">{runtime.vendor}</span>
                        </div>
                        <div className="account-row-meta mono truncate">{runtime.path}</div>
                      </div>
                      <span className="hint mono">{runtime.version}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="notice warning mt-10">{t('settings.javaNotDetected')}</div>
              )}
            </section>
          ) : null}

          {section === 'storage' ? (
            <section className="settings-section">
              <SectionHead
                icon={<HardDrive size={18} />}
                title={t('settings.storage')}
                subtitle={t('settings.dataFolderHint')}
              />
              <div className="folder-box">
                <HardDrive size={14} />
                <span className="mono grow truncate">{settings.dataRoot}</span>
              </div>
              <div className="row wrap mt-10">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={game.running || migrating}
                  onClick={() => void changeDataFolder()}
                >
                  {migrating ? <span className="spinner sm" /> : <FolderOpen size={14} />}
                  {migrating ? t('settings.migrationRunning') : t('settings.changeFolder')}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => void openDataFolder()}
                >
                  <FolderOpen size={14} />
                  {t('settings.openDataFolder')}
                </button>
              </div>
              <p className="hint mt-10">{t('settings.migrateHint')}</p>
              {game.running ? (
                <div className="notice warning mt-10">{t('settings.dataFolderWarning')}</div>
              ) : null}
            </section>
          ) : null}

          {section === 'content' ? (
            <section className="settings-section">
              <SectionHead
                icon={<KeyRound size={18} />}
                title={t('settings.contentSources')}
                subtitle={t('settings.contentSourcesHint')}
              />
              <div className="setting-row">
                <div className="setting-info">
                  <div className="setting-label">{t('discover.providerModrinth')}</div>
                  <div className="setting-desc">{t('settings.modrinthHint')}</div>
                </div>
                <div className="setting-control">
                  <span className="badge badge-success">
                    <ShieldCheck size={12} />
                    {t('common.ready')}
                  </span>
                </div>
              </div>
            </section>
          ) : null}

          {section === 'updates' ? (
            <section className="settings-section">
              <SectionHead
                icon={<Download size={18} />}
                title={t('settings.updates')}
                subtitle={t('settings.updatesSubtitle')}
              />
              <div className="setting-row">
                <div className="setting-info">
                  <div className="setting-label">{t('settings.updatesEnabled')}</div>
                  <div className="setting-desc">{t('settings.updatesEnabledHint')}</div>
                </div>
                <div className="setting-control">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.updates.enabled}
                    aria-label={t('settings.updatesEnabled')}
                    className={`switch ${settings.updates.enabled ? 'on' : ''}`}
                    onClick={() =>
                      void update({
                        updates: { enabled: !settings.updates.enabled }
                      })
                    }
                  />
                </div>
              </div>
              <div className="setting-row" style={{ alignItems: 'flex-start' }}>
                <div className="setting-info">
                  <div className="setting-label">{t('settings.updatesFeed')}</div>
                  <div className="setting-desc">{t('settings.updatesFeedHint')}</div>
                </div>
                <div className="setting-control" style={{ flex: 1, maxWidth: 460 }}>
                  <input
                    className="input input-sm"
                    style={{ flex: 1, width: 'auto', minWidth: 220 }}
                    value={feedDraft}
                    placeholder="https://example.com/updates"
                    onChange={(event) => setFeedDraft(event.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={savingFeed}
                    onClick={() => void saveFeed()}
                  >
                    {savingFeed ? <span className="spinner sm" /> : null}
                    {t('common.save')}
                  </button>
                </div>
              </div>
              <div className="row wrap mt-10">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!settings.updates.enabled || checkingUpdate}
                  onClick={() => void checkUpdates()}
                >
                  <RefreshCw size={14} className={checkingUpdate ? 'spin' : undefined} />
                  {t('settings.checkUpdates')}
                </button>
                <span className={`badge ${updateBadgeClass(effectiveUpdateState)}`}>
                  {t(UPDATE_LABEL_KEYS[effectiveUpdateState])}
                </span>
              </div>
              {effectiveUpdateState === 'downloading' &&
              typeof updateStatus?.progress === 'number' ? (
                <div className="progress mt-10">
                  <div
                    className="progress-bar"
                    style={{ width: `${Math.min(100, Math.max(0, updateStatus.progress))}%` }}
                  />
                </div>
              ) : null}
              {updateHint ? <p className="hint mt-10">{updateHint}</p> : null}
              {updateStatus?.state === 'error' && updateStatus.message ? (
                <div className="notice danger mt-10">{updateStatus.message}</div>
              ) : null}
            </section>
          ) : null}

          {section === 'accounts' ? (
            <section className="settings-section">
              <SectionHead
                icon={<Users size={18} />}
                title={t('settings.accounts')}
                subtitle={t('settings.accountsHint')}
              />
              <AccountsPanel />
            </section>
          ) : null}

          {section === 'about' ? (
            <>
              <section className="settings-section">
                <SectionHead
                  icon={<Info size={18} />}
                  title={t('settings.about')}
                  subtitle={t('settings.aboutBody')}
                />
                <div className="setting-row">
                  <div className="setting-info">
                    <div className="setting-label">{t('settings.appVersion')}</div>
                  </div>
                  <div className="setting-control">
                    <span className="badge badge-accent mono">{appVersion || '—'}</span>
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-info">
                    <div className="setting-label">{t('settings.platform')}</div>
                  </div>
                  <div className="setting-control">
                    <span className="badge mono">{platform || '—'}</span>
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-info">
                    <div className="setting-label">{t('settings.privacyPolicy')}</div>
                    <div className="setting-desc">{t('settings.privacyPolicyDesc')}</div>
                  </div>
                  <div className="setting-control">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        void window.pleton.shell.openExternal(
                          'https://github.com/kevincardozo201325-create/pleton-launcher/blob/main/PRIVACY.md'
                        )
                      }
                    >
                      <ExternalLink size={13} />
                      {t('settings.privacyPolicyOpen')}
                    </button>
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-info">
                    <div className="setting-label">{t('settings.logs')}</div>
                    <div className="setting-desc">{t('settings.logsHint')}</div>
                  </div>
                  <div className="setting-control">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={viewLogs}>
                      {t('settings.viewLogs')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void openLogFolder()}
                    >
                      <FolderOpen size={13} />
                      {t('settings.openLogFolder')}
                    </button>
                  </div>
                </div>
                <p className="hint mt-10">{t('settings.disclaimer')}</p>
                <p className="hint mt-10">{t('settings.thirdPartyBody')}</p>
              </section>

              <section className="settings-section">
                <SectionHead
                  icon={<RotateCcw size={18} />}
                  title={t('settings.reset')}
                  subtitle={t('settings.resetBody')}
                />
                <div className="stack" style={{ gap: 10 }}>
                  {RESET_ITEMS.map((item) => (
                    <label key={item.key} className="checkbox">
                      <input
                        type="checkbox"
                        checked={resetOptions[item.key]}
                        onChange={(event) =>
                          setResetOptions((current) => ({
                            ...current,
                            [item.key]: event.target.checked
                          }))
                        }
                      />
                      {t(item.labelKey)}
                    </label>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-danger mt-16"
                  onClick={resetSettings}
                >
                  <RotateCcw size={14} />
                  {t('settings.resetButton')}
                </button>
              </section>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
