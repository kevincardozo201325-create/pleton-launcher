import { useEffect, useMemo, useState } from 'react'
import {
  Boxes,
  Check,
  Download,
  RefreshCw,
  Search
} from 'lucide-react'
import type { JavaVersionInfo, Profile } from '@shared/types'
import { useApp } from '../store/app'
import { useSettings } from '../lib/hooks'
import { useLocale, useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { formatDate } from '../lib/format'
import { EmptyState } from '../components/EmptyState'
import { DownloadButton } from '../components/DownloadButton'
import { useDownloadState } from '../lib/projectDownload'

const TYPE_KEYS: Record<string, string> = {
  release: 'versions.versionTypeRelease',
  snapshot: 'versions.versionTypeSnapshot',
  old_beta: 'versions.versionTypeOldBeta',
  old_alpha: 'versions.versionTypeOldAlpha'
}

const RUNTIME_TARGETS = [8, 11, 17, 21, 25]
const PAGE_SIZE = 100

type TypeFilter = 'all' | 'release' | 'snapshot'

function profileCount(profiles: Profile[], versionId: string): number {
  return profiles.filter(
    (profile) => profile.edition === 'java' && profile.java?.versionId === versionId
  ).length
}

export function VersionsPage() {
  const t = useT()
  const locale = useLocale()
  const settings = useSettings()
  const showSnapshots = settings.java.showSnapshots
  const versions = useApp((state) => state.versions)
  const versionsLoading = useApp((state) => state.versionsLoading)
  const versionsError = useApp((state) => state.versionsError)
  const loadVersions = useApp((state) => state.loadVersions)
  const javaEnvironment = useApp((state) => state.javaEnvironment)
  const refreshJava = useApp((state) => state.refreshJava)
  const refreshProfiles = useApp((state) => state.refreshProfiles)
  const profiles = useApp((state) => state.profiles)
  const openModal = useApp((state) => state.openModal)
  const pushToast = useApp((state) => state.pushToast)

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [javaLoading, setJavaLoading] = useState(false)
  const [installingMajor, setInstallingMajor] = useState<number | null>(null)

  useEffect(() => {
    void loadVersions()
    void refreshJava()
  }, [loadVersions, refreshJava])

  useEffect(() => {
    setLimit(PAGE_SIZE)
  }, [typeFilter, search])

  useEffect(() => {
    if (!showSnapshots && typeFilter === 'snapshot') setTypeFilter('all')
  }, [showSnapshots, typeFilter])

  const manifest = versions?.manifest
  const installed = useMemo(() => new Set(versions?.installedVersions ?? []), [versions])

  const filtered = useMemo(() => {
    const list = manifest?.versions ?? []
    const query = search.trim().toLowerCase()
    return list.filter((version) => {
      if (!showSnapshots && version.type === 'snapshot') return false
      if (typeFilter !== 'all' && version.type !== typeFilter) return false
      if (query && !version.id.toLowerCase().includes(query)) return false
      return true
    })
  }, [manifest, typeFilter, search, showSnapshots])

  const visible = filtered.slice(0, limit)
  const latestRelease = useMemo(
    () => manifest?.versions.find((version) => version.id === manifest.latest.release) ?? null,
    [manifest]
  )
  const latestSnapshot = useMemo(
    () => manifest?.versions.find((version) => version.type === 'snapshot') ?? null,
    [manifest]
  )
  const summaryColumns = showSnapshots ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)'

  const managedMajors = new Set(
    (javaEnvironment?.managedRuntimes ?? []).map((runtime) => runtime.major)
  )

  const refreshAll = async () => {
    setJavaLoading(true)
    try {
      await Promise.all([loadVersions(true), refreshJava(), refreshProfiles()])
    } finally {
      setJavaLoading(false)
    }
  }

  const createProfile = (version: string) => {
    openModal({ type: 'profile', edition: 'java', versionId: version })
  }

  const runtimeDownload = useDownloadState((item) => item.kind === 'runtime')

  const installRuntime = async (major: number) => {
    if (installingMajor !== null) return
    setInstallingMajor(major)
    try {
      const runtime = await window.pleton.versions.installRuntime(major)
      await refreshJava()
      pushToast({
        kind: 'success',
        title: t('versions.javaInstalledToast', { version: runtime.version })
      })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setInstallingMajor(null)
    }
  }

  const typeLabel = (version: JavaVersionInfo): string =>
    t(TYPE_KEYS[version.type] ?? 'versions.versionTypeRelease')

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('versions.title')}</h1>
          <p className="page-subtitle">{t('versions.subtitle')}</p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={versionsLoading || javaLoading}
            onClick={() => void refreshAll()}
          >
            <RefreshCw
              size={15}
              className={versionsLoading || javaLoading ? 'spin' : undefined}
            />
            {t('versions.refresh')}
          </button>
        </div>
      </div>

      {manifest ? (
        <div
          className="summary-grid"
          style={{ gridTemplateColumns: summaryColumns }}
        >
          <div className="summary-tile">
            <div className="summary-label">{t('versions.latestRelease')}</div>
            <div className="summary-value">{manifest.latest.release}</div>
            {latestRelease ? (
              <div className="row mt-6" style={{ justifyContent: 'space-between' }}>
                <span className="hint">{formatDate(latestRelease.releaseTime, locale)}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => createProfile(latestRelease.id)}
                >
                  {t('versions.createProfile')}
                </button>
              </div>
            ) : null}
          </div>
          {showSnapshots ? (
          <div className="summary-tile">
            <div className="summary-label">{t('versions.latestSnapshot')}</div>
            <div className="summary-value">{latestSnapshot?.id ?? manifest.latest.snapshot}</div>
            {latestSnapshot ? (
              <div className="row mt-6" style={{ justifyContent: 'space-between' }}>
                <span className="hint">{formatDate(latestSnapshot.releaseTime, locale)}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => createProfile(latestSnapshot.id)}
                >
                  {t('versions.createProfile')}
                </button>
              </div>
            ) : null}
          </div>
          ) : null}
        </div>
      ) : null}

      <section className="section">
        <div className="section-header">
          <div>
            <div className="section-title">
              <Boxes size={18} />
              {t('versions.title')}
            </div>
            <div className="section-subtitle">
              {manifest
                ? t('versions.manifestCount', { count: filtered.length })
                : t('versions.loadingManifest')}
            </div>
          </div>
          <div className="row wrap">
            <div className="searchbar">
              <Search size={14} />
              <input
                value={search}
                placeholder={t('versions.searchVersions')}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="filter-bar">
          <div className="chip-row">
            <button
              type="button"
              className={`chip ${typeFilter === 'all' ? 'active' : ''}`}
              onClick={() => setTypeFilter('all')}
            >
              {t('common.all')}
            </button>
            <button
              type="button"
              className={`chip ${typeFilter === 'release' ? 'active' : ''}`}
              onClick={() => setTypeFilter('release')}
            >
              {t('versions.releases')}
            </button>
            {showSnapshots ? (
              <button
                type="button"
                className={`chip ${typeFilter === 'snapshot' ? 'active' : ''}`}
                onClick={() => setTypeFilter('snapshot')}
              >
                {t('versions.snapshots')}
              </button>
            ) : null}
          </div>
          <span className="hint right">
            {filtered.length > 0
              ? `${visible.length} / ${filtered.length}`
              : t('common.noResults')}
          </span>
        </div>

        {versionsLoading && !manifest ? (
          <div className="empty">
            <span className="spinner" />
            <span className="hint">{t('versions.loadingManifest')}</span>
          </div>
        ) : versionsError && !manifest ? (
          <EmptyState
            title={t('versions.manifestError')}
            body={versionsError}
            action={
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void loadVersions(true)}
              >
                <RefreshCw size={14} />
                {t('common.retry')}
              </button>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState title={t('common.noResults')} />
        ) : (
          <>
            <div className="version-table">
              <div className="version-row head">
                <span>{t('versions.versionColumn')}</span>
                <span>{t('versions.typeColumn')}</span>
                <span>{t('versions.releasedColumn')}</span>
                <span className="right">{t('common.actions')}</span>
              </div>
              {visible.map((version) => {
                const isInstalled = installed.has(version.id)
                const count = profileCount(profiles, version.id)
                return (
                  <div key={version.id} className="version-row">
                    <div className="version-id">
                      <span className="truncate">{version.id}</span>
                      {isInstalled ? (
                        <span className="badge badge-success">
                          <Check size={10} />
                          {t('versions.installedLabel')}
                        </span>
                      ) : null}
                    </div>
                    <div className="version-type">{typeLabel(version)}</div>
                    <div className="version-date">
                      {formatDate(version.releaseTime, locale)}
                    </div>
                    <div className="version-actions">
                      {count > 0 ? (
                        <span className="hint">
                          {count === 1
                            ? t('versions.profileCountOne')
                            : t('versions.profileCount', { count })}
                        </span>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        title={t('versions.createProfileTitle', { version: version.id })}
                        onClick={() => createProfile(version.id)}
                      >
                        {t('versions.createProfile')}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
            {visible.length < filtered.length ? (
              <div className="row center mt-16">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setLimit((value) => value + PAGE_SIZE)}
                >
                  {t('common.showMore')}
                </button>
              </div>
            ) : null}
          </>
        )}
      </section>

      <section className="settings-section">
        <div className="settings-section-head">
          <div className="grow">
            <div className="settings-section-title">{t('versions.javaRuntimes')}</div>
            <div className="settings-section-sub">{t('versions.javaRuntimesBody')}</div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={javaLoading}
            onClick={() => {
              setJavaLoading(true)
              void refreshJava().finally(() => setJavaLoading(false))
            }}
          >
            <RefreshCw size={13} className={javaLoading ? 'spin' : undefined} />
            {t('common.refresh')}
          </button>
        </div>

        {javaEnvironment ? (
          <>
            <div className="setting-row" style={{ alignItems: 'flex-start' }}>
              <div className="setting-info">
                <div className="setting-label">{t('versions.detected')}</div>
                <div className="setting-desc">{t('versions.installJavaHint')}</div>
              </div>
              <div className="setting-control" style={{ maxWidth: 520 }}>
                {RUNTIME_TARGETS.map((major) => {
                  const managed = managedMajors.has(major)
                  if (managed) return <span key={major} className="runtime-installed"><Check size={15} />Java {major}</span>
                  return (
                    <DownloadButton
                      key={major}
                      size="sm"
                      status={installingMajor === major ? 'downloading' : 'idle'}
                      progress={installingMajor === major ? runtimeDownload.progress : null}
                      label={t('versions.installJava', { major })}
                      disabled={installingMajor !== null && installingMajor !== major}
                      onStart={() => void installRuntime(major)}
                    />
                  )
                })}
              </div>
            </div>

            {(javaEnvironment.runtimes ?? []).length === 0 ? (
              <div className="notice warning mt-10">{t('settings.javaNotDetected')}</div>
            ) : (
              <div className="stack mt-10" style={{ gap: 8 }}>
                {javaEnvironment.runtimes.map((runtime) => (
                  <div key={`${runtime.source}-${runtime.path}`} className="account-row">
                    <div className="account-row-info">
                      <div className="account-row-name">
                        Java {runtime.major}
                        <span
                          className={`badge ${
                            runtime.source === 'managed'
                              ? 'badge-accent'
                              : runtime.source === 'custom'
                                ? 'badge-success'
                                : 'badge-java'
                          }`}
                        >
                          {runtime.source === 'managed'
                            ? t('versions.managed')
                            : runtime.source === 'custom'
                              ? t('versions.custom')
                              : t('versions.system')}
                        </span>
                        <span className="badge">{runtime.vendor}</span>
                      </div>
                      <div className="account-row-meta mono truncate">{runtime.path}</div>
                    </div>
                    <span className="hint mono">{runtime.version}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="row mt-10">
            <span className="spinner sm" />
            <span className="hint">{t('versions.loadingJava')}</span>
          </div>
        )}
      </section>
    </div>
  )
}
