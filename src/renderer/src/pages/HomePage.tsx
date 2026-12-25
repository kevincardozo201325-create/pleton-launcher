import { useEffect, useMemo, useState } from 'react'
import { FolderOpen, Play, Plus } from 'lucide-react'
import type { ContentHit, InstanceContentOverview, ProfileInstallState } from '@shared/types'
import { useApp } from '../store/app'
import { useSettings } from '../lib/hooks'
import { useLocale, useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { formatBytes, formatPlaytime, timeAgo } from '../lib/format'
import { instanceSummary, isFavorite } from '../lib/content'
import { ContentCard } from '../components/ContentCard'
import { MinecraftNewsSection } from '../components/MinecraftNewsSection'
import { InstanceMenu } from '../components/InstanceMenu'
import { InstanceWorld } from '../components/InstanceArt'
import { ContentSkeleton } from '../components/ContentSkeleton'
import { worldTimeForHour } from '../lib/world'

export function HomePage() {
  const t = useT()
  const locale = useLocale()
  const settings = useSettings()
  const profiles = useApp((state) => state.profiles)
  const game = useApp((state) => state.game)
  const bedrock = useApp((state) => state.bedrock)
  const favorites = useApp((state) => state.favorites)
  const refreshBedrock = useApp((state) => state.refreshBedrock)
  const refreshFavorites = useApp((state) => state.refreshFavorites)
  const navigate = useApp((state) => state.navigate)
  const openModal = useApp((state) => state.openModal)
  const pushToast = useApp((state) => state.pushToast)

  const [selectedId, setSelectedId] = useState('')
  const [installState, setInstallState] = useState<ProfileInstallState | null>(null)
  const [content, setContent] = useState<InstanceContentOverview | null>(null)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [detailsError, setDetailsError] = useState(false)
  const [launching, setLaunching] = useState(false)
  const [featured, setFeatured] = useState<ContentHit[]>([])
  const [featuredLoading, setFeaturedLoading] = useState(false)
  const [worldTime, setWorldTime] = useState(() => worldTimeForHour(new Date().getHours()))
  const [maximized, setMaximized] = useState(false)
  useEffect(() => {
    void window.pleton.window.isMaximized().then(setMaximized)
    return window.pleton.events.onWindowMaximized(setMaximized)
  }, [])

  useEffect(() => {
    const update = () => setWorldTime(worldTimeForHour(new Date().getHours()))
    const timer = window.setInterval(update, 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const selected = profiles.find((profile) => profile.id === selectedId) ??
    profiles.find((profile) => profile.id === settings.defaultProfileId) ?? profiles[0] ?? null
  const orderedProfiles = useMemo(() => [...profiles].sort((a, b) => {
    if (a.id === selected?.id) return -1
    if (b.id === selected?.id) return 1
    return a.name.localeCompare(b.name, locale)
  }), [profiles, selected?.id, locale])

  useEffect(() => {
    void refreshBedrock()
  }, [refreshBedrock])

  useEffect(() => {
    setInstallState(null)
    setContent(null)
    setDetailsError(false)
    if (!selected) return

    let cancelled = false
    setDetailsLoading(true)
    const requests: Promise<void>[] = [
      window.pleton.profiles.content(selected.id).then((result) => {
        if (!cancelled) setContent(result)
      })
    ]
    if (selected.edition === 'java') {
      requests.push(window.pleton.profiles.status(selected.id).then((result) => {
        if (!cancelled) setInstallState(result)
      }))
    }
    Promise.all(requests)
      .catch(() => { if (!cancelled) setDetailsError(true) })
      .finally(() => { if (!cancelled) setDetailsLoading(false) })
    return () => { cancelled = true }
  }, [selected?.id, selected?.edition, selected?.updatedAt])

  useEffect(() => {
    let cancelled = false
    if (!settings.editions.java) {
      setFeatured([])
      return
    }
    setFeaturedLoading(true)
    window.pleton.content.search({
      provider: 'modrinth', edition: 'java', kind: 'modpack', query: '',
      gameVersion: null, loader: null, sort: 'downloads', offset: 0, limit: 4
    }).then((result) => {
      if (!cancelled) setFeatured(result.hits)
    }).catch(() => {
      if (!cancelled) setFeatured([])
    }).finally(() => {
      if (!cancelled) setFeaturedLoading(false)
    })
    return () => { cancelled = true }
  }, [settings.editions.java])

  const launch = async () => {
    if (!selected) return
    setLaunching(true)
    try {
      if (selected.edition === 'bedrock') await useApp.getState().launchBedrock()
      else await window.pleton.game.launchJava(selected.id)
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setLaunching(false)
    }
  }

  const toggleFavorite = async (hit: ContentHit) => {
    const favorite = isFavorite(favorites, hit.provider, hit.id)
    try {
      await window.pleton.content.toggleFavorite({
        provider: hit.provider, id: hit.id, title: hit.title,
        description: hit.description, iconUrl: hit.iconUrl,
        kind: hit.kind, edition: 'java', addedAt: Date.now()
      }, !favorite)
      await refreshFavorites()
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    }
  }

  const running = Boolean(selected && game.running && game.profileId === selected.id)
  const version = selected?.java?.versionId ?? (selected?.edition === 'bedrock' ? bedrock?.version : null)
  // Only speak up when something stops the instance from launching normally.
  const installWarning = selected?.edition === 'bedrock'
    ? (bedrock && !bedrock.installed ? t('home.installMissing') : null)
    : detailsError && !installState
      ? t('home.statusUnavailable')
      : installState && !installState.ready ? t('home.installIncompleteHelp') : null
  const modsCount = content
    ? content.mods.length
    : detailsLoading
      ? t('common.loading')
      : detailsError
        ? t('home.statusUnavailable')
        : 0

  return (
    <div className="page home-page">
      {selected ? (
        <section className={`home-hero${maximized ? ' home-hero--maximized' : ''}`} aria-labelledby="home-instance-title" data-maximized={maximized}>
          <InstanceWorld id={selected.id} view="wide" time={worldTime} />
          <button type="button" className="home-play" disabled={launching || game.running || (selected.edition === 'bedrock' && !bedrock?.installed)} onClick={() => void launch()}>
            {launching ? <span className="spinner" /> : <Play size={26} fill="currentColor" />}
            <span>
              <strong>{launching ? t('home.launching') : running ? t('home.running') : t('common.play')}</strong>
              <small>{instanceSummary(t, selected)}{selected.edition === 'bedrock' && version ? ` ${version}` : ''}</small>
            </span>
          </button>
          <div className="home-hero-bar">
            <div className="home-instance-copy">
              <h1 id="home-instance-title" title={selected.name}>{selected.name}</h1>
              <div className="home-instance-meta" aria-label={t('home.instanceDetails')}>
                <span>{t('home.lastPlayed')} <strong>{selected.lastPlayedAt ? timeAgo(selected.lastPlayedAt, locale) : t('home.neverPlayed')}</strong></span>
                <span>{t('home.totalPlaytime')} <strong>{formatPlaytime(selected.playTimeMs, locale)}</strong></span>
                <span>{t('common.mods')} <strong>{modsCount}</strong></span>
                {selected.java?.memoryMb ? <span>{t('home.memory')} <strong>{formatBytes(selected.java.memoryMb * 1024 * 1024, 0)}</strong></span> : null}
              </div>
              {installWarning ? <p className="home-install-warning">{installWarning}</p> : null}
            </div>
            <div className="home-instance-actions">
              {profiles.length > 1 ? <InstanceMenu profiles={orderedProfiles} selectedId={selected.id} onSelect={setSelectedId} /> : null}
              <button type="button" className="btn btn-glass" onClick={() => navigate({ page: 'instance', instanceId: selected.id })}>{t('home.manageInstance')}</button>
              <button type="button" className="btn btn-glass btn-square" onClick={() => void window.pleton.profiles.openFolder(selected.id)} title={t('common.openFolder')} aria-label={t('common.openFolder')}><FolderOpen size={17} /></button>
            </div>
          </div>
        </section>
      ) : (
        <section className="home-empty-instances">
          <h1>{t('home.emptyInstancesTitle')}</h1>
          <p>{t('home.emptyInstancesBody')}</p>
          <button type="button" className="btn btn-primary" onClick={() => openModal({ type: 'profile', edition: settings.defaultEdition })}><Plus size={16} />{t('profiles.newProfile')}</button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate({ page: 'profiles' })}>{t('home.viewInstances')}</button>
        </section>
      )}

      <MinecraftNewsSection collapsible={false} />

      <section className="section home-featured-section">
        <div className="section-header">
          <div className="section-title home-featured-title">{t('home.discoverModpacks')}<span className="home-section-source">{t('discover.providerModrinth')}</span></div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate({ page: 'discover' })}>{t('home.viewAll')}</button>
        </div>
        {!settings.editions.java ? <div className="empty"><div className="empty-title">{t('common.disabled')}</div></div> : featuredLoading ? <ContentSkeleton /> : featured.length === 0 ? <div className="empty"><div className="empty-title">{t('home.discoverEmpty')}</div></div> : (
          <div className="content-rows">
            {featured.map((hit) => <ContentCard key={`${hit.provider}-${hit.id}`} hit={hit} favorite={isFavorite(favorites, hit.provider, hit.id)} onOpen={() => navigate({ page: 'project', project: { provider: hit.provider, id: hit.id, kind: hit.kind }, origin: 'home' })} onInstall={() => openModal({ type: 'install', provider: hit.provider, projectId: hit.id, kind: hit.kind, edition: 'java' })} onToggleFavorite={() => void toggleFavorite(hit)} />)}
          </div>
        )}
      </section>
    </div>
  )
}
