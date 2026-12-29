import { useEffect, useMemo, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize from 'rehype-sanitize'
import remarkGfm from 'remark-gfm'
import { Check,
  ArrowLeft,
  Code2,
  Download,
  ExternalLink,
  Globe2,
  MessageSquare,
  Star
} from 'lucide-react'
import type { ContentProject, ContentVersion, Edition, ProviderId } from '@shared/types'
import { useApp } from '../store/app'
import { useLocale, useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { ListSkeleton, ProjectSkeleton } from '../components/ContentSkeleton'
import { DownloadButton } from '../components/DownloadButton'
import { useInstalledIn } from '../lib/installed'
import { isDownloadOf, useDownloadState } from '../lib/projectDownload'
import { formatBytes, formatCompact, formatDate, timeAgo } from '../lib/format'
import {
  editionForKind,
  favoriteFromProject,
  isFavorite,
  loaderShortLabel,
  providerLabel
} from '../lib/content'
import { canInstallDirect, installIntoInstance } from '../lib/instanceInstall'

function resolveUrl(href: string | undefined, base: string | undefined): string | undefined {
  if (!href) return undefined
  if (/^(https?:|data:|mailto:)/i.test(href)) return href
  try {
    return new URL(href, base).toString()
  } catch {
    return undefined
  }
}

function htmlToText(html: string): string {
  const normalized = html
    .replace(/<\s*br\s*\/?\s*>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>/gi, '\n')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
  const doc = new DOMParser().parseFromString(normalized, 'text/html')
  return (doc.body.textContent ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function ProjectPage() {
  const t = useT()
  const locale = useLocale()
  const route = useApp((state) => state.route)
  const navigate = useApp((state) => state.navigate)
  const favorites = useApp((state) => state.favorites)
  const refreshFavorites = useApp((state) => state.refreshFavorites)
  const openModal = useApp((state) => state.openModal)
  const pushToast = useApp((state) => state.pushToast)
  const profiles = useApp((state) => state.profiles)

  const target = route.project
  const targetProfile =
    profiles.find(
      (profile) => profile.id === route.instanceId && profile.edition === 'java' && profile.java
    ) ?? null
  const javaProfiles = profiles.filter((profile) => profile.edition === 'java' && profile.java)
  const installedIn = useInstalledIn(targetProfile ? [targetProfile] : javaProfiles)
  const provider = (target?.provider ?? 'modrinth') as ProviderId
  const projectId = target?.id ?? ''
  const routeEdition = target?.edition

  const [project, setProject] = useState<ContentProject | null>(null)
  const download = useDownloadState(isDownloadOf(project?.title ?? ''))
  const [versions, setVersions] = useState<ContentVersion[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [versionsLoading, setVersionsLoading] = useState(false)
  const [versionsError, setVersionsError] = useState<string | null>(null)
  const [showAllVersions, setShowAllVersions] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [bodyExpanded, setBodyExpanded] = useState(false)

  useEffect(() => {
    if (!target) return
    let cancelled = false
    setLoading(true)
    setError(null)
    setProject(null)
    setVersions([])
    setBodyExpanded(false)
    window.pleton.content
      .project(provider, projectId)
      .then((result) => {
        if (!cancelled) {
          setProject(result)
          setLoading(false)
        }
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(friendlyError(loadError, t))
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [provider, projectId, target, t, reloadKey])

  useEffect(() => {
    if (!project) return
    let cancelled = false
    setVersionsLoading(true)
    setVersionsError(null)
    setShowAllVersions(false)
    const projectKind = target?.kind ?? project.kind
    window.pleton.content
      .versions({
        provider,
        projectId: project.id,
        edition: routeEdition ?? editionForKind(projectKind),
        gameVersion: null,
        loader: null,
        kind: projectKind
      })
      .then((list) => {
        if (!cancelled) setVersions(list)
      })
      .catch((loadError) => {
        if (!cancelled) setVersionsError(friendlyError(loadError, t))
      })
      .finally(() => {
        if (!cancelled) setVersionsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [provider, project, routeEdition, target?.kind, t])

  const categories = useMemo(() => {
    if (!project) return []
    return [...new Set(project.categories)].slice(0, 10)
  }, [project])

  const bodyText = useMemo(() => {
    if (!project) return ''
    if (project.bodyFormat === 'html') return htmlToText(project.body)
    return project.body
  }, [project])

  if (!target) {
    return (
      <div className="page">
        <div className="empty">
          <div className="empty-title">{t('project.notFound')}</div>
          <button
            type="button"
            className="btn btn-secondary mt-10"
            onClick={() => navigate({ page: 'discover' })}
          >
            {t('common.back')}
          </button>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="page">
        <button type="button" className="btn btn-ghost btn-sm" style={{ marginBottom: 14 }}
          onClick={() => navigate({ page: route.origin ?? 'discover', instanceId: route.instanceId })}>
          <ArrowLeft size={14} />{t('common.back')}
        </button>
        <ProjectSkeleton label={t('project.loading')} />
      </div>
    )
  }

  if (error || !project) {
    return (
      <div className="page">
        <div className="empty">
          <div className="empty-title">{t('project.notFound')}</div>
          <p className="empty-body">{error ?? t('project.notFoundBody')}</p>
          <div className="row mt-10">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setReloadKey((key) => key + 1)}
            >
              {t('common.retry')}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => navigate({ page: route.origin ?? 'discover' })}
            >
              {t('common.back')}
            </button>
          </div>
        </div>
      </div>
    )
  }

  const favorite = isFavorite(favorites, project.provider, project.id)
  const effectiveKind = target?.kind ?? project.kind
  const projectEdition: Edition = routeEdition ?? editionForKind(effectiveKind)
  const visibleVersions = showAllVersions ? versions : versions.slice(0, 25)
  const body = bodyText || ''
  const truncated = body.length > 12000
  const shownBody = truncated && !bodyExpanded ? `${body.slice(0, 12000)}…` : body

  const holders = projectEdition === 'java' ? installedIn(effectiveKind, project.id) : []
  const everywhere = holders.length > 0 && holders.length === (targetProfile ? 1 : javaProfiles.length)

  const startInstall = (versionId?: string) => {
    if (everywhere) return
    if (targetProfile && canInstallDirect(effectiveKind)) {
      void installIntoInstance({
        provider: project.provider,
        projectId: project.id,
        kind: effectiveKind,
        profile: targetProfile,
        preferredVersionId: versionId,
        t
      })
      return
    }
    openModal({
      type: 'install',
      provider: project.provider,
      projectId: project.id,
      kind: effectiveKind,
      versionId,
      edition: projectEdition,
      targetProfileId: route.instanceId
    })
  }

  const toggleFavorite = async () => {
    try {
      await window.pleton.content.toggleFavorite(
        favoriteFromProject(project, projectEdition, effectiveKind),
        !favorite
      )
      await refreshFavorites()
    } catch (favoriteError) {
      pushToast({ kind: 'error', title: friendlyError(favoriteError, t) })
    }
  }

  return (
    <div className="page">
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        style={{ marginBottom: 14 }}
        onClick={() => navigate({ page: route.origin ?? 'discover', instanceId: route.instanceId })}
      >
        <ArrowLeft size={14} />
        {t('common.back')}
      </button>

      <section className="project-hero">
        {project.iconUrl ? (
          <img className="project-icon" src={project.iconUrl} alt="" />
        ) : (
          <div className="project-icon fallback">{project.title.slice(0, 1).toUpperCase()}</div>
        )}
        <div className="project-info">
          <h1 className="project-title">{project.title}</h1>
          <div className="project-sub">
            <span className="muted">
              {t('common.by')} {project.author}, {providerLabel(t, project.provider)}
            </span>
          </div>
          <p className="page-subtitle" style={{ marginTop: 10 }}>
            {project.description}
          </p>
          <div className="project-stats">
            <div className="project-stat">
              <strong>{formatCompact(project.downloads, locale)}</strong>
              {t('common.downloadsCount')}
            </div>
            {project.follows !== undefined ? (
              <div className="project-stat">
                <strong>{formatCompact(project.follows, locale)}</strong>
                {t('common.followers')}
              </div>
            ) : null}
            <div className="project-stat">
              <strong>{formatDate(project.updated, locale)}</strong>
              {t('common.updated')}
            </div>
            <div className="project-stat">
              <strong>{project.license || '—'}</strong>
              {t('common.license')}
            </div>
          </div>
        </div>
        <div className="project-actions">
          {everywhere ? (
            <button type="button" className="btn btn-secondary" disabled>
              <Check size={15} aria-hidden="true" />{t('common.installed')}
            </button>
          ) : (
            <DownloadButton
              status={download.status}
              progress={download.progress}
              label={t('project.install')}
              description={`${t('project.install')}: ${project.title}`}
              onStart={() => startInstall()}
              onCancel={download.cancellable && download.id ? () => void window.pleton.downloads.cancel(download.id as string) : undefined}
            />
          )}
          {holders.length > 0 && !everywhere ? (
            <span className="hint">{t('common.installedIn', { names: holders.map((profile) => profile.name).join(', ') })}</span>
          ) : null}
          <button type="button" className="btn btn-secondary" onClick={() => void toggleFavorite()}>
            <Star size={15} fill={favorite ? 'currentColor' : 'none'} />
            {favorite ? t('project.unfavorite') : t('project.favorite')}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            title={t('project.openWebsite')}
            onClick={() => void window.pleton.shell.openExternal(project.url)}
          >
            <ExternalLink size={16} />
          </button>
        </div>
      </section>

      <div className="project-layout">
        <div className="stack" style={{ gap: 20 }}>
          {project.gallery.length > 0 ? (
            <div className="panel">
              <div className="panel-title">
                {t('project.gallery')}
              </div>
              <div className="gallery">
                {project.gallery.map((image, index) => {
                  const src = resolveUrl(image.url, project.url)
                  return src ? (
                    <img key={`${src}-${index}`} src={src} alt={image.title ?? ''} loading="lazy" />
                  ) : null
                })}
              </div>
            </div>
          ) : null}

          <div className="panel">
            <div className="panel-title">
              {t('project.about')}
            </div>
            {project.bodyFormat === 'html' ? (
              <div className="markdown" style={{ whiteSpace: 'pre-wrap' }}>
                {shownBody || '—'}
              </div>
            ) : (
              <div className="markdown">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  rehypePlugins={[rehypeRaw, rehypeSanitize]}
                  components={{
                    a: ({ href, children }) => (
                      <a
                        href={href}
                        onClick={(event) => {
                          event.preventDefault()
                          const url = resolveUrl(href, project.url)
                          if (url) void window.pleton.shell.openExternal(url)
                        }}
                      >
                        {children}
                      </a>
                    ),
                    img: ({ src, alt }) => {
                      const url = resolveUrl(src, project.url)
                      return url ? <img src={url} alt={alt ?? ''} loading="lazy" /> : null
                    }
                  }}
                >
                  {shownBody || `*${t('project.galleryEmpty')}*`}
                </ReactMarkdown>
              </div>
            )}
            {truncated ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm mt-10"
                onClick={() => setBodyExpanded((expanded) => !expanded)}
              >
                {bodyExpanded ? t('common.showLess') : t('common.showMore')}
              </button>
            ) : null}
          </div>

          <div className="panel">
            <div className="panel-title">
              {t('project.categories')}
            </div>
            <div className="chip-row">
              {categories.length === 0 ? (
                <span className="faint small">—</span>
              ) : (
                categories.map((category) => (
                  <span key={category} className="tag">
                    {category}
                  </span>
                ))
              )}
            </div>
            <div className="divider" />
            <div className="row wrap" style={{ gap: 8 }}>
              {project.sourceUrl ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void window.pleton.shell.openExternal(project.sourceUrl as string)}
                >
                  <Code2 size={13} />
                  {t('project.source')}
                </button>
              ) : null}
              {project.issuesUrl ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void window.pleton.shell.openExternal(project.issuesUrl as string)}
                >
                  <MessageSquare size={13} />
                  {t('project.issues')}
                </button>
              ) : null}
              {project.discordUrl ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void window.pleton.shell.openExternal(project.discordUrl as string)}
                >
                  <Globe2 size={13} />
                  Discord
                </button>
              ) : null}
              {project.wikiUrl ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void window.pleton.shell.openExternal(project.wikiUrl as string)}
                >
                  Wiki
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="stack" style={{ gap: 20 }}>
          <div className="panel">
            <div className="section-header" style={{ marginBottom: 10 }}>
              <div className="panel-title" style={{ marginBottom: 0 }}>
                {t('project.versions')}
              </div>
              {versions.length > 0 ? (
                <span className="badge">
                  {versions.length === 1
                    ? t('project.versionCountOne')
                    : t('project.versionCount', { count: versions.length })}
                </span>
              ) : null}
            </div>
            {versionsLoading ? (
              <ListSkeleton label={t('common.loading')} />
            ) : versionsError ? (
              <div className="notice danger">{versionsError}</div>
            ) : versions.length === 0 ? (
              <div className="version-empty">
                <div>{t('project.noVersions')}</div>
                <div className="mt-6">{t('project.noVersionsBody')}</div>
              </div>
            ) : (
              <>
                <div className="version-list">
                  {visibleVersions.map((version) => (
                    <div
                      key={version.id}
                      className="version-item"
                      role="button"
                      tabIndex={0}
                      onClick={() => startInstall(version.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          startInstall(version.id)
                        }
                      }}
                    >
                      <div className="version-item-top">
                        <span className="version-item-name">
                          {version.versionNumber || version.name}
                        </span>
                        <span
                          className={`badge ${version.channel === 'release' ? '' : 'badge-warning'}`}
                        >
                          {version.channel}
                        </span>
                      </div>
                      <div className="version-item-meta">
                        <span className="tag">{formatBytes(version.fileSize)}</span>
                        <span className="tag">{timeAgo(version.datePublished, locale)}</span>
                        {version.gameVersions.slice(0, 3).map((entry) => (
                          <span key={entry} className="tag">
                            {entry}
                          </span>
                        ))}
                        {version.loaders.slice(0, 2).map((entry) => (
                          <span key={entry} className="tag">
                            {loaderShortLabel(entry)}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                {versions.length > 25 ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm mt-10"
                    onClick={() => setShowAllVersions((show) => !show)}
                  >
                    {showAllVersions ? t('common.showLess') : t('project.showAllVersions')}
                  </button>
                ) : null}
              </>
            )}
          </div>

          <div className="panel">
            <div className="panel-title">
              {t('project.compatibleVersions')}
            </div>
            <div className="chip-row">
              {[...new Set(versions.flatMap((version) => version.gameVersions))]
                .slice(0, 12)
                .map((version) => (
                  <span key={version} className="tag">
                    {version}
                  </span>
                ))}
              {versions.length === 0 ? <span className="faint small">—</span> : null}
            </div>
            <div className="divider" />
            <div className="hint">
              {project.provider === 'modrinth'
                ? t('project.attributionModrinth')
                : t('project.attributionCurseForge')}
            </div>
            <div className="hint mt-10">
              {t('project.thirdPartyNotice', {
                provider: project.provider === 'modrinth' ? 'Modrinth' : 'CurseForge'
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
