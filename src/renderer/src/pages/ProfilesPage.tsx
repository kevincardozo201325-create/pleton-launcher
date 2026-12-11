import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Box,
  Boxes,
  ChevronLeft,
  Copy,
  FolderOpen,
  Layers,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Star,
  Store,
  Trash2,
  Upload
} from 'lucide-react'
import type { Edition, ExternalLauncher, ExternalLauncherId, Profile, ProfileInstallState } from '@shared/types'
import { useApp } from '../store/app'
import { useSettings } from '../lib/hooks'
import { useLocale, useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { formatPlaytime, timeAgo } from '../lib/format'
import { EmptyState } from '../components/EmptyState'
import { loaderShortLabel } from '../lib/content'

function ProfileIcon({ profile }: { profile: Profile }) {
  if (profile.icon) {
    return <img className="profile-icon" src={profile.icon} alt="" />
  }
  return <div className="profile-icon">{profile.name.slice(0, 1).toUpperCase()}</div>
}

function ProfileStatus({
  profile,
  revision
}: {
  profile: Profile
  revision: number
}) {
  const t = useT()
  const bedrock = useApp((state) => state.bedrock)
  const [state, setState] = useState<ProfileInstallState | null>(null)
  const [loading, setLoading] = useState(profile.edition === 'java')

  useEffect(() => {
    if (profile.edition !== 'java') {
      setState(null)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    window.pleton.profiles
      .status(profile.id)
      .then((result) => {
        if (!cancelled) setState(result)
      })
      .catch(() => {
        if (!cancelled) setState(null)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [profile.id, profile.edition, profile.updatedAt, revision])

  if (profile.edition === 'bedrock') {
    return bedrock?.installed ? (
      <span className="badge badge-success">{t('profiles.readyToPlay')}</span>
    ) : (
      <span className="badge badge-warning">{t('library.bedrockNotInstalled')}</span>
    )
  }

  if (loading && !state) {
    return (
      <span className="badge">
        <span className="spinner sm" style={{ width: 10, height: 10 }} />
        {t('common.loading')}
      </span>
    )
  }

  if (!state) {
    return <span className="badge">{t('profiles.notPrepared')}</span>
  }

  return state.ready ? (
    <span className="badge badge-success">{t('profiles.readyToPlay')}</span>
  ) : (
    <span
      className="badge badge-warning"
      title={state.missing.join(', ')}
    >
      {t('profiles.notPrepared')}
    </span>
  )
}

export function ProfilesPage() {
  const t = useT()
  const locale = useLocale()
  const settings = useSettings()
  const profiles = useApp((state) => state.profiles)
  const game = useApp((state) => state.game)
  const bedrock = useApp((state) => state.bedrock)
  const refreshProfiles = useApp((state) => state.refreshProfiles)
  const refreshSettings = useApp((state) => state.refreshSettings)
  const refreshBedrock = useApp((state) => state.refreshBedrock)
  const afterModpackInstalled = useApp((state) => state.afterModpackInstalled)
  const openModal = useApp((state) => state.openModal)
  const navigate = useApp((state) => state.navigate)
  const pushToast = useApp((state) => state.pushToast)

  const [filter, setFilter] = useState<'all' | Edition>('all')
  const [preparingId, setPreparingId] = useState<string | null>(null)
  const [launchingId, setLaunchingId] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [importDialog, setImportDialog] = useState(false)
  const [importStep, setImportStep] = useState<'choice' | 'launchers' | 'instances'>('choice')
  const [externalLaunchers, setExternalLaunchers] = useState<ExternalLauncher[]>([])
  const [selectedLauncher, setSelectedLauncher] = useState<ExternalLauncherId | null>(null)
  const [externalInstances, setExternalInstances] = useState<ExternalLauncher['instances']>([])
  const [loadingExternal, setLoadingExternal] = useState(false)
  const [statusRevision, setStatusRevision] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    void refreshBedrock()
  }, [refreshBedrock])

  useEffect(() => {
    if (filter !== 'all' && !settings.editions[filter]) setFilter('all')
  }, [filter, settings.editions])

  useEffect(() => {
    if (!profiles.some((profile) => profile.id === settings.defaultProfileId)) return
    setStatusRevision((value) => value + 1)
  }, [profiles, settings.defaultProfileId])

  const visible = useMemo(
    () => (filter === 'all' ? profiles : profiles.filter((profile) => profile.edition === filter)),
    [profiles, filter]
  )

  const launch = async (profile: Profile) => {
    if (game.running || launchingId) return
    if (profile.edition === 'bedrock' && !bedrock?.installed) {
      await window.pleton.bedrock.openStore()
      return
    }
    setLaunchingId(profile.id)
    try {
      if (profile.edition === 'bedrock') await window.pleton.game.launchBedrock()
      else await window.pleton.game.launchJava(profile.id)
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setLaunchingId(null)
    }
  }

  const prepare = async (profile: Profile) => {
    if (preparingId) return
    setPreparingId(profile.id)
    try {
      const state = await window.pleton.profiles.prepare(profile.id)
      setStatusRevision((value) => value + 1)
      await refreshProfiles()
      pushToast({
        kind: state.ready ? 'success' : 'warning',
        title: state.ready ? t('profiles.prepared') : t('profiles.notPrepared'),
        message: state.missing.length ? state.missing.join(', ') : undefined
      })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setPreparingId(null)
    }
  }

  const duplicate = async (profile: Profile) => {
    setBusyId(profile.id)
    try {
      await window.pleton.profiles.duplicate(profile.id)
      await refreshProfiles()
      pushToast({ kind: 'success', title: t('profiles.profileDuplicated'), message: profile.name })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setBusyId(null)
    }
  }

  const remove = (profile: Profile) => {
    openModal({
      type: 'confirm',
      title: t('profiles.deleteTitle'),
      body: t('profiles.deleteBody', { name: profile.name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: async () => {
        await window.pleton.profiles.remove(profile.id)
        await refreshProfiles()
        await refreshSettings()
        pushToast({ kind: 'success', title: t('profiles.profileDeleted'), message: profile.name })
      }
    })
  }

  const setDefault = async (profile: Profile) => {
    setBusyId(profile.id)
    try {
      await window.pleton.profiles.setDefault(profile.id)
      await refreshSettings()
      pushToast({ kind: 'success', title: t('profiles.defaultSet'), message: profile.name })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setBusyId(null)
    }
  }

  const importModpack = async () => {
    if (importing) return
    setImporting(true)
    try {
      const result = await window.pleton.profiles.importModpack()
      if (!result) return
      await afterModpackInstalled(result)
      pushToast({
        kind: 'success',
        title: t('profiles.importedModpack'),
        message: t('install.modpackSuccessBody', { name: result.profileName })
      })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setImporting(false)
    }
  }

  const importLauncherInstance = async (sourcePath?: string) => {
    if (importing) return
    setImporting(true)
    try {
      const path = sourcePath ?? (await window.pleton.dialogs.pickDirectory(t('profiles.chooseInstanceFolder'))).path
      if (!path) return
      const result = await window.pleton.profiles.importFolder(path)
      await refreshProfiles()
      pushToast({ kind: 'success', title: t('profiles.instanceImported'), message: result.profileName })
      setImportDialog(false)
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setImporting(false)
    }
  }

  const chooseExternalLauncher = async (launcher: ExternalLauncher) => {
    if (!launcher.installed || !launcher.instances.length || loadingExternal) return
    setSelectedLauncher(launcher.id)
    setLoadingExternal(true)
    try {
      const instances = await window.pleton.profiles.externalInstances(launcher.id)
      setExternalInstances(instances)
      setImportStep('instances')
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setLoadingExternal(false)
    }
  }

  const showExternalLaunchers = async () => {
    setLoadingExternal(true)
    setImportStep('launchers')
    try {
      setExternalLaunchers(await window.pleton.profiles.externalLaunchers())
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setLoadingExternal(false)
    }
  }

  useEffect(() => {
    if (!importDialog) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !importing) setImportDialog(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [importDialog, importing])

  const createProfile = () =>
    openModal({ type: 'profile', edition: filter === 'all' ? undefined : filter })

  const openInstance = (profile: Profile) => {
    useApp.getState().setLibraryProfile(profile.id)
    navigate({ page: 'instance', instanceId: profile.id })
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('profiles.title')}</h1>
          <p className="page-subtitle">{t('profiles.subtitle')}</p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={importing}
            onClick={() => {
              setImportStep('choice')
              setImportDialog(true)
            }}
          >
            {importing ? <span className="spinner sm" /> : <FolderOpen size={15} />}
            {t('profiles.importInstance')}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={importing}
            onClick={() => void importModpack()}
          >
            {importing ? <span className="spinner sm" /> : <Upload size={15} />}
            {importing ? t('profiles.importing') : t('profiles.importModpack')}
          </button>
          <button type="button" className="btn btn-primary" onClick={createProfile}>
            <Plus size={15} />
            {t('profiles.newProfile')}
          </button>
        </div>
      </div>

      {settings.editions.java && settings.editions.bedrock ? (
        <div className="filter-bar">
          <div className="chip-row">
            <button
              type="button"
              className={`chip ${filter === 'all' ? 'active' : ''}`}
              onClick={() => setFilter('all')}
            >
              <Layers size={12} />
              {t('common.all')}
            </button>
            <button
              type="button"
              className={`chip ${filter === 'java' ? 'active' : ''}`}
              onClick={() => setFilter('java')}
            >
              <Boxes size={12} />
              {t('edition.javaShort')}
            </button>
            <button
              type="button"
              className={`chip ${filter === 'bedrock' ? 'active' : ''}`}
              onClick={() => setFilter('bedrock')}
            >
              <Store size={12} />
              {t('edition.bedrockShort')}
            </button>
          </div>
          <span className="hint right">
            {t('common.profiles')}: {profiles.length}
          </span>
        </div>
      ) : null}

      {importDialog ? (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !importing) setImportDialog(false)
        }}>
          <div className="modal narrow import-instance-modal" role="dialog" aria-modal="true" aria-labelledby="import-instance-title">
            <div className="modal-header">
              <div>
                <div className="modal-title" id="import-instance-title">{t('profiles.importInstance')}</div>
                <div className="modal-subtitle">{t('profiles.importChooseSource')}</div>
              </div>
              <button type="button" className="icon-btn" aria-label={t('common.close')} disabled={importing} onClick={() => setImportDialog(false)}>×</button>
            </div>
            <div className="modal-body">
              {importStep === 'choice' ? (
                <div className="import-choice-list">
                  <button type="button" className="import-choice" disabled={importing} onClick={() => void importLauncherInstance()}>
                    <span className="import-choice-icon"><FolderOpen size={19} /></span>
                    <span><strong>{t('profiles.importChooseFolder')}</strong><small>{t('profiles.importChooseFolderHint')}</small></span>
                    <ArrowRight size={16} />
                  </button>
                  <button type="button" className="import-choice" disabled={importing} onClick={() => void showExternalLaunchers()}>
                    <span className="import-choice-icon"><Boxes size={19} /></span>
                    <span><strong>{t('profiles.importFromLauncher')}</strong><small>{t('profiles.importFromLauncherHint')}</small></span>
                    <ArrowRight size={16} />
                  </button>
                </div>
              ) : null}
              {importStep === 'launchers' ? (
                <>
                  <button type="button" className="btn btn-ghost import-back" onClick={() => setImportStep('choice')}><ChevronLeft size={15} />{t('common.back')}</button>
                  {loadingExternal ? <div className="import-loading"><span className="spinner" />{t('profiles.detectingLaunchers')}</div> : (
                    <div className="import-launcher-list">
                      {externalLaunchers.map((launcher) => (
                        <button key={launcher.id} type="button" className="import-launcher" disabled={!launcher.installed || launcher.instances.length === 0} onClick={() => void chooseExternalLauncher(launcher)}>
                          <span className="import-choice-icon"><Boxes size={18} /></span>
                          <span><strong>{launcher.name}</strong><small>{!launcher.installed ? t('profiles.launcherNotInstalled') : launcher.instances.length ? t('profiles.launcherInstancesFound', { count: launcher.instances.length }) : t('profiles.noLauncherInstances')}</small></span>
                          {launcher.installed && launcher.instances.length ? <ArrowRight size={16} /> : <span className="import-unavailable">{t('profiles.unavailable')}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : null}
              {importStep === 'instances' ? (
                <>
                  <button type="button" className="btn btn-ghost import-back" onClick={() => setImportStep('launchers')}><ChevronLeft size={15} />{t('profiles.backToLaunchers')}</button>
                  <div className="import-instance-list">
                    {externalInstances.map((instance) => (
                      <button key={instance.id} type="button" className="import-launcher" disabled={importing} onClick={() => void importLauncherInstance(instance.path)}>
                        <span className="import-choice-icon"><Box size={18} /></span>
                        <span><strong>{instance.name}</strong><small>{selectedLauncher ? externalLaunchers.find((item) => item.id === selectedLauncher)?.name : ''}</small></span>
                        {importing ? <span className="spinner sm" /> : <ArrowRight size={16} />}
                      </button>
                    ))}
                    {!externalInstances.length ? <p className="empty-hint">{t('profiles.noLauncherInstances')}</p> : null}
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {visible.length === 0 ? (
        <EmptyState
          icon={<Layers size={20} />}
          title={t('profiles.empty')}
          body={t('profiles.emptyBody')}
          action={
            <button type="button" className="btn btn-primary" onClick={createProfile}>
              <Plus size={15} />
              {t('profiles.newProfile')}
            </button>
          }
        />
      ) : (
        <div className="profile-grid">
          {visible.map((profile) => {
            const isDefault = settings.defaultProfileId === profile.id
            const busy = busyId === profile.id

            return (
              <article
                key={profile.id}
                className={`instance-card ${isDefault ? 'is-default' : ''}`}
                tabIndex={0}
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest('button')) return
                  openInstance(profile)
                }}
                onKeyDown={(event) => {
                  if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                    event.preventDefault()
                    openInstance(profile)
                  }
                }}
              >
                <div className="instance-card-top">
                  <ProfileIcon profile={profile} />
                  <div className="grow">
                    <button type="button" className="instance-card-name" onClick={() => openInstance(profile)}>
                      {profile.name}
                    </button>
                    <div className="instance-card-subtitle">
                      {profile.edition === 'java' && profile.java
                        ? `${loaderShortLabel(profile.java.loader)} · ${profile.java.versionId} · ${t('edition.java')}`
                        : t('edition.bedrock')}
                    </div>
                    <div className="instance-card-status">
                      <ProfileStatus profile={profile} revision={statusRevision} />
                    </div>
                  </div>
                  {isDefault ? <span className="badge badge-accent instance-current-badge">{t('instance.current')}</span> : null}
                </div>
                <div className="instance-card-footer">
                  <span className="instance-card-version"><Box size={13} /> {profile.java?.versionId ?? bedrock?.version ?? t('common.ready')}</span>
                  <div className="instance-card-actions">
                    <button type="button" className={`icon-btn ${isDefault ? 'active' : ''}`} title={t('profiles.setDefault')} aria-label={t('profiles.setDefault')} disabled={isDefault || busy} onClick={() => void setDefault(profile)}><Star size={14} fill={isDefault ? 'currentColor' : 'none'} /></button>
                    <button type="button" className="icon-btn" title={t('common.openFolder')} aria-label={t('common.openFolder')} disabled={busy} onClick={() => void window.pleton.profiles.openFolder(profile.id)}><FolderOpen size={14} /></button>
                    <button type="button" className="icon-btn" title={t('profiles.editProfile')} aria-label={t('profiles.editProfile')} disabled={busy} onClick={() => openModal({ type: 'profile', profileId: profile.id })}><Pencil size={14} /></button>
                    <button type="button" className="icon-btn" title={t('common.duplicate')} aria-label={t('common.duplicate')} disabled={busy} onClick={() => void duplicate(profile)}>{busy ? <span className="spinner sm" /> : <Copy size={14} />}</button>
                    <button type="button" className="icon-btn danger" title={t('common.delete')} aria-label={t('common.delete')} disabled={busy} onClick={() => remove(profile)}><Trash2 size={14} /></button>
                    <button type="button" className="btn btn-primary btn-sm instance-open-button" onClick={() => openInstance(profile)}>
                      {t('instance.open')} <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
