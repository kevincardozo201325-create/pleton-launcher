import { useEffect, useState } from 'react'
import {
  Check,
  FolderOpen,
  KeyRound,
  LogIn,
  Plus,
  ShieldCheck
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
import { Avatar } from '../components/Avatar'
import { DeviceCodeCard } from '../components/DeviceCodeCard'
import { VersionPicker } from '../components/VersionPicker'
import { PletonMark } from '../components/PletonMark'
import { VoxelScene } from '../components/VoxelScene'
import { Select } from '../components/Select'
import { boostInstance } from '../lib/boost'

const TOTAL_STEPS = 2

const STEP_KEYS = [
  ['onboarding.stepAccount', 'onboarding.stepAccountBody'],
  ['onboarding.stepProfile', 'onboarding.stepProfileBody']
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
  const versions = useApp((state) => state.versions)
  const versionsLoading = useApp((state) => state.versionsLoading)
  const versionsError = useApp((state) => state.versionsError)
  const loadVersions = useApp((state) => state.loadVersions)
  const pushToast = useApp((state) => state.pushToast)

  const [step, setStep] = useState(0)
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
  const [supportedIds, setSupportedIds] = useState<Set<string> | null>(null)
  const [supportLoading, setSupportLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [boost, setBoost] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)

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
    if (step !== 1 || profileEdition !== 'java') return
    void loadVersions()
  }, [step, profileEdition, loadVersions])

  useEffect(() => {
    if (step !== 1 || profileEdition !== 'java' || loader === 'vanilla') {
      setSupportedIds(null)
      setSupportLoading(false)
      return
    }
    let cancelled = false
    setSupportedIds(null)
    setSupportLoading(true)
    window.pleton.versions
      .loaderGames(loader)
      .then((ids) => {
        if (!cancelled) setSupportedIds(new Set(ids))
      })
      .catch(() => {
        if (!cancelled) setSupportedIds(null)
      })
      .finally(() => {
        if (!cancelled) setSupportLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [step, loader, profileEdition])

  useEffect(() => {
    if (profileEdition !== 'java') return
    if (loader !== 'vanilla' && supportedIds) {
      if (versionId && supportedIds.has(versionId)) return
      const manifest = (versions?.manifest.versions ?? []).filter(
        (entry) => settings.java.showSnapshots || entry.type !== 'snapshot'
      )
      const next =
        manifest.find((entry) => entry.type === 'release' && supportedIds.has(entry.id)) ??
        manifest.find((entry) => supportedIds.has(entry.id))
      if (next) setVersionId(next.id)
      return
    }
    if (versionId) return
    const latest = versions?.manifest.latest.release
    if (latest) setVersionId(latest)
  }, [profileEdition, versionId, versions, loader, supportedIds, settings.java.showSnapshots])

  useEffect(() => {
    if (step !== 1 || profileEdition !== 'java') return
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
      pushToast({
        kind: 'success',
        title: t('profiles.profileCreated'),
        message: created.name
      })
      // The mods download in the background and show up in Downloads.
      if (boost && created.edition === 'java') {
        void boostInstance(created.id).then(({ installed }) => {
          if (installed) pushToast({ kind: 'success', title: t('boost.done', { count: installed }) })
        }).catch(() => pushToast({ kind: 'error', title: t('boost.failed') }))
      }
      await finish()
    } catch (error) {
      setProfileError(friendlyError(error, t))
    } finally {
      setCreating(false)
    }
  }

  const finish = async () => {
    try {
      const next = await window.pleton.settings.completeOnboarding()
      setSettings(next)
      return true
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
      return false
    }
  }

  const useCode = async () => {
    if (await finish()) useApp.getState().openModal({ type: 'code' })
  }

  const importExisting = async () => {
    if (await finish()) useApp.getState().navigate({ page: 'profiles' })
  }

  return (
    <div className="onboarding">
      <aside className="onboarding-left">
        <div className="onboarding-wordmark"><PletonMark className="onboarding-wordmark-icon" /><span>PLETON</span></div>
        <ol className="onboarding-steps" aria-label={t('onboarding.step', { current: step + 1, total: TOTAL_STEPS })}>
          {STEP_KEYS.map(([key], index) => (
            <li
              key={key}
              className={index < step ? 'done' : index === step ? 'active' : undefined}
              aria-current={index === step ? 'step' : undefined}
            >
              {t(key)}
            </li>
          ))}
        </ol>
        <div className="onboarding-scene"><VoxelScene /></div>
      </aside>

      <div className="onboarding-right">
        <div className="onboarding-panel" key={step}>
          <div>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="onboarding-step-label">
                {t('onboarding.step', { current: step + 1, total: TOTAL_STEPS })}
              </div>
              <Select className="select select-sm onboarding-language" aria-label={t('onboarding.languageLabel')} value={settings.locale}
                onChange={(value) => void updateSettings({ locale: value as 'es' | 'en' })}>
                <option value="es">Español</option>
                <option value="en">English</option>
              </Select>
            </div>
            <h1 className="onboarding-title">{t(titleKey)}</h1>
            <p className="onboarding-body">{t(bodyKey)}</p>
          </div>

          <div className="onboarding-content">
          {step === 0 ? (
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
                          activeAccount.type === 'microsoft' ? '' : 'badge-warning'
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
              ) : null}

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

          {step === 1 ? (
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
                      versions={(versions?.manifest.versions ?? []).filter(
                        (version) =>
                          (settings.java.showSnapshots || version.type !== 'snapshot') &&
                          (loader === 'vanilla' || !supportedIds || supportedIds.has(version.id))
                      )}
                      value={versionId}
                      onChange={setVersionId}
                      loading={(versionsLoading && !versions) || (loader !== 'vanilla' && supportLoading)}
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
                      <Select
                        id="onboarding-loader"
                        className="select"
                        value={loader}
                        onChange={(value) => {
                          setLoader(value as LoaderKind)
                          if (value !== 'fabric') setBoost(false)
                          setLoaderVersion('')
                        }}
                      >
                        {LOADERS.map((entry) => (
                          <option key={entry.id} value={entry.id}>
                            {entry.label}
                          </option>
                        ))}
                      </Select>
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
                        <Select
                          id="onboarding-loader-version"
                          className="select"
                          value={loaderVersion}
                          disabled={loaderVersions.length === 0}
                          onChange={(value) => setLoaderVersion(value)}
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
                        </Select>
                      )}
                      {loaderError ? <span className="error-text">{loaderError}</span> : null}
                    </div>
                  </div>
                </>
              ) : (
                <div className="notice accent">
                  <span>{t('profiles.bedrockNote')}</span>
                </div>
              )}

              {profileError ? <div className="notice danger">{profileError}</div> : null}
              {profileEdition === 'java' ? (
                <label className="checkbox">
                  <input type="checkbox" checked={boost} onChange={(event) => {
                    setBoost(event.target.checked)
                    if (event.target.checked && loader !== 'fabric') {
                      setLoader('fabric')
                      setLoaderVersion('')
                    }
                  }} />
                  {t('onboarding.boost')}
                </label>
              ) : null}
              <div className="onboarding-links">
                {settings.editions.java ? (
                  <button type="button" className="btn btn-ghost btn-sm" disabled={creating} onClick={() => void useCode()}>
                    <KeyRound size={15} />{t('home.useCode')}
                  </button>
                ) : null}
                <button type="button" className="btn btn-ghost btn-sm" disabled={creating} onClick={() => void importExisting()}>
                  <FolderOpen size={15} />{t('onboarding.importExisting')}
                </button>
              </div>
            </div>
          ) : null}

          </div>

          <div className="onboarding-actions">
            {step === 1 ? (
              <button type="button" className="btn btn-ghost" onClick={() => setStep(0)}>
                {t('onboarding.back')}
              </button>
            ) : null}
            <div className="row right">
              {step === 0 ? (
                <button type="button" className="btn btn-primary" disabled={authBusy} onClick={() => setStep(1)}>
                  {activeAccount ? t('onboarding.next') : t('onboarding.skipAccount')}
                </button>
              ) : (
                <>
                  <button type="button" className="btn btn-ghost" disabled={creating} onClick={() => void finish()}>
                    {t('onboarding.createLater')}
                  </button>
                  <button type="button" className="btn btn-primary" disabled={creating} onClick={() => void createFirstProfile()}>
                    {creating ? <span className="spinner sm" /> : null}
                    {t('onboarding.createProfile')}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
