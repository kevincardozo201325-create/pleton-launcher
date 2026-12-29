import { useEffect, useMemo, useRef, useState } from 'react'
import { ImagePlus, Monitor, Settings2, X } from 'lucide-react'
import type {
  Edition,
  JavaVersionInfo,
  LoaderKind,
  LoaderVersionInfo,
  Profile
} from '@shared/types'
import { LOADERS, MAX_MEMORY_MB, MIN_MEMORY_MB } from '@shared/catalog'
import { useApp } from '../store/app'
import { useSettings, useJavaEnvironment } from '../lib/hooks'
import { useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { VersionPicker } from './VersionPicker'
import { Select } from './Select'

interface ProfileEditorProps {
  profileId?: string
  edition?: Edition
  initialVersionId?: string
}

function initialEdition(settingsDefault: Edition, requested: Edition | undefined, enabled: { java: boolean; bedrock: boolean }): Edition {
  if (requested && enabled[requested]) return requested
  if (enabled[settingsDefault]) return settingsDefault
  return enabled.java ? 'java' : 'bedrock'
}

export function ProfileEditor({ profileId, edition, initialVersionId }: ProfileEditorProps) {
  const t = useT()
  const settings = useSettings()
  const javaEnvironment = useJavaEnvironment()
  const profiles = useApp((state) => state.profiles)
  const versions = useApp((state) => state.versions)
  const versionsLoading = useApp((state) => state.versionsLoading)
  const versionsError = useApp((state) => state.versionsError)
  const loadVersions = useApp((state) => state.loadVersions)
  const refreshProfiles = useApp((state) => state.refreshProfiles)
  const closeModal = useApp((state) => state.closeModal)
  const pushToast = useApp((state) => state.pushToast)

  const profile = useMemo(
    () => (profileId ? profiles.find((entry) => entry.id === profileId) ?? null : null),
    [profileId, profiles]
  )
  const editing = Boolean(profileId && profile)
  const lockedEdition = editing ? profile?.edition ?? null : null

  const [name, setName] = useState(profile?.name ?? '')
  const [iconDataUrl, setIconDataUrl] = useState<string | null>(profile?.iconSource === 'mod' ? null : profile?.icon ?? null)
  const [profileEdition, setProfileEdition] = useState<Edition>(
    lockedEdition ?? initialEdition(settings.defaultEdition, edition, settings.editions)
  )
  const [versionId, setVersionId] = useState(
    profile?.java?.versionId ?? initialVersionId ?? ''
  )
  const [loader, setLoader] = useState<LoaderKind>(profile?.java?.loader ?? 'vanilla')
  const [loaderVersion, setLoaderVersion] = useState(profile?.java?.loaderVersion ?? '')
  const [loaderVersions, setLoaderVersions] = useState<LoaderVersionInfo[]>([])
  const [loaderLoading, setLoaderLoading] = useState(false)
  const [loaderError, setLoaderError] = useState<string | null>(null)
  const [supportedIds, setSupportedIds] = useState<Set<string> | null>(null)
  const [supportLoading, setSupportLoading] = useState(false)
  const [memoryMb, setMemoryMb] = useState(
    profile?.java?.memoryMb ?? settings.java.defaultMemoryMb
  )
  const [memoryManual, setMemoryManual] = useState(profile?.java?.memoryManual === true)
  const [jvmArgs, setJvmArgs] = useState(profile?.java?.jvmArgs ?? settings.java.defaultJvmArgs)
  const [width, setWidth] = useState(
    profile?.java?.resolution?.width ?? settings.java.resolution.width
  )
  const [height, setHeight] = useState(
    profile?.java?.resolution?.height ?? settings.java.resolution.height
  )
  const [fullscreen, setFullscreen] = useState(
    profile?.java?.resolution?.fullscreen ?? settings.java.resolution.fullscreen
  )
  const [javaPath, setJavaPath] = useState(profile?.java?.javaPath ?? '')
  const [advanced, setAdvanced] = useState(editing)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const iconInput = useRef<HTMLInputElement | null>(null)

  const showSnapshots = settings.java.showSnapshots
  const javaVersions: JavaVersionInfo[] = (versions?.manifest.versions ?? []).filter(
    (version) => showSnapshots || version.type !== 'snapshot'
  )

  useEffect(() => {
    if (profileEdition !== 'java') return
    void loadVersions()
  }, [loadVersions, profileEdition])

  useEffect(() => {
    if (profileEdition !== 'java' || loader === 'vanilla') {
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
  }, [loader, profileEdition])

  useEffect(() => {
    if (profileEdition !== 'java') return
    if (loader !== 'vanilla' && supportedIds) {
      if (versionId && supportedIds.has(versionId)) return
      const manifest = (versions?.manifest.versions ?? []).filter(
        (entry) => showSnapshots || entry.type !== 'snapshot'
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
  }, [profileEdition, versionId, versions, loader, supportedIds, showSnapshots])

  useEffect(() => {
    if (profileEdition !== 'java') return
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
  }, [loader, versionId, profileEdition, t])

  const pickerVersions =
    loader === 'vanilla' || !supportedIds
      ? javaVersions
      : javaVersions.filter((version) => supportedIds.has(version.id))

  const maxMemory = Math.max(
    MIN_MEMORY_MB,
    Math.min(
      MAX_MEMORY_MB,
      Math.round(
        Math.max(javaEnvironment?.totalMemoryMb ?? 8192, settings.java.defaultMemoryMb + 1024) / 512
      ) * 512
    )
  )

  const pickIcon = () => iconInput.current?.click()

  const onIconChosen = (file: File | undefined) => {
    if (!file) return
    if (file.size > 2 * 1024 * 1024) {
      pushToast({ kind: 'warning', title: t('editor.iconHint') })
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') setIconDataUrl(reader.result)
    }
    reader.readAsDataURL(file)
  }

  const chooseJava = async () => {
    const choice = await window.pleton.dialogs.pickFiles(t('editor.chooseJava'), [
      { name: t('editor.fileFilter'), extensions: ['exe'] },
      { name: t('common.all'), extensions: ['*'] }
    ])
    const selected = choice.paths[0]
    if (selected) setJavaPath(selected)
  }

  const submit = async () => {
    const trimmed = name.trim()
    if (trimmed.length < 1 || trimmed.length > 48) {
      setFormError(t('editor.nameError'))
      return
    }
    if (profileEdition === 'java') {
      if (!versionId) {
        setFormError(t('editor.versionError'))
        return
      }
      if (loader !== 'vanilla' && !loaderVersion) {
        setFormError(t('editor.loaderVersionError'))
        return
      }
      if (memoryMb < MIN_MEMORY_MB || memoryMb > MAX_MEMORY_MB) {
        setFormError(t('editor.memoryHint'))
        return
      }
    }
    setBusy(true)
    setFormError(null)
    try {
      if (editing && profile) {
        const updated = await window.pleton.profiles.update(profile.id, {
          name: trimmed,
          iconDataUrl,
          ...(profile.edition === 'java'
            ? {
                java: {
                  versionId,
                  loader,
                  loaderVersion: loader === 'vanilla' ? undefined : loaderVersion,
                  memoryMb,
                  memoryManual,
                  jvmArgs,
                  resolution: { width, height, fullscreen },
                  javaPath: javaPath || undefined
                }
              }
            : {})
        })
        pushToast({ kind: 'success', title: t('profiles.profileUpdated'), message: updated.name })
      } else {
        const input = {
          name: trimmed,
          edition: profileEdition,
          iconDataUrl,
          ...(profileEdition === 'java'
            ? {
                java: {
                  versionId,
                  loader,
                  loaderVersion: loader === 'vanilla' ? undefined : loaderVersion,
                  memoryMb,
                  memoryManual,
                  jvmArgs,
                  resolution: { width, height, fullscreen },
                  javaPath: javaPath || undefined
                }
              }
            : {})
        }
        const created: Profile = await window.pleton.profiles.create(input)
        pushToast({ kind: 'success', title: t('profiles.profileCreated'), message: created.name })
      }
      await refreshProfiles()
      closeModal()
    } catch (error) {
      setFormError(friendlyError(error, t))
    } finally {
      setBusy(false)
    }
  }

  if (profileId && !profile) {
    return (
      <div className="stack">
        <div className="notice danger">{t('errors.unknown')}</div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-secondary" onClick={closeModal}>
            {t('common.close')}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="stack">
      <div className="field">
        <label className="label" htmlFor="profile-name">
          {t('editor.name')}
        </label>
        <input
          id="profile-name"
          className="input"
          value={name}
          maxLength={48}
          placeholder={t('editor.namePlaceholder')}
          autoFocus
          onChange={(event) => setName(event.target.value)}
        />
      </div>

      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="profile-icon" style={{ width: 72, height: 72 }}>
          {iconDataUrl ? (
            <img
              src={iconDataUrl}
              alt=""
              style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 17 }}
            />
          ) : (
            name.trim().slice(0, 1).toUpperCase() || '?'
          )}
        </div>
        <div className="col" style={{ gap: 7, flex: 1 }}>
          <div className="label">{t('editor.icon')}</div>
          <div className="row wrap">
            <button type="button" className="btn btn-secondary btn-sm" onClick={pickIcon}>
              <ImagePlus size={14} />
              {t('editor.chooseIcon')}
            </button>
            {iconDataUrl ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setIconDataUrl(null)}
              >
                <X size={13} />
                {t('editor.removeIcon')}
              </button>
            ) : null}
          </div>
          <span className="hint">{t('editor.iconHint')}</span>
        </div>
        <input
          ref={iconInput}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={(event) => {
            onIconChosen(event.target.files?.[0])
            event.target.value = ''
          }}
        />
      </div>

      {!editing ? (
        <div className="field">
          <span className="label">{t('editor.profileType')}</span>
          <div className="field-row">
            {settings.editions.java ? (
              <button
                type="button"
                className={`toggle-card ${profileEdition === 'java' ? 'selected' : ''}`}
                onClick={() => setProfileEdition('java')}
              >
                <div style={{ textAlign: 'left' }}>
                  <div className="toggle-card-title">{t('edition.javaShort')}</div>
                  <div className="toggle-card-text">{t('editor.javaHint')}</div>
                </div>
              </button>
            ) : null}
            {settings.editions.bedrock ? (
              <button
                type="button"
                className={`toggle-card ${profileEdition === 'bedrock' ? 'selected' : ''}`}
                onClick={() => setProfileEdition('bedrock')}
              >
                <div style={{ textAlign: 'left' }}>
                  <div className="toggle-card-title">{t('edition.bedrockShort')}</div>
                  <div className="toggle-card-text">{t('editor.bedrockHint')}</div>
                </div>
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="row">
          <span className="badge badge-java">
            {profile?.edition === 'bedrock' ? t('edition.bedrock') : t('edition.java')}
          </span>
          <span className="hint">{t('editor.editionLocked')}</span>
        </div>
      )}

      {profileEdition === 'java' ? (
        <>
          <div className="field">
            <label className="label" htmlFor="profile-loader">
              {t('editor.loader')}
            </label>
            <Select
              id="profile-loader"
              className="select"
              value={loader}
              onChange={(value) => {
                setLoader(value as LoaderKind)
                setLoaderVersion('')
              }}
            >
              {LOADERS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="field">
            <span className="label">{t('editor.minecraftVersion')}</span>
            <VersionPicker
              versions={pickerVersions}
              value={versionId}
              onChange={setVersionId}
              loading={(versionsLoading && javaVersions.length === 0) || (loader !== 'vanilla' && supportLoading)}
              error={versionsError}
            />
          </div>

          <div className="field">
            <label className="label" htmlFor="profile-loader-version">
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
                id="profile-loader-version"
                className="select"
                value={loaderVersion}
                onChange={(value) => setLoaderVersion(value)}
                disabled={loaderVersions.length === 0}
              >
                {loaderVersions.length === 0 ? <option value="">{t('common.noResults')}</option> : null}
                {loaderVersions.map((entry) => (
                  <option key={entry.version} value={entry.version}>
                    {entry.version}{entry.stable ? ' (stable)' : ''}
                  </option>
                ))}
              </Select>
            )}
          </div>

          {loaderError ? <div className="notice warning">{loaderError}</div> : null}

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => setAdvanced((value) => !value)}
          >
            <Settings2 size={14} />
            {advanced ? t('editor.basic') : t('editor.advanced')}
          </button>

          {advanced ? (
            <div className="stack" style={{ gap: 14 }}>
              <div className="field">
                <div className="split">
                  <span className="label">{t('editor.memory')}</span>
                  <span className="badge badge-accent">{memoryManual || profile?.java ? `${memoryMb} MB` : t('editor.memoryAuto')}</span>
                </div>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={!memoryManual}
                    onChange={(event) => setMemoryManual(!event.target.checked)}
                  />
                  {t('editor.memoryAuto')}
                </label>
                <input
                  className="range"
                  disabled={!memoryManual}
                  type="range"
                  min={MIN_MEMORY_MB}
                  max={maxMemory}
                  step={512}
                  value={Math.min(Math.max(memoryMb, MIN_MEMORY_MB), maxMemory)}
                  onChange={(event) => setMemoryMb(Number(event.target.value))}
                />
                <span className="hint">
                  {memoryManual
                    ? t('editor.memoryHint', { recommended: javaEnvironment?.recommendedMemoryMb ?? 4096 })
                    : t('editor.memoryAutoHint')}
                </span>
              </div>

              <div className="field">
                <label className="label" htmlFor="profile-jvm">
                  {t('editor.jvmArgs')}
                </label>
                <textarea
                  id="profile-jvm"
                  className="textarea"
                  value={jvmArgs}
                  spellCheck={false}
                  onChange={(event) => setJvmArgs(event.target.value)}
                />
                <span className="hint">{t('editor.jvmArgsHint')}</span>
              </div>

              <div className="field">
                <span className="label">{t('editor.resolution')}</span>
                <div className="row wrap">
                  <input
                    className="input"
                    style={{ width: 100 }}
                    type="number"
                    min={320}
                    max={7680}
                    value={width}
                    onChange={(event) => setWidth(Number(event.target.value))}
                    aria-label={t('editor.width')}
                  />
                  <span className="faint">×</span>
                  <input
                    className="input"
                    style={{ width: 100 }}
                    type="number"
                    min={240}
                    max={4320}
                    value={height}
                    onChange={(event) => setHeight(Number(event.target.value))}
                    aria-label={t('editor.height')}
                  />
                  <label className="checkbox" style={{ marginLeft: 6 }}>
                    <input
                      type="checkbox"
                      checked={fullscreen}
                      onChange={(event) => setFullscreen(event.target.checked)}
                    />
                    {t('editor.fullscreen')}
                  </label>
                </div>
              </div>

              <div className="field">
                <span className="label">{t('editor.javaPath')}</span>
                <div className="row">
                  <input
                    className="input mono"
                    value={javaPath}
                    placeholder={t('editor.autoJava')}
                    onChange={(event) => setJavaPath(event.target.value)}
                  />
                  <button type="button" className="btn btn-secondary" onClick={() => void chooseJava()}>
                    {t('common.choose')}
                  </button>
                  {javaPath ? (
                    <button
                      type="button"
                      className="icon-btn"
                      title={t('common.clear')}
                      onClick={() => setJavaPath('')}
                    >
                      <X size={15} />
                    </button>
                  ) : null}
                </div>
                <span className="hint">{t('editor.javaPathHint')}</span>
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <div className="notice accent">
          <Monitor size={16} />
          <span>{t('profiles.bedrockNote')}</span>
        </div>
      )}

      {formError ? <div className="notice danger">{formError}</div> : null}

      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
        <button type="button" className="btn btn-ghost" onClick={closeModal} disabled={busy}>
          {t('common.cancel')}
        </button>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void submit()}>
          {busy
            ? t('common.saving')
            : editing
              ? t('editor.saveChanges')
              : t('editor.create')}
        </button>
      </div>
    </div>
  )
}
