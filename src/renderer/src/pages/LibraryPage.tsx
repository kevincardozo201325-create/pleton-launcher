import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Boxes,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Globe2,
  Import,
  Layers,
  Package,
  RefreshCw,
  Star,
  Store,
  Trash2,
  Upload
} from 'lucide-react'
import type {
  BedrockPack,
  ContentKind,
  Edition,
  FavoriteEntry,
  ModsOverview,
  InstanceContentOverview,
  Profile,
  WorldEntry
} from '@shared/types'
import { useApp } from '../store/app'
import { useSettings } from '../lib/hooks'
import { useLocale, useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { formatDate, timeAgo } from '../lib/format'
import { EmptyState } from '../components/EmptyState'
import { kindLabel } from '../lib/content'

type LibraryTab = 'mods' | 'datapacks' | 'resourcepacks' | 'shaders' | 'worlds' | 'packs' | 'favorites'

interface TabDef {
  id: LibraryTab
  label: string
}

function packTypeLabel(t: (key: string) => string, type: BedrockPack['type']): string {
  if (type === 'resource') return t('library.packResource')
  if (type === 'behavior') return t('library.packBehavior')
  return t('library.packUnknown')
}

function editionLabel(t: (key: string) => string, edition: Edition): string {
  return edition === 'java' ? t('edition.javaShort') : t('edition.bedrockShort')
}

interface LibraryPageProps {
  embedded?: boolean
  profileId?: string
  initialTab?: LibraryTab
}

export function LibraryPage({ embedded = false, profileId: fixedProfileId, initialTab }: LibraryPageProps = {}) {
  const t = useT()
  const locale = useLocale()
  const settings = useSettings()
  const profiles = useApp((state) => state.profiles)
  const libraryProfileId = useApp((state) => state.libraryProfileId)
  const setLibraryProfile = useApp((state) => state.setLibraryProfile)
  const favorites = useApp((state) => state.favorites)
  const refreshFavorites = useApp((state) => state.refreshFavorites)
  const bedrock = useApp((state) => state.bedrock)
  const refreshBedrock = useApp((state) => state.refreshBedrock)
  const openModal = useApp((state) => state.openModal)
  const navigate = useApp((state) => state.navigate)
  const pushToast = useApp((state) => state.pushToast)

  const preferredProfile = (): string => {
    if (libraryProfileId && profiles.some((profile) => profile.id === libraryProfileId)) {
      return libraryProfileId
    }
    if (settings.defaultProfileId && profiles.some((profile) => profile.id === settings.defaultProfileId)) {
      return settings.defaultProfileId
    }
    return profiles[0]?.id ?? ''
  }

  const [profileId, setProfileId] = useState(fixedProfileId ?? preferredProfile)
  const [tab, setTab] = useState<LibraryTab>(initialTab ?? 'mods')
  const [overview, setOverview] = useState<ModsOverview | null>(null)
  const [instanceContent, setInstanceContent] = useState<InstanceContentOverview | null>(null)
  const [modsLoading, setModsLoading] = useState(false)
  const [worlds, setWorlds] = useState<WorldEntry[]>([])
  const [worldsLoading, setWorldsLoading] = useState(false)
  const [importingWorld, setImportingWorld] = useState(false)
  const [packs, setPacks] = useState<BedrockPack[]>([])
  const [packsLoading, setPacksLoading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [installingMissing, setInstallingMissing] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [ignoredAlertState, setIgnoredAlertState] = useState<{ profileId: string; types: string[] }>({ profileId: '', types: [] })

  const selected = profiles.find((profile) => profile.id === profileId) ?? null
  const ignoredAlertTypes = ignoredAlertState.profileId === selected?.id ? ignoredAlertState.types : []

  useEffect(() => {
    if (!selected) {
      setIgnoredAlertState({ profileId: '', types: [] })
      return
    }
    try {
      const saved = JSON.parse(localStorage.getItem(`pleton:ignored-mod-alerts:${selected.id}`) ?? '[]')
      setIgnoredAlertState({ profileId: selected.id, types: Array.isArray(saved) ? saved.filter((item): item is string => typeof item === 'string') : [] })
    } catch {
      setIgnoredAlertState({ profileId: selected.id, types: [] })
    }
  }, [selected?.id])

  const setAlertIgnored = (type: 'dependencies' | 'incompatibilities', ignored: boolean) => {
    if (!selected) return
    const current = ignoredAlertState.profileId === selected.id ? ignoredAlertState.types : []
    const next = ignored ? [...new Set([...current, type])] : current.filter((item) => item !== type)
    localStorage.setItem(`pleton:ignored-mod-alerts:${selected.id}`, JSON.stringify(next))
    setIgnoredAlertState({ profileId: selected.id, types: next })
  }

  useEffect(() => {
    if (fixedProfileId) {
      if (fixedProfileId !== profileId) setProfileId(fixedProfileId)
      return
    }
    const next = preferredProfile()
    if (next && next !== profileId) setProfileId(next)
    if (!next && profileId) setProfileId('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profiles, settings.defaultProfileId, libraryProfileId, fixedProfileId])

  useEffect(() => {
    if (selected) setLibraryProfile(selected.id)
  }, [selected, setLibraryProfile])

  useEffect(() => {
    if (!selected) {
      setTab('favorites')
      return
    }
    const available =
      selected.edition === 'java'
        ? (['mods', 'datapacks', 'resourcepacks', 'shaders', 'worlds', 'favorites'] as LibraryTab[])
        : (['packs', 'worlds', 'favorites'] as LibraryTab[])
    if (!available.includes(tab)) setTab(available[0])
  }, [selected, tab])

  useEffect(() => {
    void refreshBedrock()
  }, [refreshBedrock])

  useEffect(() => {
    if (!selected || tab !== 'mods' || selected.edition !== 'java') return
    let cancelled = false
    setModsLoading(true)
    window.pleton.mods
      .overview(selected.id)
      .then((result) => {
        if (!cancelled) setOverview(result)
      })
      .catch((error) => {
        if (!cancelled) {
          setOverview(null)
          pushToast({ kind: 'error', title: friendlyError(error, t) })
        }
      })
      .finally(() => {
        if (!cancelled) setModsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [selected, tab, reloadKey, pushToast, t])

  useEffect(() => {
    if (!selected || selected.edition !== 'java' || !['datapacks', 'resourcepacks', 'shaders'].includes(tab)) return
    let cancelled = false
    window.pleton.profiles.content(selected.id).then((result) => {
      if (!cancelled) setInstanceContent(result)
    }).catch(() => {
      if (!cancelled) setInstanceContent(null)
    })
    return () => { cancelled = true }
  }, [selected, tab, reloadKey])

  useEffect(() => {
    if (!selected || tab !== 'worlds') return
    let cancelled = false
    setWorldsLoading(true)
    window.pleton.content
      .worlds(selected.id)
      .then((result) => {
        if (!cancelled) setWorlds(result)
      })
      .catch(() => {
        if (!cancelled) setWorlds([])
      })
      .finally(() => {
        if (!cancelled) setWorldsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [selected, tab, reloadKey])

  useEffect(() => {
    if (!selected || tab !== 'packs' || selected.edition !== 'bedrock') return
    let cancelled = false
    setPacksLoading(true)
    window.pleton.bedrock
      .packs()
      .then((result) => {
        if (!cancelled) setPacks(result)
      })
      .catch(() => {
        if (!cancelled) setPacks([])
      })
      .finally(() => {
        if (!cancelled) setPacksLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [selected, tab, reloadKey, bedrock?.checkedAt])

  useEffect(() => {
    if (tab !== 'favorites') return
    void refreshFavorites()
  }, [tab, refreshFavorites])

  const tabs = useMemo<TabDef[]>(() => {
    if (!selected) return [{ id: 'favorites', label: t('library.favoritesTab') }]
    if (selected.edition === 'bedrock') {
      return [
        { id: 'packs', label: t('library.packsTab') },
        { id: 'worlds', label: t('library.worldsTab') },
        { id: 'favorites', label: t('library.favoritesTab') }
      ]
    }
    return [
      { id: 'mods', label: t('library.modsTab') },
      { id: 'datapacks', label: t('library.datapacksTab') },
      { id: 'resourcepacks', label: t('library.resourcepacksTab') },
      { id: 'shaders', label: t('library.shadersTab') },
      { id: 'worlds', label: t('library.worldsTab') },
      { id: 'favorites', label: t('library.favoritesTab') }
    ]
  }, [selected, t])

  const visibleFavorites = useMemo(
    () =>
      selected
        ? favorites.filter((favorite) => favorite.edition === selected.edition)
        : favorites,
    [favorites, selected]
  )

  const refresh = () => {
    setReloadKey((key) => key + 1)
    if (selected?.edition === 'bedrock') void refreshBedrock(true)
    if (tab === 'favorites') void refreshFavorites()
  }

  const openProfileFolder = async () => {
    if (!selected) return
    try {
      if (selected.edition === 'bedrock') await window.pleton.bedrock.openContent()
      else await window.pleton.profiles.openFolder(selected.id)
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    }
  }

  const toggleMod = async (fileName: string, enabled: boolean) => {
    if (!selected) return
    setBusyId(fileName)
    try {
      setOverview(await window.pleton.mods.toggle(selected.id, fileName, enabled))
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setBusyId(null)
    }
  }

  const deleteMod = (fileName: string, name: string) => {
    if (!selected) return
    openModal({
      type: 'confirm',
      title: t('library.deleteModTitle'),
      body: t('library.deleteModBody', { name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: async () => {
        setOverview(await window.pleton.mods.delete(selected.id, fileName))
        pushToast({ kind: 'success', title: t('library.modDeleted'), message: name })
      }
    })
  }

  const importMods = async () => {
    if (!selected || importing) return
    setImporting(true)
    try {
      setOverview(await window.pleton.mods.import(selected.id))
      pushToast({ kind: 'success', title: t('library.modsImported') })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setImporting(false)
    }
  }

  const installMissing = async () => {
    if (!selected || installingMissing) return
    setInstallingMissing(true)
    try {
      setOverview(await window.pleton.mods.installMissing(selected.id))
      pushToast({ kind: 'success', title: t('library.dependenciesInstalled') })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setInstallingMissing(false)
    }
  }

  const openWorld = async (world: WorldEntry) => {
    try {
      await window.pleton.shell.openPath(world.path)
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    }
  }

  const importWorld = async (archive: boolean) => {
    if (!selected || selected.edition !== 'java' || importingWorld) return
    setImportingWorld(true)
    try {
      const source = archive
        ? (await window.pleton.dialogs.pickFiles(
            t('library.chooseWorldArchive'),
            [{ name: t('library.worldArchive'), extensions: ['zip'] }]
          )).paths[0]
        : (await window.pleton.dialogs.pickDirectory(t('library.chooseWorldFolder'))).path
      if (!source) return
      const imported = await window.pleton.content.importWorld(selected.id, source, archive)
      setWorlds((current) =>
        [imported, ...current.filter((world) => world.folder !== imported.folder)]
          .sort((a, b) => b.lastModified - a.lastModified)
      )
      pushToast({ kind: 'success', title: t('library.worldImported'), message: imported.name })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setImportingWorld(false)
    }
  }

  const importPacks = async () => {
    if (importing) return
    setImporting(true)
    try {
      const result = await window.pleton.bedrock.import()
      if (result.cancelled) return
      if (result.imported > 0) {
        pushToast({ kind: 'success', title: t('library.packsImported'), message: result.message })
        setReloadKey((key) => key + 1)
      } else {
        pushToast({ kind: 'warning', title: t('library.packsEmpty'), message: result.message })
      }
      await refreshBedrock()
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setImporting(false)
    }
  }

  const deletePack = (pack: BedrockPack) => {
    openModal({
      type: 'confirm',
      title: t('library.deletePackTitle'),
      body: t('library.deletePackBody', { name: pack.name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: async () => {
        await window.pleton.bedrock.deletePack(pack.folder, pack.type)
        setPacks((current) => current.filter((entry) => entry.folder !== pack.folder))
        await refreshBedrock()
        pushToast({ kind: 'success', title: t('library.packDeleted'), message: pack.name })
      }
    })
  }

  const removeFavorite = async (favorite: FavoriteEntry) => {
    try {
      await window.pleton.content.toggleFavorite(favorite, false)
      await refreshFavorites()
      pushToast({ kind: 'success', title: t('library.favoriteRemoved'), message: favorite.title })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    }
  }

  const openFavorite = (favorite: FavoriteEntry) => {
    navigate({
      page: 'project',
      project: { provider: favorite.provider, id: favorite.id, edition: favorite.edition },
      origin: 'library'
    })
  }

  if (profiles.length === 0) {
    return (
      <div className="page">
        <div className="page-header">
          <div>
            <h1 className="page-title">{t('library.title')}</h1>
            <p className="page-subtitle">{t('library.subtitle')}</p>
          </div>
        </div>
        <EmptyState
          icon={<Layers size={20} />}
          title={t('library.noProfileTitle')}
          body={t('library.noProfileBody')}
          action={
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => openModal({ type: 'profile' })}
            >
              {t('profiles.newProfile')}
            </button>
          }
        />
      </div>
    )
  }

  const bedrockContentWarning =
    selected?.edition === 'bedrock' && (!bedrock?.installed || !bedrock.contentReady)

  return (
    <div className={embedded ? 'instance-library-embedded' : 'page'}>
      {!embedded ? <div className="page-header">
        <div>
          <h1 className="page-title">{t('library.title')}</h1>
          <p className="page-subtitle">{t('library.subtitle')}</p>
        </div>
        <div className="page-actions">
          {profiles.length > 0 ? (
            <select
              className="filter-select"
              value={profileId}
              aria-label={t('library.selectProfile')}
              onChange={(event) => setProfileId(event.target.value)}
            >
              {profiles.map((profile: Profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.name} · {editionLabel(t, profile.edition)}
                </option>
              ))}
            </select>
          ) : null}
          <button type="button" className="btn btn-secondary" onClick={refresh}>
            <RefreshCw size={14} />
            {t('library.refresh')}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => void openProfileFolder()}>
            <FolderOpen size={14} />
            {selected?.edition === 'bedrock'
              ? t('library.openBedrockFolder')
              : t('library.openModsFolder')}
          </button>
        </div>
      </div> : null}

      {selected ? (
        <div className="tabs">
          {tabs.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={`tab ${tab === entry.id ? 'active' : ''}`}
              onClick={() => setTab(entry.id)}
            >
              {entry.id === 'mods' ? <Package size={14} /> : null}
              {['datapacks', 'resourcepacks', 'shaders'].includes(entry.id) ? <Boxes size={14} /> : null}
              {entry.id === 'worlds' ? <Globe2 size={14} /> : null}
              {entry.id === 'packs' ? <Boxes size={14} /> : null}
              {entry.id === 'favorites' ? <Star size={14} /> : null}
              {entry.label}
              {entry.id === 'mods' && overview ? (
                <span className="tab-count">{overview.mods.length}</span>
              ) : null}
              {entry.id === 'datapacks' && instanceContent ? <span className="tab-count">{instanceContent.datapacks.length}</span> : null}
              {entry.id === 'resourcepacks' && instanceContent ? <span className="tab-count">{instanceContent.resourcepacks.length}</span> : null}
              {entry.id === 'shaders' && instanceContent ? <span className="tab-count">{instanceContent.shaders.length}</span> : null}
              {entry.id === 'worlds' && worlds.length > 0 ? (
                <span className="tab-count">{worlds.length}</span>
              ) : null}
              {entry.id === 'packs' && packs.length > 0 ? (
                <span className="tab-count">{packs.length}</span>
              ) : null}
              {entry.id === 'favorites' && visibleFavorites.length > 0 ? (
                <span className="tab-count">{visibleFavorites.length}</span>
              ) : null}
            </button>
          ))}
        </div>
      ) : (
        <div className="notice warning mt-10">
          <AlertTriangle size={16} />
          <span>{t('library.noProfileBody')}</span>
        </div>
      )}

      {tab === 'mods' && selected?.edition === 'java' ? (
        <div className="stack">
          <div className="row wrap">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={importing}
              onClick={() => void importMods()}
            >
              {importing ? <span className="spinner sm" /> : <Upload size={13} />}
              {t('library.importMods')}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void window.pleton.mods.openFolder(selected.id)}
            >
              <FolderOpen size={13} />
              {t('library.openModsFolder')}
            </button>
            {overview ? (
              <span className="hint right">{t('library.fileCount', { count: overview.mods.length })}</span>
            ) : null}
          </div>

          {overview && ((ignoredAlertTypes.includes('dependencies') && overview.missingDependencies.length > 0) || (ignoredAlertTypes.includes('incompatibilities') && overview.incompatibilities.length > 0)) ? (
            <div className="notice ignored-alerts-notice">
              <Eye size={15} />
              <div className="grow">{t('library.ignoredAlerts')}</div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
                localStorage.removeItem(`pleton:ignored-mod-alerts:${selected.id}`)
                setIgnoredAlertState({ profileId: selected.id, types: [] })
              }}>
                <Eye size={13} />{t('library.showIgnoredAlerts')}
              </button>
            </div>
          ) : null}

          {overview && overview.missingDependencies.length > 0 && !ignoredAlertTypes.includes('dependencies') ? (
            <div className="notice warning mod-alert-notice">
              <AlertTriangle size={16} />
              <div className="grow">
                <div className="setting-label">{t('library.missingTitle')}</div>
                <div className="setting-desc">
                  {t('library.missingBody', { count: overview.missingDependencies.length })}
                </div>
                <div className="row wrap mt-6" style={{ gap: 5 }}>
                  {overview.missingDependencies.slice(0, 8).map((dependency) => (
                    <span key={`${dependency.modName}-${dependency.dependencyId}`} className="tag">
                      {dependency.modName} → {dependency.dependencyId}
                    </span>
                  ))}
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm alert-ignore-button" onClick={() => setAlertIgnored('dependencies', true)}>
                <EyeOff size={13} />{t('library.ignoreAlert')}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={installingMissing}
                onClick={() => void installMissing()}
              >
                {installingMissing ? <span className="spinner sm" /> : <Download size={13} />}
                {t('library.installMissing')}
              </button>
            </div>
          ) : null}

          {overview && overview.incompatibilities.length > 0 && !ignoredAlertTypes.includes('incompatibilities') ? (
            <div className="notice danger mod-alert-notice">
              <AlertTriangle size={16} />
              <div className="grow">
                <div className="setting-label">{t('library.incompatTitle')}</div>
                <div className="warning-list mt-6">
                  {overview.incompatibilities.map((entry, index) => (
                    <div key={`${entry.a}-${entry.b}-${index}`} className="warning-item">
                      <span>
                        {t('library.incompatBody', {
                          a: entry.a,
                          b: entry.b,
                          reason: entry.reason
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm alert-ignore-button" onClick={() => setAlertIgnored('incompatibilities', true)}>
                <EyeOff size={13} />{t('library.ignoreAlert')}
              </button>
            </div>
          ) : null}

          {modsLoading && !overview ? (
            <div className="empty">
              <span className="spinner" />
              <span className="hint">{t('library.loadingContent')}</span>
            </div>
          ) : !overview || overview.mods.length === 0 ? (
            <EmptyState
              icon={<Package size={20} />}
              title={t('library.modsEmpty')}
              body={t('library.modsEmptyBody')}
              action={
                <button type="button" className="btn btn-secondary" onClick={() => void importMods()}>
                  <Upload size={14} />
                  {t('library.importMods')}
                </button>
              }
            />
          ) : (
            <div className="mod-list">
              {overview.mods.map((mod) => {
                const missing = overview.missingDependencies.filter(
                  (dependency) => dependency.modName === mod.name
                )
                return (
                  <div key={mod.fileName} className={`mod-row ${mod.enabled ? '' : 'disabled'}`}>
                    <div className="mod-icon">
                      {mod.meta?.iconUrl ? (
                        <img src={mod.meta.iconUrl} alt="" />
                      ) : (
                        mod.name.slice(0, 1).toUpperCase()
                      )}
                    </div>
                    <div className="mod-info">
                      <div className="mod-name">
                        {mod.name}
                        {mod.version ? <span className="badge">{mod.version}</span> : null}
                        {mod.loaderHint !== 'unknown' ? (
                          <span className="tag">{mod.loaderHint}</span>
                        ) : null}
                        {!mod.enabled ? (
                          <span className="badge badge-warning">{t('common.disabled')}</span>
                        ) : null}
                        {missing.length > 0 ? (
                          <span className="badge badge-danger">{t('library.dependenciesPending')}</span>
                        ) : null}
                        {mod.incompatibility ? (
                          <span className="badge badge-danger" title={mod.incompatibility}>
                            {t('library.incompatTitle')}
                          </span>
                        ) : null}
                      </div>
                      <div className="mod-desc">{mod.description || '—'}</div>
                      <div className="row wrap" style={{ gap: 5, marginTop: 4 }}>
                        <span className="tag mono">{mod.fileName}</span>
                        {mod.authors.length > 0 ? (
                          <span className="tag">
                            {t('common.by')} {mod.authors.join(', ')}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div className="mod-actions">
                      <button
                        type="button"
                        className={`switch ${mod.enabled ? 'on' : ''}`}
                        role="switch"
                        aria-checked={mod.enabled}
                        title={mod.enabled ? t('library.disableMod') : t('library.enableMod')}
                        aria-label={mod.enabled ? t('library.disableMod') : t('library.enableMod')}
                        disabled={busyId === mod.fileName}
                        onClick={() => void toggleMod(mod.fileName, !mod.enabled)}
                      />
                      <button
                        type="button"
                        className="icon-btn danger"
                        title={t('common.delete')}
                        aria-label={t('common.delete')}
                        disabled={busyId === mod.fileName}
                        onClick={() => deleteMod(mod.fileName, mod.name)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ) : null}

      {(['datapacks', 'resourcepacks', 'shaders'] as const).includes(tab as 'datapacks' | 'resourcepacks' | 'shaders') && selected?.edition === 'java' ? (() => {
        const items = instanceContent?.[tab as 'datapacks' | 'resourcepacks' | 'shaders'] ?? []
        return items.length ? (
          <div className="content-grid">
            {items.map((name) => <div className="content-card" key={name}><Package size={15} /><span>{name}</span></div>)}
          </div>
        ) : (
          <EmptyState icon={<Package size={20} />} title={t('library.noInstalledContent')} body={t('library.noInstalledContentBody')} />
        )
      })() : null}

      {tab === 'packs' && selected?.edition === 'bedrock' ? (
        <div className="stack">
          {bedrockContentWarning ? (
            <div className="notice warning">
              <Store size={16} />
              <div className="grow">
                <div>
                  {!bedrock?.installed
                    ? t('library.bedrockNotInstalled')
                    : t('library.bedrockContentNotReady')}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm mt-6"
                  onClick={() =>
                    void (!bedrock?.installed
                      ? window.pleton.bedrock.openStore()
                      : window.pleton.bedrock.openContent())
                  }
                >
                  {!bedrock?.installed ? t('library.openStore') : t('library.openBedrockFolder')}
                </button>
              </div>
            </div>
          ) : null}
          <div className="row wrap">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={importing || Boolean(bedrockContentWarning)}
              onClick={() => void importPacks()}
            >
              {importing ? <span className="spinner sm" /> : <Import size={13} />}
              {t('library.importBedrock')}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void window.pleton.bedrock.openContent()}
            >
              <FolderOpen size={13} />
              {t('library.openBedrockFolder')}
            </button>
            {!bedrock?.installed ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void window.pleton.bedrock.openStore()}
              >
                <Store size={13} />
                {t('library.openStore')}
              </button>
            ) : null}
          </div>

          {packsLoading && packs.length === 0 ? (
            <div className="empty">
              <span className="spinner" />
              <span className="hint">{t('library.loadingContent')}</span>
            </div>
          ) : packs.length === 0 ? (
            <EmptyState
              icon={<Boxes size={20} />}
              title={t('library.packsEmpty')}
              body={t('library.packsEmptyBody')}
              action={
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={Boolean(bedrockContentWarning)}
                  onClick={() => void importPacks()}
                >
                  <Import size={14} />
                  {t('library.importBedrock')}
                </button>
              }
            />
          ) : (
            <div className="pack-grid">
              {packs.map((pack) => (
                <div key={`${pack.type}-${pack.folder}`} className="pack-card">
                  {pack.iconDataUrl ? (
                    <img className="pack-icon" src={pack.iconDataUrl} alt="" />
                  ) : (
                    <div className="pack-icon row" style={{ justifyContent: 'center' }}>
                      <Boxes size={20} />
                    </div>
                  )}
                  <div className="grow">
                    <div className="pack-name">
                      {pack.name}
                      <span className="badge">{packTypeLabel(t, pack.type)}</span>
                    </div>
                    <div className="pack-desc">{pack.description || t('library.missingPackMeta')}</div>
                    <div className="row wrap mt-6" style={{ gap: 5 }}>
                      {pack.version ? <span className="tag">{pack.version}</span> : null}
                      {pack.installedAt ? (
                        <span className="tag">
                          {t('library.installedOn', { date: formatDate(pack.installedAt, locale) })}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn danger"
                    title={t('common.delete')}
                    aria-label={t('common.delete')}
                    onClick={() => deletePack(pack)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {tab === 'worlds' && selected ? (
        <div className="stack">
          <div className="row wrap">
            <button type="button" className="btn btn-secondary btn-sm" onClick={refresh}>
              <RefreshCw size={13} />
              {t('library.refresh')}
            </button>
            {selected.edition === 'java' ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={importingWorld}
                  onClick={() => void importWorld(false)}
                >
                  {importingWorld ? <span className="spinner sm" /> : <FolderOpen size={13} />}
                  {t('library.importWorldFolder')}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={importingWorld}
                  onClick={() => void importWorld(true)}
                >
                  {importingWorld ? <span className="spinner sm" /> : <Upload size={13} />}
                  {t('library.importWorldZip')}
                </button>
              </>
            ) : null}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void openProfileFolder()}
            >
              <FolderOpen size={13} />
              {t('common.openFolder')}
            </button>
          </div>
          {worldsLoading && worlds.length === 0 ? (
            <div className="empty">
              <span className="spinner" />
              <span className="hint">{t('library.loadingContent')}</span>
            </div>
          ) : worlds.length === 0 ? (
            <EmptyState
              icon={<Globe2 size={20} />}
              title={t('library.worldsEmpty')}
              body={t('library.worldsEmptyBody')}
            />
          ) : (
            <div className="world-grid">
              {worlds.map((world) => (
                <div key={world.folder} className="world-card">
                  <div className="world-icon">
                    <Globe2 size={20} />
                  </div>
                  <div className="grow">
                    <div className="world-name">{world.name}</div>
                    <div className="world-meta">
                      {world.lastModified
                        ? timeAgo(new Date(world.lastModified).toISOString(), locale)
                        : world.folder}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    title={t('library.openWorld')}
                    aria-label={t('library.openWorld')}
                    onClick={() => void openWorld(world)}
                  >
                    <FolderOpen size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {tab === 'favorites' ? (
        <div className="stack">
          <div className="row wrap">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void refreshFavorites()}>
              <RefreshCw size={13} />
              {t('library.refresh')}
            </button>
            <span className="hint right">
              {selected ? editionLabel(t, selected.edition) : t('library.allEditions')}
            </span>
          </div>
          {visibleFavorites.length === 0 ? (
            <EmptyState
              icon={<Star size={20} />}
              title={t('library.favoritesEmpty')}
              body={t('library.favoritesEmptyBody')}
              action={
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => navigate({ page: 'discover' })}
                >
                  {t('nav.discover')}
                </button>
              }
            />
          ) : (
            <div className="content-grid">
              {visibleFavorites.map((favorite) => (
                <article
                  key={`${favorite.provider}-${favorite.id}`}
                  className="content-card"
                  role="button"
                  tabIndex={0}
                  onClick={() => openFavorite(favorite)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      openFavorite(favorite)
                    }
                  }}
                >
                  <div className="content-card-top">
                    {favorite.iconUrl ? (
                      <img className="content-icon" src={favorite.iconUrl} alt="" loading="lazy" />
                    ) : (
                      <div className="content-icon fallback">
                        {favorite.title.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div className="content-title">{favorite.title}</div>
                      <div className="content-author">
                        {favorite.provider === 'modrinth' ? 'Modrinth' : 'CurseForge'}
                      </div>
                    </div>
                  </div>
                  <p className="content-desc">{favorite.description || '—'}</p>
                  <div className="content-meta">
                    <span className="tag">
                      {kindLabel(t, favorite.kind as ContentKind)}
                    </span>
                    <span className="badge">{editionLabel(t, favorite.edition)}</span>
                  </div>
                  <button
                    type="button"
                    className="favorite-btn active"
                    title={t('library.removeFavorite')}
                    aria-label={t('library.removeFavorite')}
                    onClick={(event) => {
                      event.stopPropagation()
                      void removeFavorite(favorite)
                    }}
                  >
                    <Star size={14} fill="currentColor" />
                  </button>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}
