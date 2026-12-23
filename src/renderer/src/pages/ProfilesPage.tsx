import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Box,
  Boxes,
  ChevronLeft,
  Copy,
  FolderOpen,
  Pencil,
  Play,
  Plus,
  Search,
  Star,
  Trash2,
  Upload
} from 'lucide-react'
import type { Edition, ExternalLauncher, ExternalLauncherId, Profile, ProfileInstallState } from '@shared/types'
import { useApp } from '../store/app'
import { DialogLayer } from '../components/DialogLayer'
import { ListSkeleton } from '../components/ContentSkeleton'
import { useSettings } from '../lib/hooks'
import { useLocale, useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { formatBytes, formatPlaytime, timeAgo } from '../lib/format'
import { InstanceWorld } from '../components/InstanceArt'
import { EmptyState } from '../components/EmptyState'
import { Select } from '../components/Select'
import { instanceSummary } from '../lib/content'

function ProfileStatus({
  profile,
  revision,
  preparing,
  onPrepare
}: {
  profile: Profile
  revision: number
  preparing: boolean
  onPrepare: () => void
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
    return bedrock && !bedrock.installed
      ? <p className="instance-panel-warning">{t('library.bedrockNotInstalled')}</p>
      : null
  }

  // "Ready" is the normal case, so it stays silent.
  if (loading || state?.ready) return null

  return (
    <div className="instance-panel-warning">
      <p>{t('profiles.preparingHint')}</p>
      <button type="button" className="btn btn-secondary btn-sm" disabled={preparing} title={state?.missing.join(', ')} onClick={onPrepare}>
        {preparing ? <span className="spinner sm" /> : null}
        {preparing ? t('common.preparing') : t('profiles.prepare')}
      </button>
    </div>
  )
}

export function ProfilesPage() {
  const t = useT()
  const locale = useLocale()
  const settings = useSettings()
  const routeEdition = useApp((state) => state.route.edition)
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

  const [filter, setFilter] = useState<'all' | Edition>(routeEdition ?? 'all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'recent' | 'name'>('recent')
  const [selectedId, setSelectedId] = useState('')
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

  const visible = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return profiles
      .filter((profile) => filter === 'all' || profile.edition === filter)
      .filter((profile) => {
        const text = `${profile.name} ${instanceSummary(t, profile)}`.toLowerCase()
        return words.every((word) => text.includes(word))
      })
      .sort((a, b) =>
        (sort === 'recent' ? (b.lastPlayedAt ?? '').localeCompare(a.lastPlayedAt ?? '') : 0) ||
        a.name.localeCompare(b.name, locale)
      )
  }, [profiles, filter, query, sort, t, locale])
  const selected = visible.find((profile) => profile.id === selectedId) ??
    visible.find((profile) => profile.id === settings.defaultProfileId) ?? visible[0] ?? null

  const launch = async (profile: Profile) => {
    if (game.running || launchingId) return
    if (profile.edition === 'bedrock' && !bedrock?.installed) {
      await window.pleton.bedrock.openStore()
      return
    }
    setLaunchingId(profile.id)
    try {
      if (profile.edition === 'bedrock') await useApp.getState().launchBedrock()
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
      setImportDialog(false)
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

  const createProfile = () =>
    openModal({ type: 'profile', edition: filter === 'all' ? undefined : filter })

  const openInstance = (profile: Profile) => {
    navigate({ page: 'instance', instanceId: profile.id })
  }

  const isDefault = selected?.id === settings.defaultProfileId
  const busy = selected !== null && busyId === selected.id

  const importButton = (
    <button
      type="button"
      className="btn btn-secondary"
      disabled={importing}
      onClick={() => {
        setImportStep('choice')
        setImportDialog(true)
      }}
    >
      {importing ? <span className="spinner sm" /> : <FolderOpen size={16} />}
      {importing ? t('profiles.importing') : t('common.import')}
    </button>
  )
  const createButton = (
    <button type="button" className="btn btn-primary" onClick={createProfile}>
      <Plus size={16} />
      {t('profiles.newProfile')}
    </button>
  )

  return (
    <div className="page">
      <h1 className="sr-only">{t('profiles.title')}</h1>
      {profiles.length > 0 ? (
        <div className="filter-bar">
          <div className="searchbar">
            <Search size={18} />
            <input value={query} placeholder={t('profiles.search')} aria-label={t('profiles.search')} onChange={(event) => setQuery(event.target.value)} />
            {settings.editions.java && settings.editions.bedrock ? (
              <Select className="searchbar-scope" value={filter} aria-label={t('discover.editionFilter')} onChange={(value) => setFilter(value as 'all' | Edition)}>
                <option value="all">{t('profiles.all')}</option>
                <option value="java">{t('edition.javaShort')}</option>
                <option value="bedrock">{t('edition.bedrockShort')}</option>
              </Select>
            ) : null}
          </div>
          <Select className="filter-select" value={sort} aria-label={t('common.sort')} onChange={(value) => setSort(value as 'recent' | 'name')}>
            <option value="recent">{t('profiles.sortRecent')}</option>
            <option value="name">{t('profiles.sortName')}</option>
          </Select>
          {importButton}
          {createButton}
        </div>
      ) : null}

      {importDialog ? (
          <DialogLayer className="modal narrow import-instance-modal" titleId="import-instance-title"
            onDismiss={() => { if (!importing) setImportDialog(false) }}>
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
                  <button type="button" className="import-choice" disabled={importing} onClick={() => void importModpack()}>
                    <span className="import-choice-icon"><Upload size={19} /></span>
                    <span><strong>{t('profiles.importModpack')}</strong><small>{t('profiles.importModpackHint')}</small></span>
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
                  {loadingExternal ? <ListSkeleton label={t('profiles.detectingLaunchers')} /> : (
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
          </DialogLayer>
      ) : null}

      {profiles.length === 0 ? (
        <EmptyState
          title={t('profiles.empty')}
          body={t('profiles.emptyBody')}
          action={<div className="row">{createButton}{importButton}</div>}
        />
      ) : (
        <div className="instance-browser">
          {selected ? (
            <div className="instance-grid">
              {visible.map((profile) => (
                <article key={profile.id} className={`instance-card ${profile.id === selected.id ? 'selected' : ''}`}>
                  <button
                    type="button"
                    className="instance-card-cover"
                    aria-pressed={profile.id === selected.id}
                    aria-label={profile.name}
                    onClick={() => setSelectedId(profile.id)}
                    onDoubleClick={() => openInstance(profile)}
                  >
                    <InstanceWorld id={profile.id} view="cover" />
                    {profile.icon ? <img src={profile.icon} alt="" /> : null}
                  </button>
                  <div className="instance-card-foot">
                    <div>
                      <strong title={profile.name}>{profile.name}</strong>
                      <span>{instanceSummary(t, profile)}</span>
                    </div>
                    <button type="button" className="icon-btn" title={t('common.play')} aria-label={`${t('common.play')}: ${profile.name}`} disabled={game.running || Boolean(launchingId)} onClick={() => void launch(profile)}>
                      {launchingId === profile.id ? <span className="spinner sm" /> : <Play size={16} fill="currentColor" />}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState title={t('profiles.noMatches')} body={t('profiles.noMatchesBody')} />
          )}
          {selected ? (
            <aside className="instance-panel" aria-labelledby="instance-panel-title">
              <div className="instance-panel-art">
                <InstanceWorld id={selected.id} view="wide" />
              </div>
              <div className="instance-panel-body">
                <h2 id="instance-panel-title">{selected.name}</h2>
                <p className="instance-panel-version">{instanceSummary(t, selected)}</p>
                <dl>
                  <div><dt>{t('profiles.lastPlayed')}</dt><dd>{selected.lastPlayedAt ? timeAgo(selected.lastPlayedAt, locale) : t('home.neverPlayed')}</dd></div>
                  <div><dt>{t('profiles.playTime')}</dt><dd>{formatPlaytime(selected.playTimeMs, locale)}</dd></div>
                  {selected.java?.memoryMb ? <div><dt>{t('home.memory')}</dt><dd>{formatBytes(selected.java.memoryMb * 1024 * 1024, 0)}</dd></div> : null}
                </dl>
                <ProfileStatus key={selected.id} profile={selected} revision={statusRevision} preparing={preparingId === selected.id} onPrepare={() => void prepare(selected)} />
                <div className="instance-panel-tools">
                  <button type="button" className={`icon-btn ${isDefault ? 'active' : ''}`} title={isDefault ? t('profiles.default') : t('profiles.setDefault')} aria-label={isDefault ? t('profiles.default') : t('profiles.setDefault')} disabled={isDefault || busy} onClick={() => void setDefault(selected)}><Star size={16} fill={isDefault ? 'currentColor' : 'none'} /></button>
                  <button type="button" className="icon-btn" title={t('common.openFolder')} aria-label={t('common.openFolder')} disabled={busy} onClick={() => void window.pleton.profiles.openFolder(selected.id)}><FolderOpen size={16} /></button>
                  <button type="button" className="icon-btn" title={t('profiles.editProfile')} aria-label={t('profiles.editProfile')} disabled={busy} onClick={() => openModal({ type: 'profile', profileId: selected.id })}><Pencil size={16} /></button>
                  <button type="button" className="icon-btn" title={t('common.duplicate')} aria-label={t('common.duplicate')} disabled={busy} onClick={() => void duplicate(selected)}>{busy ? <span className="spinner sm" /> : <Copy size={16} />}</button>
                  <button type="button" className="icon-btn danger" title={t('common.delete')} aria-label={t('common.delete')} disabled={busy} onClick={() => remove(selected)}><Trash2 size={16} /></button>
                </div>
                <div className="instance-panel-actions">
                  <button type="button" className="btn btn-secondary btn-lg" onClick={() => openInstance(selected)}>{t('home.manageInstance')}</button>
                  <button type="button" className="btn btn-primary btn-lg" disabled={game.running || Boolean(launchingId)} onClick={() => void launch(selected)}>
                    {launchingId === selected.id ? <span className="spinner sm" /> : <Play size={16} fill="currentColor" />}
                    {game.running && game.profileId === selected.id ? t('home.running') : selected.edition === 'bedrock' && bedrock && !bedrock.installed ? t('home.openStore') : t('common.play')}
                  </button>
                </div>
              </div>
            </aside>
          ) : null}
        </div>
      )}
    </div>
  )
}
