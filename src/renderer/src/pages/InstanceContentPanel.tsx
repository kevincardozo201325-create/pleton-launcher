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
  Package,
  RefreshCw,
  Search,
  Star,
  Store,
  Upload
} from 'lucide-react'
import type {
  BedrockPack,
  ContentKind,
  Edition,
  FavoriteEntry,
  InstalledMod,
  ModsOverview,
  InstanceContentOverview,
  WorldEntry
} from '@shared/types'
import { useApp } from '../store/app'
import { useLocale, useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { formatDate, timeAgo } from '../lib/format'
import { EmptyState } from '../components/EmptyState'
import { ListSkeleton } from '../components/ContentSkeleton'
import { SlidingTabs } from '../components/SlidingTabs'
import { DownloadButton } from '../components/DownloadButton'
import { HoldButton } from '../components/HoldButton'
import { kindLabel } from '../lib/content'

type LibraryTab = 'mods' | 'datapacks' | 'resourcepacks' | 'shaders' | 'worlds' | 'packs' | 'favorites'

interface TabDef {
  id: LibraryTab
  label: string
}

function PackIcon({ iconDataUrl, iconUrl }: { iconDataUrl?: string | null; iconUrl?: string | null }) {
  const [failed, setFailed] = useState<string[]>([])
  const source = [iconDataUrl, iconUrl].find((url): url is string => !!url && !failed.includes(url))
  return (
    <div className="mod-icon">
      {source ? (
        <img key={source} src={source} alt="" loading="lazy" onError={() => setFailed((urls) => [...urls, source])} />
      ) : (
        <Package size={16} />
      )}
    </div>
  )
}

function ModIcon({ mod }: { mod: InstalledMod }) {
  const [failed, setFailed] = useState<string[]>([])
  const source = [mod.iconDataUrl, mod.meta?.iconUrl].find((url): url is string => !!url && !failed.includes(url))
  return (
    <div className="mod-icon">
      {source ? (
        <img key={source} src={source} alt="" loading="lazy" onError={() => setFailed((urls) => [...urls, source])} />
      ) : (
        mod.name.slice(0, 1).toUpperCase()
      )}
    </div>
  )
}

function packTypeLabel(t: (key: string) => string, type: BedrockPack['type']): string {
  if (type === 'resource') return t('library.packResource')
  if (type === 'behavior') return t('library.packBehavior')
  return t('library.packUnknown')
}

function editionLabel(t: (key: string) => string, edition: Edition): string {
  return edition === 'java' ? t('edition.javaShort') : t('edition.bedrockShort')
}

interface InstanceContentPanelProps {
  profileId: string
  initialTab?: LibraryTab
}

export function InstanceContentPanel({ profileId, initialTab }: InstanceContentPanelProps) {
  const t = useT()
  const locale = useLocale()
  const profiles = useApp((state) => state.profiles)
  const favorites = useApp((state) => state.favorites)
  const refreshFavorites = useApp((state) => state.refreshFavorites)
  const bedrock = useApp((state) => state.bedrock)
  const refreshBedrock = useApp((state) => state.refreshBedrock)
  const navigate = useApp((state) => state.navigate)
  const pushToast = useApp((state) => state.pushToast)

  const [tab, setTab] = useState<LibraryTab>(initialTab ?? 'mods')
  const [overview, setOverview] = useState<ModsOverview | null>(null)
  const [instanceContent, setInstanceContent] = useState<InstanceContentOverview | null>(null)
  const [modsLoading, setModsLoading] = useState(true)
  const [modsError, setModsError] = useState(false)
  const [modQuery, setModQuery] = useState('')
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
  const filteredMods = (overview?.mods ?? []).filter((mod) =>
    `${mod.name} ${mod.fileName} ${mod.version ?? ''}`.toLocaleLowerCase().includes(modQuery.trim().toLocaleLowerCase())
  )

  useEffect(() => {
    setOverview(null)
    setModsError(false)
    setModQuery('')
  }, [selected?.id])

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
    setModsError(false)
    window.pleton.mods
      .overview(selected.id)
      .then((result) => {
        if (!cancelled) setOverview(result)
      })
      .catch((error) => {
        if (!cancelled) {
          setOverview(null)
          setModsError(true)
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

  const deleteMod = async (fileName: string, name: string) => {
    if (!selected) return false
    try {
      setOverview(await window.pleton.mods.delete(selected.id, fileName))
      pushToast({ kind: 'success', title: t('library.modDeleted'), message: name })
      return true
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
      return false
    }
  }

  const deleteInstalledPack = async (relativePath: string, name: string): Promise<boolean> => {
    if (!selected) return false
    setBusyId(relativePath)
    try {
      setInstanceContent(await window.pleton.profiles.removeContent(selected.id, relativePath))
      pushToast({ kind: 'success', title: t('library.packDeleted'), message: name })
      return true
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
      return false
    } finally {
      setBusyId(null)
    }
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

  const deletePack = async (pack: BedrockPack) => {
    try {
      await window.pleton.bedrock.deletePack(pack.folder, pack.type)
      setPacks((current) => current.filter((entry) => entry.folder !== pack.folder))
      await refreshBedrock()
      pushToast({ kind: 'success', title: t('library.packDeleted'), message: pack.name })
      return true
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
      return false
    }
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
      origin: 'instance',
      instanceId: selected?.id
    })
  }

  const bedrockContentWarning =
    selected?.edition === 'bedrock' && (!bedrock?.installed || !bedrock.contentReady)

  return (
    <div className="instance-library-embedded">
      {selected ? (
        <SlidingTabs className="tabs" label={t('library.content')}>
          {tabs.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={tab === entry.id}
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
        </SlidingTabs>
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
            {overview && overview.mods.length > 0 ? <div className="searchbar library-mod-search">
              <Search size={15} />
              <input value={modQuery} onChange={(event) => setModQuery(event.target.value)} placeholder={t('library.searchMods')} aria-label={t('library.searchMods')} />
            </div> : null}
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
              <DownloadButton size="sm" status={installingMissing ? 'downloading' : 'idle'} label={t('library.installMissing')} onStart={() => void installMissing()} />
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
            <ListSkeleton label={t('library.loadingContent')} />
          ) : modsError ? (
            <div className="notice warning"><AlertTriangle size={16} /><span className="grow">{t('library.loadModsFailed')}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReloadKey((key) => key + 1)}>{t('common.retry')}</button>
            </div>
          ) : !overview || overview.mods.length === 0 ? (
            <EmptyState
              title={t('library.modsEmpty')}
              body={t('library.modsEmptyBody')}
              action={
                <button type="button" className="btn btn-secondary" onClick={() => void importMods()}>
                  <Upload size={14} />
                  {t('library.importMods')}
                </button>
              }
            />
          ) : filteredMods.length === 0 ? (
            <div className="notice"><span className="grow">{t('library.noModMatches')}</span><button type="button" className="btn btn-ghost btn-sm" onClick={() => setModQuery('')}>{t('common.clear')}</button></div>
          ) : (
            <div className="mod-list">
              <div className="mod-list-heading" aria-hidden="true">
                <span>{t('library.modsTab')}</span><span>{t('common.version')}</span><span>{t('common.actions')}</span>
              </div>
              {filteredMods.map((mod) => {
                const missing = overview.missingDependencies.filter(
                  (dependency) => dependency.modName === mod.name
                )
                return (
                  <div key={mod.fileName} className={`mod-row ${mod.enabled ? '' : 'disabled'}`}>
                    <ModIcon mod={mod} />
                    <div className="mod-info">
                      <div className="mod-name">
                        {mod.name}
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
                      {mod.description ? <div className="mod-desc">{mod.description}</div> : null}
                      <div className="mod-file-meta">
                        <span className="mono">{mod.fileName}</span>
                        {mod.authors.length > 0 ? (
                          <span>
                            {t('common.by')} {mod.authors.join(', ')}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div className="mod-meta">
                      {mod.version ? <strong>{mod.version}</strong> : null}
                      {mod.loaderHint !== 'unknown' ? <span>{mod.loaderHint}</span> : null}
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
                      <HoldButton size="icon" description={`${t('common.delete')}: ${mod.name}`} disabled={busyId === mod.fileName} onConfirm={() => deleteMod(mod.fileName, mod.name)} />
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
        const packKind: ContentKind = tab === 'datapacks' ? 'datapack' : tab === 'resourcepacks' ? 'resourcepack' : 'shader'
        return items.length ? (
          <div className="mod-list">
            <div className="mod-list-heading" aria-hidden="true">
              <span>{t(`library.${tab}Tab`)}</span><span>{t('common.version')}</span><span>{t('common.actions')}</span>
            </div>
            {items.map((item) => {
              const displayName = item.title || item.fileName.replace(/\.zip$/i, '')
              return (
                <div key={item.relativePath} className="mod-row">
                  <PackIcon iconDataUrl={item.iconDataUrl} iconUrl={item.iconUrl} />
                  <div className="mod-info">
                    <div className="mod-name">{displayName}</div>
                    {item.description ? <div className="mod-desc">{item.description}</div> : null}
                    <div className="mod-file-meta">
                      <span className="mono">{item.fileName}</span>
                      {item.author ? (
                        <span>
                          {t('common.by')} {item.author}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="mod-meta">
                    {item.versionNumber ? <strong>{item.versionNumber}</strong> : null}
                    <span>{kindLabel(t, packKind)}</span>
                  </div>
                  <div className="mod-actions">
                    <HoldButton
                      size="icon"
                      description={`${t('common.delete')}: ${displayName}`}
                      disabled={busyId === item.relativePath}
                      onConfirm={() => deleteInstalledPack(item.relativePath, displayName)}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <EmptyState title={t('library.noInstalledContent')} body={t('library.noInstalledContentBody')} />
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
            <ListSkeleton label={t('library.loadingContent')} />
          ) : packs.length === 0 ? (
            <EmptyState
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
                  <HoldButton size="icon" description={`${t('common.delete')}: ${pack.name}`} onConfirm={() => deletePack(pack)} />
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
            <ListSkeleton label={t('library.loadingContent')} />
          ) : worlds.length === 0 ? (
            <EmptyState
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
