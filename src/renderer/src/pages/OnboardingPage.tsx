import { useEffect, useState } from 'react'
import {
  Boxes,
  Check,
  FolderOpen,
  Layers,
  LogIn,
  Monitor,
  Plus,
  ShieldCheck,
  Sparkles,
  UserRound
} from 'lucide-react'
import type {
  Edition,
  LoaderKind,
  LoaderVersionInfo,
  ProfileCreateInput,
  SettingsPatch
} from '@shared/types'
import { LOADERS } from '@shared/catalog'
import { useApp } from '../store/app'
import { useSettings } from '../lib/hooks'
import { useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { THEME_OPTIONS } from '../lib/theme'
import { Avatar } from '../components/Avatar'
import { DeviceCodeCard } from '../components/DeviceCodeCard'
import { VersionPicker } from '../components/VersionPicker'
import { PletonMark } from '../components/PletonMark'

const TOTAL_STEPS = 5

const STEP_KEYS = [
  ['onboarding.stepLanguage', 'onboarding.stepLanguageBody'],
  ['onboarding.stepEditions', 'onboarding.stepEditionsBody'],
  ['onboarding.stepAccount', 'onboarding.stepAccountBody'],
  ['onboarding.stepProfile', 'onboarding.stepProfileBody'],
  ['onboarding.stepDone', 'onboarding.stepDoneBody']
] as const

function initialProfileEdition(settings: ReturnType<typeof useSettings>): Edition {
  if (settings.editions[settings.defaultEdition]) return settings.defaultEdition
  return settings.editions.java ? 'java' : 'bedrock'
}

export function OnboardingPage() {
  const t = useT()
  const settings = useSettings()
  const setSettings = useApp((state) => state.setSettings)
  const activeAccount = useApp((state) => state.activeAccount)
  const deviceCode = useApp((state) => state.deviceCode)
  const authBusy = useApp((state) => state.authBusy)
  const microsoft = useApp((state) => state.microsoft)
  const setActiveAccount = useApp((state) => state.setActiveAccount)
  const setDeviceCode = useApp((state) => state.setDeviceCode)
  const setAuthBusy = useApp((state) => state.setAuthBusy)
  const refreshAccounts = useApp((state) => state.refreshAccounts)
  const refreshProfiles = useApp((state) => state.refreshProfiles)
  const refreshJava = useApp((state) => state.refreshJava)
  const versions = useApp((state) => state.versions)
  const versionsLoading = useApp((state) => state.versionsLoading)
  const versionsError = useApp((state) => state.versionsError)
  const loadVersions = useApp((state) => state.loadVersions)
  const pushToast = useApp((state) => state.pushToast)
  const appVersion = useApp((state) => state.appVersion)
  const game = useApp((state) => state.game)

  const [step, setStep] = useState(0)
  const [editions, setEditions] = useState(settings.editions)
  const [editionsError, setEditionsError] = useState<string | null>(null)
  const [defaultEdition, setDefaultEdition] = useState<Edition>(settings.defaultEdition)
  const [savingEditions, setSavingEditions] = useState(false)
  const [migrating, setMigrating] = useState(false)
  const [offlineOpen, setOfflineOpen] = useState(false)
  const [offlineName, setOfflineName] = useState('')
  const [offlineBusy, setOfflineBusy] = useState(false)
  const [profileEdition, setProfileEdition] = useState<Edition>(() =>
    initialProfileEdition(settings)
  )
  const [profileName, setProfileName] = useState(() =>
    t('onboarding.profileNamePlaceholder')
  )
  const [versionId, setVersionId] = useState('')
  const [loader, setLoader] = useState<LoaderKind>('vanilla')
  const [loaderVersion, setLoaderVersion] = useState('')
  const [loaderVersions, setLoaderVersions] = useState<LoaderVersionInfo[]>([])
  const [loaderLoading, setLoaderLoading] = useState(false)
  const [loaderError, setLoaderError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [createdProfileName, setCreatedProfileName] = useState<string | null>(null)
  const [finishing, setFinishing] = useState(false)

  const [titleKey, bodyKey] = STEP_KEYS[step]

  const updateSettings = async (patch: SettingsPatch): Promise<boolean> => {
    try {
      const next = await window.pleton.settings.update(patch)
      setSettings(next)
      return true
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
      return false
    }
  }

  const toggleEdition = (edition: Edition) => {
    const next = { ...editions, [edition]: !editions[edition] }
    if (!next.java && !next.bedrock) {
      setEditionsError(t('onboarding.editionsNone'))
      return
    }
    setEditionsError(null)
    setEditions(next)
    if (!next[defaultEdition]) {
      setDefaultEdition(next.java ? 'java' : 'bedrock')
    }
  }

  const saveEditions = async () => {
    if (!editions.java && !editions.bedrock) {
      setEditionsError(t('onboarding.editionsNone'))
      return
    }
    setSavingEditions(true)
    try {
      const nextDefault = editions[defaultEdition]
        ? defaultEdition
        : editions.java
          ? 'java'
          : 'bedrock'
      const ok = await updateSettings({ editions, defaultEdition: nextDefault })
      if (ok) {
        setDefaultEdition(nextDefault)
        setStep(2)
      }
    } finally {
      setSavingEditions(false)
    }
  }

  const changeDataFolder = async () => {
    if (game.running || migrating) return
    try {
      const choice = await window.pleton.dialogs.pickDirectory(
        t('onboarding.changeFolder'),
        settings.dataRoot
      )
      const target = choice.path
      if (!target || target === settings.dataRoot) return
      setMigrating(true)
      const next = await window.pleton.settings.migrateData(target)
      setSettings(next)
      await Promise.all([refreshProfiles(), refreshJava()])
      pushToast({ kind: 'success', title: t('settings.migrationDone') })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setMigrating(false)
    }
  }

  const signIn = async () => {
    setAuthBusy(true)
    setDeviceCode(null)
    try {
      const account = await window.pleton.accounts.beginMicrosoft()
      setActiveAccount(account)
      await refreshAccounts()
      pushToast({
        kind: 'success',
        title: t('account.loginSuccess', { name: account.name })
      })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setAuthBusy(false)
      setDeviceCode(null)
    }
  }

  const cancelSignIn = async () => {
    try {
      await window.pleton.accounts.cancelMicrosoft()
    } catch {
      /* the pending sign-in handles the rejection */
    }
  }

  const addOffline = async () => {
    const name = offlineName.trim()
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) {
      pushToast({ kind: 'warning', title: t('errors.invalidUsername') })
      return
    }
    setOfflineBusy(true)
    try {
      const account = await window.pleton.accounts.addOffline(name)
      setActiveAccount(account)
      await refreshAccounts()
      setOfflineName('')
      setOfflineOpen(false)
      pushToast({ kind: 'success', title: t('account.offlineAdded') })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setOfflineBusy(false)
    }
  }

  useEffect(() => {
    if (!editions[profileEdition]) {
      setProfileEdition(editions.java ? 'java' : 'bedrock')
    }
  }, [editions, profileEdition])

  useEffect(() => {
    if (step !== 3 || profileEdition !== 'java') return
    void loadVersions()
  }, [step, profileEdition, loadVersions])

  useEffect(() => {
    if (profileEdition !== 'java') return
    if (versionId) return
    const latest = versions?.manifest.latest.release
    if (latest) setVersionId(latest)
  }, [profileEdition, versionId, versions])

  useEffect(() => {
    if (step !== 3 || profileEdition !== 'java') return
    if (loader === 'vanilla' || !versionId) {
      setLoaderVersions([])
      setLoaderError(null)
      setLoaderLoading(false)
      return
    }
    let cancelled = false
    setLoaderLoading(true)
    setLoaderError(null)
    window.pleton.versions
      .loaders(loader, versionId)
      .then((list) => {
        if (cancelled) return
        setLoaderVersions(list)
        setLoaderVersion((current) => {
          if (current && list.some((entry) => entry.version === current)) return current
          return list.find((entry) => entry.stable)?.version ?? list[0]?.version ?? ''
        })
      })
      .catch((error) => {
        if (cancelled) return
        setLoaderVersions([])
        setLoaderError(friendlyError(error, t))
      })
      .finally(() => {
        if (!cancelled) setLoaderLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [step, loader, versionId, profileEdition, t])

  const createFirstProfile = async () => {
    const name = profileName.trim()
    if (name.length < 1 || name.length > 48) {
      setProfileError(t('editor.nameError'))
      return
    }
    if (profileEdition === 'java') {
      if (!versionId) {
        setProfileError(t('editor.versionError'))
        return
      }
      if (loader !== 'vanilla' && !loaderVersion) {
        setProfileError(t('editor.loaderVersionError'))
        return
      }
    }
    setCreating(true)
    setProfileError(null)
    try {
      const input: ProfileCreateInput = {
        name,
        edition: profileEdition,
        ...(profileEdition === 'java'
          ? {
              java: {
                versionId,
                loader,
                loaderVersion: loader === 'vanilla' ? undefined : loaderVersion,
                memoryMb: settings.java.defaultMemoryMb,
                jvmArgs: settings.java.defaultJvmArgs,
                resolution: settings.java.resolution,
                javaPath: settings.java.defaultJavaPath ?? undefined
              }
            }
          : {})
      }
      const created = await window.pleton.profiles.create(input)
      await refreshProfiles()
      setCreatedProfileName(created.name)
      pushToast({
        kind: 'success',
        title: t('profiles.profileCreated'),
        message: created.name
      })
      setStep(4)
    } catch (error) {
      setProfileError(friendlyError(error, t))
    } finally {
      setCreating(false)
    }
  }

  const finish = async () => {
    setFinishing(true)
    try {
      const next = await window.pleton.settings.completeOnboarding()
      setSettings(next)
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setFinishing(false)
    }
  }

  const editionSummary =
    settings.editions.java && settings.editions.bedrock
      ? `${t('edition.javaShort')} + ${t('edition.bedrockShort')}`
      : settings.editions.java
        ? t('edition.javaShort')
        : t('edition.bedrockShort')

  return (
    <div className="onboarding">
      <aside className="onboarding-left">
        <div>
          <div className="onboarding-wordmark"><PletonMark className="onboarding-wordmark-icon" /><span>PLETON</span></div>
          <p className="onboarding-tagline">{t('onboarding.welcomeBody')}</p>
        </div>
        <div className="onboarding-features">
          <div className="onboarding-feature">
            <div className="onboarding-feature-icon">
              <ShieldCheck size={16} />
            </div>
            <div>
              <div className="onboarding-feature-title">{t('onboarding.microsoftSignIn')}</div>
              <div className="onboarding-feature-text">{t('onboarding.secureAuth')}</div>
            </div>
          </div>
          <div className="onboarding-feature">
            <div className="onboarding-feature-icon">
              <Boxes size={16} />
            </div>
            <div>
              <div className="onboarding-feature-title">{t('onboarding.javaEnabled')}</div>
              <div className="onboarding-feature-text">{t('onboarding.javaEnabledHint')}</div>
            </div>
          </div>
          <div className="onboarding-feature">
            <div className="onboarding-feature-icon">
              <Layers size={16} />
            </div>
            <div>
              <div className="onboarding-feature-title">{t('profiles.title')}</div>
              <div className="onboarding-feature-text">{t('profiles.subtitle')}</div>
            </div>
          </div>
        </div>
        <div className="hint mono">v{appVersion || '1.0.0'}</div>
      </aside>

      <div className="onboarding-right">
        <div className="onboarding-panel" key={step}>
          <div className="steps">
            {Array.from({ length: TOTAL_STEPS }, (_, index) => (
              <div
                key={index}
                className={`step-dot ${index < step ? 'done' : index === step ? 'active' : ''}`}
              />
            ))}
          </div>

          <div>
            <div className="onboarding-step-label">
              {t('onboarding.step', { current: step + 1, total: TOTAL_STEPS })}
            </div>
            <h1 className="onboarding-title">{t(titleKey)}</h1>
            <p className="onboarding-body">{t(bodyKey)}</p>
          </div>

          <div className="onboarding-content">
            {step === 0 ? (
              <div className="stack">
              <div className="field">
                <label className="label" htmlFor="onboarding-locale">
                  {t('onboarding.languageLabel')}
                </label>
                <select
                  id="onboarding-locale"
                  className="select"
                  value={settings.locale}
                  onChange={(event) =>
                    void updateSettings({ locale: event.target.value as 'es' | 'en' })
                  }
                >
                  <option value="es">Español</option>
                  <option value="en">English</option>
                </select>
              </div>
              <div className="field">
                <span className="label">{t('onboarding.themeLabel')}</span>
                <div className="theme-options">
                  {THEME_OPTIONS.map((theme) => (
                    <button
                      key={theme.id}
                      type="button"
                      className={`theme-option ${
                        settings.theme === theme.id ? 'selected' : ''
                      }`}
                      title={t(theme.descriptionKey)}
                      aria-pressed={settings.theme === theme.id}
                      onClick={() => void updateSettings({ theme: theme.id })}
                    >
                      <span
                        className="theme-swatch"
                        style={{ background: theme.gradient }}
                      />
                      <span className="theme-name">{t(theme.nameKey)}</span>
                    </button>
                  ))}
                </div>
              </div>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={settings.animations}
                  onChange={(event) =>
                    void updateSettings({ animations: event.target.checked })
                  }
                />
                {t('settings.animations')}
              </label>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="stack">
              <div className="stack" style={{ gap: 10 }}>
                <button
                  type="button"
                  className={`toggle-card ${editions.java ? 'selected' : ''}`}
                  style={{ width: '100%', textAlign: 'left' }}
                  aria-pressed={editions.java}
                  onClick={() => toggleEdition('java')}
                >
                  <div className="toggle-card-icon">
                    <Monitor size={18} />
                  </div>
                  <div className="grow">
                    <div className="toggle-card-title">{t('onboarding.javaEnabled')}</div>
                    <div className="toggle-card-text">{t('onboarding.javaEnabledHint')}</div>
                  </div>
                  {editions.java ? <Check size={16} color="var(--accent)" /> : null}
                </button>
                <button
                  type="button"
                  className={`toggle-card ${editions.bedrock ? 'selected' : ''}`}
                  style={{ width: '100%', textAlign: 'left' }}
                  aria-pressed={editions.bedrock}
                  onClick={() => toggleEdition('bedrock')}
                >
                  <div className="toggle-card-icon">
                    <Boxes size={18} />
                  </div>
                  <div className="grow">
                    <div className="toggle-card-title">{t('onboarding.bedrockEnabled')}</div>
                    <div className="toggle-card-text">
                      {t('onboarding.bedrockEnabledHint')}
                    </div>
                  </div>
                  {editions.bedrock ? <Check size={16} color="var(--accent)" /> : null}
                </button>
              </div>
              {editionsError ? <div className="notice warning">{editionsError}</div> : null}
              {editions.java && editions.bedrock ? (
                <div className="field">
                  <label className="label" htmlFor="onboarding-default-edition">
                    {t('settings.defaultEdition')}
                  </label>
                  <select
                    id="onboarding-default-edition"
                    className="select"
                    value={defaultEdition}
                    onChange={(event) => setDefaultEdition(event.target.value as Edition)}
                  >
                    {editions.java ? (
                      <option value="java">{t('edition.javaShort')}</option>
                    ) : null}
                    {editions.bedrock ? (
                      <option value="bedrock">{t('edition.bedrockShort')}</option>
                    ) : null}
                  </select>
                </div>
              ) : null}
              <div className="field">
                <span className="label">{t('onboarding.dataFolder')}</span>
                <div className="folder-box">
                  <FolderOpen size={14} />
                  <span className="mono grow truncate">{settings.dataRoot}</span>
                </div>
                <div className="row mt-6">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={migrating || game.running}
                    onClick={() => void changeDataFolder()}
                  >
                    {migrating ? <span className="spinner sm" /> : <FolderOpen size={13} />}
                    {migrating ? t('settings.migrationRunning') : t('onboarding.changeFolder')}
                  </button>
                  <span className="hint">{t('onboarding.dataFolderHint')}</span>
                </div>
              </div>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="stack">
              {microsoft && !microsoft.encryptionAvailable ? (
                <div className="notice warning">
                  <ShieldCheck size={16} />
                  <span>{t('account.encryptionWarning')}</span>
                </div>
              ) : null}

              {activeAccount ? (
                <div className="account-row active">
                  <Avatar
                    name={activeAccount.name}
                    skinUrl={activeAccount.skinUrl}
                    size={42}
                  />
                  <div className="account-row-info">
                    <div className="account-row-name">
                      {activeAccount.name}
                      <span
                        className={`badge ${
                          activeAccount.type === 'microsoft' ? 'badge-java' : 'badge-warning'
                        }`}
                      >
                        {activeAccount.type === 'microsoft'
                          ? t('account.microsoft')
                          : t('account.offline')}
                      </span>
                      {activeAccount.type === 'microsoft' ? (
                        <span
                          className={`badge ${
                            activeAccount.licensed ? 'badge-success' : 'badge-warning'
                          }`}
                        >
                          {activeAccount.licensed
                            ? t('account.licensed')
                            : t('account.unlicensed')}
                        </span>
                      ) : null}
                    </div>
                    <div className="account-row-meta">
                      {t('onboarding.accountReady', { name: activeAccount.name })}
                    </div>
                  </div>
                  <span className="badge badge-accent">
                    <Check size={11} />
                    {t('onboarding.accountReadyShort')}
                  </span>
                </div>
              ) : (
                <div className="notice accent">
                  <UserRound size={16} />
                  <span>{t('onboarding.stepAccountBody')}</span>
                </div>
              )}

              {deviceCode ? (
                <DeviceCodeCard info={deviceCode} onCancel={() => void cancelSignIn()} />
              ) : null}

              <div className="row wrap">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={authBusy || offlineBusy}
                  onClick={() => void signIn()}
                >
                  {authBusy ? <span className="spinner sm" /> : <LogIn size={15} />}
                  {authBusy ? t('onboarding.microsoftWaiting') : t('onboarding.microsoftSignIn')}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={authBusy || offlineBusy}
                  onClick={() => setOfflineOpen((open) => !open)}
                >
                  <Plus size={15} />
                  {t('onboarding.offlineTitle')}
                </button>
              </div>

              {offlineOpen ? (
                <div className="panel" style={{ padding: 14 }}>
                  <div className="field">
                    <label className="label" htmlFor="onboarding-offline-name">
                      {t('onboarding.offlineName')}
                    </label>
                    <input
                      id="onboarding-offline-name"
                      className="input"
                      value={offlineName}
                      maxLength={16}
                      placeholder={t('account.offlinePlaceholder')}
                      onChange={(event) => setOfflineName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') void addOffline()
                      }}
                    />
                    <span className="hint">{t('onboarding.offlineBody')}</span>
                  </div>
                  <div className="row mt-10" style={{ justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={offlineBusy}
                      onClick={() => setOfflineOpen(false)}
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={offlineBusy || !offlineName.trim()}
                      onClick={() => void addOffline()}
                    >
                      {offlineBusy ? <span className="spinner sm" /> : null}
                      {t('onboarding.createOffline')}
                    </button>
                  </div>
                </div>
              ) : null}

              <p className="hint">{t('onboarding.secureAuth')}</p>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="stack">
              {settings.editions.java && settings.editions.bedrock ? (
                <div className="field">
                  <span className="label">{t('onboarding.firstProfileEdition')}</span>
                  <div className="field-row">
                    <button
                      type="button"
                      className={`toggle-card ${
                        profileEdition === 'java' ? 'selected' : ''
                      }`}
                      onClick={() => setProfileEdition('java')}
                    >
                      <div className="toggle-card-icon">
                        <Monitor size={17} />
                      </div>
                      <div style={{ textAlign: 'left' }}>
                        <div className="toggle-card-title">{t('edition.javaShort')}</div>
                        <div className="toggle-card-text">{t('editor.javaHint')}</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      className={`toggle-card ${
                        profileEdition === 'bedrock' ? 'selected' : ''
                      }`}
                      onClick={() => setProfileEdition('bedrock')}
                    >
                      <div className="toggle-card-icon">
                        <Boxes size={17} />
                      </div>
                      <div style={{ textAlign: 'left' }}>
                        <div className="toggle-card-title">{t('edition.bedrockShort')}</div>
                        <div className="toggle-card-text">{t('editor.bedrockHint')}</div>
                      </div>
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="field">
                <label className="label" htmlFor="onboarding-profile-name">
                  {t('onboarding.profileName')}
                </label>
                <input
                  id="onboarding-profile-name"
                  className="input"
                  value={profileName}
                  maxLength={48}
                  placeholder={t('onboarding.profileNamePlaceholder')}
                  onChange={(event) => setProfileName(event.target.value)}
                />
              </div>

              {profileEdition === 'java' ? (
                <>
                  <div className="field">
                    <span className="label">{t('onboarding.minecraftVersion')}</span>
                    <VersionPicker
                      versions={versions?.manifest.versions ?? []}
                      value={versionId}
                      onChange={setVersionId}
                      loading={versionsLoading && !versions}
                      error={versionsError}
                      placeholder={t('versions.selectVersion')}
                    />
                    {versionsError ? (
                      <div className="row mt-6">
                        <span className="hint">{t('onboarding.versionsFailed')}</span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => void loadVersions(true)}
                        >
                          {t('common.retry')}
                        </button>
                      </div>
                    ) : null}
                  </div>
                  <div className="field-row">
                    <div className="field">
                      <label className="label" htmlFor="onboarding-loader">
                        {t('onboarding.chooseLoader')}
                      </label>
                      <select
                        id="onboarding-loader"
                        className="select"
                        value={loader}
                        onChange={(event) => {
                          setLoader(event.target.value as LoaderKind)
                          setLoaderVersion('')
                        }}
                      >
                        {LOADERS.map((entry) => (
                          <option key={entry.id} value={entry.id}>
                            {entry.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="onboarding-loader-version">
                        {t('editor.loaderVersion')}
                      </label>
                      {loader === 'vanilla' ? (
                        <input className="input" value="—" readOnly disabled />
                      ) : loaderLoading ? (
                        <div className="input row" style={{ justifyContent: 'flex-start' }}>
                          <span className="spinner sm" />
                          <span className="hint">{t('common.loading')}</span>
                        </div>
                      ) : (
                        <select
                          id="onboarding-loader-version"
                          className="select"
                          value={loaderVersion}
                          disabled={loaderVersions.length === 0}
                          onChange={(event) => setLoaderVersion(event.target.value)}
                        >
                          {loaderVersions.length === 0 ? (
                            <option value="">—</option>
                          ) : (
                            loaderVersions.map((entry) => (
                              <option key={entry.version} value={entry.version}>
                                {entry.label ?? entry.version}
                              </option>
                            ))
                          )}
                        </select>
                      )}
                      {loaderError ? <span className="error-text">{loaderError}</span> : null}
                    </div>
                  </div>
                </>
              ) : (
                <div className="notice accent">
                  <Sparkles size={16} />
                  <span>{t('profiles.bedrockNote')}</span>
                </div>
              )}

              {profileError ? <div className="notice danger">{profileError}</div> : null}
              <p className="hint">{t('onboarding.profileOptional')}</p>
            </div>
          ) : null}

          {step === 4 ? (
            <div className="stack">
              <div className="step-summary">
                <div className="step-summary-row">
                  <span className="step-summary-label">{t('common.editions')}</span>
                  <span>{editionSummary}</span>
                </div>
                <div className="step-summary-row">
                  <span className="step-summary-label">{t('common.account')}</span>
                  <span>{activeAccount?.name ?? t('onboarding.noAccountYet')}</span>
                </div>
                <div className="step-summary-row">
                  <span className="step-summary-label">{t('profiles.title')}</span>
                  <span>
                    {createdProfileName
                      ? t('onboarding.profileReady', { name: createdProfileName })
                      : t('onboarding.createLater')}
                  </span>
                </div>
                <div className="step-summary-row">
                  <span className="step-summary-label">{t('onboarding.dataFolder')}</span>
                  <span className="mono small" style={{ textAlign: 'right', wordBreak: 'break-all' }}>
                    {settings.dataRoot}
                  </span>
                </div>
              </div>
              <div className="notice accent">
                <Sparkles size={16} />
                <span>{t('onboarding.finishHint')}</span>
              </div>
            </div>
          ) : null}
          </div>

          <div className="onboarding-actions">
            {step > 0 && step < 4 ? (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setStep((current) => Math.max(0, current - 1))}
              >
                {t('onboarding.back')}
              </button>
            ) : null}
            <div className="row right">
              {step === 0 ? (
                <button type="button" className="btn btn-primary" onClick={() => setStep(1)}>
                  {t('onboarding.next')}
                </button>
              ) : null}
              {step === 1 ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={savingEditions || migrating}
                  onClick={() => void saveEditions()}
                >
                  {savingEditions ? <span className="spinner sm" /> : null}
                  {t('onboarding.next')}
                </button>
              ) : null}
              {step === 2 ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={authBusy}
                  onClick={() => setStep(3)}
                >
                  {activeAccount ? t('onboarding.next') : t('onboarding.skipAccount')}
                </button>
              ) : null}
              {step === 3 ? (
                <>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={creating}
                    onClick={() => setStep(4)}
                  >
                    {t('onboarding.createLater')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={creating}
                    onClick={() => void createFirstProfile()}
                  >
                    {creating ? <span className="spinner sm" /> : null}
                    {t('onboarding.createProfile')}
                  </button>
                </>
              ) : null}
              {step === 4 ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={finishing}
                  onClick={() => void finish()}
                >
                  {finishing ? <span className="spinner sm" /> : null}
                  {finishing ? t('onboarding.completing') : t('onboarding.finish')}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
