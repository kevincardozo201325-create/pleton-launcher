import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Box, Boxes, Clock3, FolderOpen, Layers, Play, Plus, RefreshCw, Store } from 'lucide-react'
import type { ContentHit, InstanceContentOverview, Profile, ProfileInstallState } from '@shared/types'
import { useApp } from '../store/app'
import { useSettings } from '../lib/hooks'
import { useLocale, useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { formatPlaytime, timeAgo } from '../lib/format'
import { loaderShortLabel, isFavorite } from '../lib/content'
import { ContentCard } from '../components/ContentCard'
import { KrillionCard } from '../components/KrillionCard'
import { MinecraftNewsSection } from '../components/MinecraftNewsSection'

export function HomePage() {
  const t = useT()
  const locale = useLocale()
  const settings = useSettings()
  const profiles = useApp((state) => state.profiles)
  const game = useApp((state) => state.game)
  const bedrock = useApp((state) => state.bedrock)
  const favorites = useApp((state) => state.favorites)
  const refreshProfiles = useApp((state) => state.refreshProfiles)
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
  const [refreshing, setRefreshing] = useState(false)
  const [featured, setFeatured] = useState<ContentHit[]>([])
  const [featuredLoading, setFeaturedLoading] = useState(false)

  const selected = profiles.find((profile) => profile.id === selectedId) ??
    profiles.find((profile) => profile.id === settings.defaultProfileId) ?? profiles[0] ?? null
  const orderedProfiles = useMemo(() => [...profiles].sort((a, b) => {
    if (a.id === selected?.id) return -1
    if (b.id === selected?.id) return 1
    return a.name.localeCompare(b.name, locale)
  }), [profiles, selected?.id, locale])
  const totalPlaytime = profiles.reduce((sum, profile) => sum + profile.playTimeMs, 0)
  const javaCount = profiles.filter((profile) => profile.edition === 'java').length
  const bedrockCount = profiles.filter((profile) => profile.edition === 'bedrock').length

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
      if (selected.edition === 'bedrock') await window.pleton.game.launchBedrock()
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

  const refresh = async () => {
    setRefreshing(true)
    try {
      await Promise.all([refreshProfiles(), refreshBedrock(true)])
    } finally {
      setRefreshing(false)
    }
  }

  const running = Boolean(selected && game.running && game.profileId === selected.id)
  const loader = selected?.java ? loaderShortLabel(selected.java.loader) : null
  const version = selected?.java?.versionId ?? (selected?.edition === 'bedrock' ? bedrock?.version : null)
  const ready = selected?.edition === 'bedrock' ? Boolean(bedrock?.installed) : installState?.ready
  const itemCount = content
    ? content.mods.length + content.datapacks.length + content.resourcepacks.length + content.shaders.length
    : null

  return (
    <div className="page home-page">
      {selected ? (
        <section className="home-instance-header" aria-labelledby="home-instance-title">
          <div className="home-instance-main">
            <div className="home-instance-mark" aria-hidden="true">{selected.name.slice(0, 1).toUpperCase()}</div>
            <div className="home-instance-copy">
              <p className="home-kicker">{t('home.selectedInstance')}</p>
              <h1 id="home-instance-title">{selected.name}</h1>
              <p className="home-instance-subtitle">
                {selected.edition === 'java' ? t('edition.java') : t('edition.bedrock')}
                {version ? ` · ${version}` : ''}{loader ? ` · ${loader}` : ''}
              </p>
              <div className="home-instance-tags">
                {selected.edition === 'java' && loader ? <span>{loader}</span> : null}
                {version ? <span>{version}</span> : null}
                {selected.edition === 'java' && selected.java?.memoryMb ? <span>{selected.java.memoryMb} MB RAM</span> : null}
              </div>
            </div>
          </div>
          <div className="home-instance-actions">
            <button type="button" className="btn btn-secondary" onClick={() => void window.pleton.profiles.openFolder(selected.id)} title={t('common.openFolder')} aria-label={t('common.openFolder')}><FolderOpen size={17} /></button>
            <button type="button" className="btn btn-secondary" onClick={() => navigate({ page: 'instance', instanceId: selected.id })}>{t('home.manageInstance')} <ArrowRight size={15} /></button>
            <button type="button" className="btn btn-primary btn-lg" disabled={launching || game.running || (selected.edition === 'bedrock' && !bedrock?.installed)} onClick={() => void launch()}>
              {launching ? <span className="spinner sm" /> : <Play size={16} fill="currentColor" />}
              {launching ? t('home.launching') : running ? t('home.running') : t('common.play')}
            </button>
          </div>
        </section>
      ) : (
        <section className="home-empty-instances">
          <Box size={24} />
          <h1>{t('home.emptyInstancesTitle')}</h1>
          <p>{t('home.emptyInstancesBody')}</p>
          <button type="button" className="btn btn-primary" onClick={() => openModal({ type: 'profile', edition: settings.defaultEdition })}><Plus size={16} />{t('profiles.newProfile')}</button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate({ page: 'profiles' })}>{t('home.viewInstances')}</button>
        </section>
      )}

      <section className="home-metrics" aria-label={t('home.quickStats')}>
        <div className="home-metric"><span><Clock3 size={14} />{t('home.totalPlaytime')}</span><strong>{formatPlaytime(totalPlaytime, locale)}</strong></div>
        <div className="home-metric"><span><Layers size={14} />{t('home.profilesStat')}</span><strong>{profiles.length}</strong></div>
        <div className="home-metric"><span><Boxes size={14} />{t('home.javaProfiles')}</span><strong>{javaCount}</strong></div>
        <div className="home-metric"><span><Store size={14} />{t('home.bedrockProfiles')}</span><strong>{bedrockCount}</strong><small>{bedrock?.installed ? t('home.bedrockInstalled', { version: bedrock.version ?? '' }) : t('home.bedrockMissing')}</small></div>
      </section>

      {selected ? (
        <section className="home-instance-facts" aria-label={t('home.instanceDetails')}>
          <div><span>{t('home.loader')}</span><strong>{loader ?? t('home.notApplicable')}</strong></div>
          <div><span>{t('common.version')}</span><strong>{version ?? t('home.notAvailable')}</strong></div>
          <div><span>{t('home.lastPlayed')}</span><strong>{selected.lastPlayedAt ? timeAgo(selected.lastPlayedAt, locale) : t('home.neverPlayed')}</strong></div>
          <div><span>{t('home.installStatus')}</span><strong className={ready ? 'text-success' : ''}>{selected.edition === 'bedrock' ? (bedrock?.installed ? t('home.installReady') : t('home.installMissing')) : detailsLoading && !installState ? t('common.loading') : detailsError && !installState ? t('home.statusUnavailable') : installState ? (installState.ready ? t('home.installReady') : t('home.installIncomplete')) : t('home.statusUnavailable')}</strong></div>
          <div><span>{t('home.contentInstalled')}</span><strong>{detailsLoading && !content ? t('common.loading') : detailsError && !content ? t('home.statusUnavailable') : itemCount ?? 0}</strong></div>
        </section>
      ) : null}

      <KrillionCard />

      <MinecraftNewsSection collapsible={false} />

      <section className="section home-featured-section">
        <div className="section-header">
          <div><div className="section-title"><Boxes size={17} />{t('home.discoverModpacks')}</div><div className="section-subtitle">{t('home.featuredBody')}</div></div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate({ page: 'discover' })}>{t('home.viewAll')}<ArrowRight size={13} /></button>
        </div>
        {!settings.editions.java ? <div className="empty"><div className="empty-title">{t('common.disabled')}</div></div> : featuredLoading ? <div className="empty"><span className="spinner" /><span className="hint">{t('discover.loading')}</span></div> : featured.length === 0 ? <div className="empty"><div className="empty-title">{t('home.discoverEmpty')}</div></div> : (
          <div className="content-grid">
            {featured.map((hit) => <ContentCard key={`${hit.provider}-${hit.id}`} hit={hit} favorite={isFavorite(favorites, hit.provider, hit.id)} onOpen={() => navigate({ page: 'project', project: { provider: hit.provider, id: hit.id }, origin: 'home' })} onToggleFavorite={() => void toggleFavorite(hit)} />)}
          </div>
        )}
      </section>

      <section className="home-list-section" aria-labelledby="home-instances-title">
        <div className="home-list-heading">
          <div><h2 id="home-instances-title">{t('nav.profiles')}</h2><p>{t('home.instancesHint')}</p></div>
          <div className="home-list-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refresh()} disabled={refreshing}>{refreshing ? <span className="spinner sm" /> : <RefreshCw size={14} />}{t('common.refresh')}</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate({ page: 'profiles' })}>{t('home.viewInstances')}</button>
          </div>
        </div>
        <div className="home-instance-list">
          {orderedProfiles.map((profile: Profile) => {
            const active = profile.id === selected?.id
            const profileLoader = profile.java ? loaderShortLabel(profile.java.loader) : null
            const profileVersion = profile.java?.versionId ?? null
            return <button key={profile.id} type="button" className={`home-instance-row ${active ? 'active' : ''}`} aria-current={active ? 'true' : undefined} onClick={() => setSelectedId(profile.id)}>
              <span className="home-row-icon">{profile.icon ? <img src={profile.icon} alt="" /> : profile.name.slice(0, 1).toUpperCase()}</span>
              <span className="home-row-name">{profile.name}<small>{profile.edition === 'java' ? t('edition.javaShort') : t('edition.bedrockShort')}{profileVersion ? ` · ${profileVersion}` : ''}{profileLoader ? ` · ${profileLoader}` : ''}</small></span>
              <span className="home-row-last-played">{profile.lastPlayedAt ? timeAgo(profile.lastPlayedAt, locale) : t('home.neverPlayed')}</span><ArrowRight size={15} />
            </button>
          })}
          {profiles.length === 0 ? <button type="button" className="home-empty-row" onClick={() => openModal({ type: 'profile', edition: settings.defaultEdition })}><Plus size={16} />{t('profiles.newProfile')}</button> : null}
        </div>
      </section>
    </div>
  )
}
