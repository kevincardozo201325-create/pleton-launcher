import { useEffect, useMemo, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Filter,
  Globe2,
  Hash,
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
import { ContentCard } from '../components/ContentCard'
import { ContentSkeleton } from '../components/ContentSkeleton'
import { EmptyState } from '../components/EmptyState'
import { isFavorite, kindOptions } from '../lib/content'
import { MinecraftNewsSection } from '../components/MinecraftNewsSection'

interface DiscoverCache {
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
  const pushToast = useApp((state) => state.pushToast)
  const route = useApp((state) => state.route)
  const profiles = useApp((state) => state.profiles)
  const targetProfile = profiles.find((profile) => profile.id === route.instanceId && profile.edition === 'java' && profile.java) ?? null

  const initialEdition: Edition =
    targetProfile ? 'java' : cached?.edition ??
    (settings.editions[settings.defaultEdition]
      ? settings.defaultEdition
      : settings.editions.java
        ? 'java'
        : 'bedrock')

  const [edition, setEdition] = useState<Edition>(initialEdition)
  const [provider] = useState<ProviderId>('modrinth')
  const [kind, setKind] = useState<ContentKind | 'all'>(targetProfile ? 'mod' : cached?.kind ?? 'all')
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
    cached = { edition, provider, kind, query, gameVersion, loader, sort, offset }
  }, [edition, provider, kind, query, gameVersion, loader, sort, offset])

  const canSearch = edition === 'java'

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
          gameVersion: gameVersion || null,
          loader: (loader || null) as LoaderKind | null,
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
  }, [provider, edition, kind, query, gameVersion, loader, sort, offset, canSearch, reloadKey, t])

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
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('discover.title')}</h1>
          <p className="page-subtitle">{t('discover.subtitle')}</p>
        </div>
        <div className="page-actions">
          {!targetProfile && settings.editions.java && settings.editions.bedrock ? (
            <div className="segmented">
              <button
                type="button"
                className={`segment ${edition === 'java' ? 'active' : ''}`}
                onClick={() => changeEdition('java')}
              >
                {t('edition.javaShort')}
              </button>
              <button
                type="button"
                className={`segment ${edition === 'bedrock' ? 'active' : ''}`}
                onClick={() => changeEdition('bedrock')}
              >
                {t('edition.bedrockShort')}
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <div className="notice mt-16">
        <Info size={16} />
        <span>{t('discover.thirdPartyNotice')}</span>
      </div>

      {targetProfile ? (
        <section className="instance-direct-banner">
          <div className="instance-direct-icon"><span>{targetProfile.name.slice(0, 1).toUpperCase()}</span></div>
          <div className="instance-direct-info">
            <div className="eyebrow">{t('discover.directInstall')}</div>
            <strong>{targetProfile.name}</strong>
            <span>{targetProfile.java?.loader} · {targetProfile.java?.versionId}</span>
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

      <div className="filter-bar mt-16">
        <div className="searchbar search-expand">
          <Search size={15} />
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
        </div>
        {versions.length > 0 ? (
          <select
            className="filter-select"
            value={gameVersion}
            onChange={(event) => {
              setGameVersion(event.target.value)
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
          </select>
        ) : null}
        {showLoader ? (
          <select
            className="filter-select"
            value={loader}
            onChange={(event) => {
              setLoader(event.target.value)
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
          </select>
        ) : null}
        <select
          className="filter-select"
          value={sort}
          onChange={(event) => {
            setSort(event.target.value as DiscoverCache['sort'])
            setOffset(0)
          }}
          aria-label={t('common.sort')}
        >
          <option value="relevance">{t('discover.sortRelevance')}</option>
          <option value="downloads">{t('discover.sortDownloads')}</option>
          <option value="newest">{t('discover.sortNewest')}</option>
          <option value="updated">{t('discover.sortUpdated')}</option>
        </select>
      </div>

      <div className="chip-row" style={{ marginBottom: 18 }}>
        <button
          type="button"
          className={`chip ${kind === 'all' ? 'active' : ''}`}
          onClick={() => {
            setKind('all')
            setOffset(0)
          }}
        >
          <Filter size={12} />
          {t('common.all')}
        </button>
        {kinds.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={`chip ${kind === entry.id ? 'active' : ''}`}
            title={entry.description}
            onClick={() => {
              setKind(entry.id)
              setOffset(0)
              if (entry.id !== 'mod' && entry.id !== 'modpack') setLoader('')
            }}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {edition === 'bedrock' ? (
        <EmptyState
          icon={<Globe2 size={20} />}
          title={t('discover.bedrockUnavailableTitle')}
          body={t('discover.bedrockUnavailable')}
        />
      ) : loading && !result ? (
        <ContentSkeleton label={t('discover.loading')} />
      ) : error ? (
        <div className="empty">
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
          icon={<Hash size={20} />}
          title={t('common.noResults')}
          body={t('discover.errorBody')}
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
          <div className="content-grid">
            {result.hits.map((hit) => (
              <ContentCard
                key={`${hit.provider}-${hit.id}`}
                hit={hit}
                favorite={isFavorite(favorites, hit.provider, hit.id)}
                onOpen={() =>
                  navigate({
                    page: 'project',
                    project: { provider: hit.provider, id: hit.id, edition },
                    origin: 'discover',
                    instanceId: route.instanceId
                  })
                }
                onToggleFavorite={() => void toggleFavorite(hit)}
              />
            ))}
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
