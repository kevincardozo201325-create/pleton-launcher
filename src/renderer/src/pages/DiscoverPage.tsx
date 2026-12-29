import { useEffect, useMemo, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Globe2,
  Info,
  ArrowLeft,
  Search
} from 'lucide-react'
import type {
  ContentHit,
  ContentKind,
  ContentSearchResult,
  Edition,
  LoaderKind,
  ProviderId
} from '@shared/types'
import { LOADERS } from '@shared/catalog'
import { useApp } from '../store/app'
import { useSettings } from '../lib/hooks'
import { useLocale, useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { formatNumber } from '../lib/format'
import { useInstalledIn } from '../lib/installed'
import { ContentCard } from '../components/ContentCard'
import { ContentSkeleton } from '../components/ContentSkeleton'
import { EmptyState } from '../components/EmptyState'
import { Mascot } from '../components/Mascot'
import { isFavorite, kindOptions, instanceSummary } from '../lib/content'
import { canInstallDirect, installIntoInstance } from '../lib/instanceInstall'
import { MinecraftNewsSection } from '../components/MinecraftNewsSection'
import { Select } from '../components/Select'

interface DiscoverCache {
  instanceId?: string
  edition: Edition
  provider: ProviderId
  kind: ContentKind | 'all'
  query: string
  gameVersion: string
  loader: string
  sort: 'relevance' | 'downloads' | 'newest' | 'updated'
  offset: number
}

let cached: DiscoverCache | null = null

const LIMIT = 20

export function DiscoverPage() {
  const t = useT()
  const locale = useLocale()
  const settings = useSettings()
  const favorites = useApp((state) => state.favorites)
  const refreshFavorites = useApp((state) => state.refreshFavorites)
  const navigate = useApp((state) => state.navigate)
  const openModal = useApp((state) => state.openModal)
  const pushToast = useApp((state) => state.pushToast)
  const route = useApp((state) => state.route)
  const profiles = useApp((state) => state.profiles)
  const targetProfile = profiles.find((profile) => profile.id === route.instanceId && profile.edition === 'java' && profile.java) ?? null
  const installedIn = useInstalledIn(
    targetProfile ? [targetProfile] : profiles.filter((profile) => profile.edition === 'java' && profile.java)
  )
  const javaCount = targetProfile ? 1 : profiles.filter((profile) => profile.edition === 'java' && profile.java).length

  const initialEdition: Edition =
    targetProfile ? 'java' : cached?.edition ??
    (settings.editions[settings.defaultEdition]
      ? settings.defaultEdition
      : settings.editions.java
        ? 'java'
        : 'bedrock')

  const sameInstanceCache = cached && cached.instanceId === route.instanceId ? cached : null
  const [edition, setEdition] = useState<Edition>(initialEdition)
  const [provider] = useState<ProviderId>('modrinth')
  const [kind, setKind] = useState<ContentKind | 'all'>(
    targetProfile ? sameInstanceCache?.kind ?? 'mod' : cached?.kind ?? 'all'
  )
  const [query, setQuery] = useState(targetProfile ? '' : cached?.query ?? '')
  const [gameVersion, setGameVersion] = useState(targetProfile?.java?.versionId ?? cached?.gameVersion ?? '')
  const [loader, setLoader] = useState(
    targetProfile?.java?.loader && targetProfile.java.loader !== 'vanilla'
      ? targetProfile.java.loader
      : targetProfile
        ? ''
        : cached?.loader ?? ''
  )
  const [sort, setSort] = useState<DiscoverCache['sort']>(cached?.sort ?? 'relevance')
  const [offset, setOffset] = useState(cached?.offset ?? 0)
  const [result, setResult] = useState<ContentSearchResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [versions, setVersions] = useState<string[]>([])
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    cached = { instanceId: route.instanceId, edition, provider, kind, query, gameVersion, loader, sort, offset }
  }, [route.instanceId, edition, provider, kind, query, gameVersion, loader, sort, offset])

  useEffect(() => {
    document.querySelector('.main-scroll')?.scrollTo({ top: 0 })
  }, [offset])

  const canSearch = edition === 'java'
  // Inside an instance, results always match its Minecraft version and mod loader.
  const effectiveGameVersion = targetProfile?.java?.versionId ?? gameVersion
  const effectiveLoader =
    targetProfile?.java && (kind === 'mod' || kind === 'modpack') ? targetProfile.java.loader : loader

  useEffect(() => {
    let cancelled = false
    setVersions([])
    if (edition !== 'java') return
    window.pleton.content
      .suggestions(edition, provider)
      .then((suggestions) => {
        if (cancelled) return
        setVersions(suggestions.javaVersions)
      })
      .catch(() => {
        if (!cancelled) setVersions([])
      })
    return () => {
      cancelled = true
    }
  }, [edition, provider])

  useEffect(() => {
    if (!canSearch) {
      setResult(null)
      setLoading(false)
      setError(null)
      return
    }
    let cancelled = false
    const timer = window.setTimeout(() => {
      setLoading(true)
      setError(null)
      window.pleton.content
        .search({
          provider,
          edition,
          kind,
          query: query.trim(),
          gameVersion: effectiveGameVersion || null,
          loader: (effectiveLoader || null) as LoaderKind | null,
          sort,
          offset,
          limit: LIMIT
        })
        .then((searchResult) => {
          if (!cancelled) setResult(searchResult)
        })
        .catch((searchError) => {
          if (!cancelled) {
            setResult(null)
            setError(friendlyError(searchError, t))
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, query.trim() ? 350 : 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [provider, edition, kind, query, effectiveGameVersion, effectiveLoader, sort, offset, canSearch, reloadKey, t])

  const kinds = useMemo(() => kindOptions(t, edition), [t, edition])
  const showLoader =
    edition === 'java' && (kind === 'mod' || kind === 'modpack')

  const changeEdition = (next: Edition) => {
    setEdition(next)
    setKind('all')
    setGameVersion('')
    setLoader('')
    setOffset(0)
    setResult(null)
  }

  const toggleFavorite = async (hit: ContentHit) => {
    const favorite = isFavorite(favorites, hit.provider, hit.id)
    try {
      await window.pleton.content.toggleFavorite(
        {
          provider: hit.provider,
          id: hit.id,
          title: hit.title,
          description: hit.description,
          iconUrl: hit.iconUrl,
          kind: hit.kind,
          edition,
          addedAt: Date.now()
        },
        !favorite
      )
      await refreshFavorites()
    } catch (favoriteError) {
      pushToast({ kind: 'error', title: friendlyError(favoriteError, t) })
    }
  }

  const total = result?.total ?? 0
  const from = total === 0 ? 0 : offset + 1
  const to = Math.min(offset + LIMIT, total)

  const providerLabelText = t('discover.providerModrinth')

  return (
    <div className="page">
      <h1 className="sr-only">{t('discover.title')}</h1>
      {targetProfile ? (
        <section className="instance-direct-banner">
          <div className="instance-direct-icon"><span>{targetProfile.name.slice(0, 1).toUpperCase()}</span></div>
          <div className="instance-direct-info">
            <strong>{t('install.installToInstance', { name: targetProfile.name })}</strong>
            <span>{instanceSummary(t, targetProfile)}</span>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate({ page: 'instance', instanceId: targetProfile.id })}>
            <ArrowLeft size={14} /> {t('discover.backToInstance')}
          </button>
        </section>
      ) : null}

      {edition === 'bedrock' ? (
        <div className="notice accent">
          <Globe2 size={16} />
          <span>{t('discover.bedrockUnavailable')}</span>
        </div>
      ) : null}

      <div className="filter-bar">
        {!targetProfile && settings.editions.java && settings.editions.bedrock ? (
          <div className="segmented">
            {(['java', 'bedrock'] as const).map((entry) => (
              <button key={entry} type="button" className={`segment ${edition === entry ? 'active' : ''}`} aria-pressed={edition === entry} onClick={() => changeEdition(entry)}>
                {t(`edition.${entry}Short`)}
              </button>
            ))}
          </div>
        ) : null}
        <div className="searchbar">
          <Search size={18} />
          <input
            value={query}
            placeholder={t('discover.placeholder')}
            onChange={(event) => {
              setQuery(event.target.value)
              setOffset(0)
            }}
          />
          {query ? (
            <button
              type="button"
              className="icon-btn"
              aria-label={t('common.clear')}
              onClick={() => {
                setQuery('')
                setOffset(0)
              }}
            >
              ×
            </button>
          ) : null}
          <Select
            className="searchbar-scope"
            value={kind}
            aria-label={t('discover.kindFilter')}
            onChange={(value) => {
              const next = value as ContentKind | 'all'
              setKind(next)
              setOffset(0)
              if (next !== 'mod' && next !== 'modpack') setLoader('')
            }}
          >
            <option value="all">{t('common.all')}</option>
            {kinds.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.label}
              </option>
            ))}
          </Select>
        </div>
        {!targetProfile && versions.length > 0 ? (
          <Select
            className="filter-select"
            value={gameVersion}
            onChange={(value) => {
              setGameVersion(value)
              setOffset(0)
            }}
            aria-label={t('discover.versionFilter')}
          >
            <option value="">{t('discover.versionFilter')}</option>
            {versions.map((version) => (
              <option key={version} value={version}>
                {version}
              </option>
            ))}
          </Select>
        ) : null}
        {!targetProfile && showLoader ? (
          <Select
            className="filter-select"
            value={loader}
            onChange={(value) => {
              setLoader(value)
              setOffset(0)
            }}
            aria-label={t('discover.loaderFilter')}
          >
            <option value="">{t('discover.loaderFilter')}</option>
            {LOADERS.filter((entry) => entry.id !== 'vanilla').map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.label}
              </option>
            ))}
          </Select>
        ) : null}
        <Select
          className="filter-select"
          value={sort}
          onChange={(value) => {
            setSort(value as DiscoverCache['sort'])
            setOffset(0)
          }}
          aria-label={t('common.sort')}
        >
          <option value="relevance">{t('discover.sortRelevance')}</option>
          <option value="downloads">{t('discover.sortDownloads')}</option>
          <option value="newest">{t('discover.sortNewest')}</option>
          <option value="updated">{t('discover.sortUpdated')}</option>
        </Select>
      </div>

      <div className="notice discover-notice">
        <Info size={16} />
        <span>{t('discover.thirdPartyNotice')}</span>
      </div>

      {edition === 'bedrock' ? (
        <EmptyState
          title={t('discover.bedrockUnavailableTitle')}
          body={t('discover.bedrockUnavailable')}
        />
      ) : loading && !result ? (
        <ContentSkeleton label={t('discover.loading')} />
      ) : error ? (
        <div className="empty">
          <Mascot spot="empty" mood="error" />
          <div className="empty-title">{t('discover.errorTitle')}</div>
          <p className="empty-body">{error || t('discover.errorBody')}</p>
          <button
            type="button"
            className="btn btn-secondary mt-10"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            {t('common.retry')}
          </button>
        </div>
      ) : result && result.hits.length === 0 ? (
        <EmptyState
          title={t('common.noResults')}
          body={t('discover.noResultsBody')}
        />
      ) : result ? (
        <>
          <div className="split" style={{ marginBottom: 12 }}>
            <span className="hint">
              {t('discover.showing', {
                from: formatNumber(from, locale),
                to: formatNumber(to, locale),
                total: formatNumber(total, locale)
              })}
            </span>
            {loading ? <span className="spinner sm" /> : null}
          </div>
          <div className="content-rows">
            {result.hits.map((hit) => {
              const holders = edition === 'java' ? installedIn(hit.kind, hit.id) : []
              const everywhere = holders.length > 0 && holders.length === javaCount
              return (
              <ContentCard
                key={`${hit.provider}-${hit.id}`}
                installed={everywhere}
                installedIn={everywhere ? undefined : holders.map((profile) => profile.name).join(', ')}
                hit={hit}
                favorite={isFavorite(favorites, hit.provider, hit.id)}
                onOpen={() =>
                  navigate({
                    page: 'project',
                    project: { provider: hit.provider, id: hit.id, edition, kind: hit.kind },
                    origin: 'discover',
                    instanceId: route.instanceId
                  })
                }
                onInstall={() => {
                  if (targetProfile && canInstallDirect(hit.kind)) {
                    void installIntoInstance({
                      provider: hit.provider,
                      projectId: hit.id,
                      kind: hit.kind,
                      profile: targetProfile,
                      t
                    })
                    return
                  }
                  openModal({
                    type: 'install',
                    provider: hit.provider,
                    projectId: hit.id,
                    kind: hit.kind,
                    edition,
                    targetProfileId: route.instanceId
                  })
                }}
                onToggleFavorite={() => void toggleFavorite(hit)}
              />
              )
            })}
          </div>
          <div className="pagination">
            <span>{t('discover.attribution', { provider: providerLabelText })}</span>
            <div className="pagination-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={offset === 0 || loading}
                onClick={() => setOffset(Math.max(0, offset - LIMIT))}
              >
                <ChevronLeft size={14} />
                {t('discover.previous')}
              </button>
              <span className="badge">{t('discover.page', { page: Math.floor(offset / LIMIT) + 1 })}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={to >= total || loading}
                onClick={() => setOffset(offset + LIMIT)}
              >
                {t('discover.nextPage')}
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </>
      ) : null}

      <MinecraftNewsSection />
    </div>
  )
}
