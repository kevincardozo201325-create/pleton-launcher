import { useEffect, useMemo, useState } from 'react'
import { Check, Box, Folder, Globe2, Lock, AlertTriangle } from 'lucide-react'
import type {
  ContentKind,
  ContentProject,
  ContentVersion,
  Edition,
  ProviderId,
  WorldEntry
} from '@shared/types'
import { useApp } from '../store/app'
import { useSettings } from '../lib/hooks'
import { useLocale, useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { formatBytes, formatCompact, formatDate } from '../lib/format'
import { editionForKind, loaderShortLabel, providerLabel } from '../lib/content'
import { isDownloadOf, useDownloadState } from '../lib/projectDownload'
import { ListSkeleton } from './ContentSkeleton'
import { useInstalledIn } from '../lib/installed'
import { DownloadButton } from './DownloadButton'
import { Select } from './Select'

interface InstallModalProps {
  provider: ProviderId
  projectId: string
  kind: ContentKind
  preferredVersionId?: string
  preferredEdition?: Edition
  targetProfileId?: string
}

export function InstallModal({
  provider,
  projectId,
  kind,
  preferredVersionId,
  preferredEdition,
  targetProfileId
}: InstallModalProps) {
  const t = useT()
  const locale = useLocale()
  const settings = useSettings()
  const profiles = useApp((state) => state.profiles)
  const refreshProfiles = useApp((state) => state.refreshProfiles)
  const refreshDownloads = useApp((state) => state.refreshDownloads)
  const afterModpackInstalled = useApp((state) => state.afterModpackInstalled)
  const closeModal = useApp((state) => state.closeModal)
  const openModal = useApp((state) => state.openModal)
  const pushToast = useApp((state) => state.pushToast)

  const edition: Edition = preferredEdition ?? editionForKind(kind)
  const isModpack = kind === 'modpack'
  const isBedrock = edition === 'bedrock'

  const javaProfiles = useMemo(
    () => profiles.filter((profile) => profile.edition === 'java' && profile.java),
    [profiles]
  )
  const defaultProfile =
    javaProfiles.find((profile) => profile.id === settings.defaultProfileId) ?? javaProfiles[0]

  const [project, setProject] = useState<ContentProject | null>(null)
  const [projectError, setProjectError] = useState<string | null>(null)
  const [installAs, setInstallAs] = useState<ContentKind>(kind)
  const hybridModLoaders = ['fabric', 'forge', 'neoforge', 'quilt']
  const hybridProject =
    !isModpack &&
    !isBedrock &&
    Boolean(project?.loaders?.includes('datapack')) &&
    Boolean(project?.loaders?.some((loader) => hybridModLoaders.includes(loader)))
  const activeKind: ContentKind =
    hybridProject && (installAs === 'mod' || installAs === 'datapack') ? installAs : kind
  const [profileId, setProfileId] = useState<string>(targetProfileId ?? '')
  const [versions, setVersions] = useState<ContentVersion[]>([])
  const [selectedVersionId, setSelectedVersionId] = useState(preferredVersionId ?? '')
  const [versionsLoading, setVersionsLoading] = useState(false)
  const [versionsError, setVersionsError] = useState<string | null>(null)
  const [worlds, setWorlds] = useState<WorldEntry[]>([])
  const [worldFolder, setWorldFolder] = useState('')
  const [worldsLoading, setWorldsLoading] = useState(false)
  const [installDependencies, setInstallDependencies] = useState(true)
  const [busy, setBusy] = useState(false)
  const [installed, setInstalled] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    void refreshProfiles()
  }, [refreshProfiles])

  useEffect(() => {
    if (isBedrock || isModpack) return
    if (targetProfileId) {
      if (profileId !== targetProfileId) setProfileId(targetProfileId)
      return
    }
    if (!profileId && defaultProfile) setProfileId(defaultProfile.id)
  }, [defaultProfile, isBedrock, isModpack, profileId, targetProfileId])

  useEffect(() => {
    let cancelled = false
    setProjectError(null)
    window.pleton.content
      .project(provider, projectId)
      .then((result) => {
        if (!cancelled) setProject(result)
      })
      .catch((error) => {
        if (!cancelled) setProjectError(friendlyError(error, t))
      })
    return () => {
      cancelled = true
    }
  }, [provider, projectId, t, reloadKey])

  useEffect(() => {
    if (isBedrock) return
    if (isModpack) return
    if (!profileId) {
      setVersions([])
      return
    }
    let cancelled = false
    const profile = profiles.find((entry) => entry.id === profileId)
    setVersionsLoading(true)
    setVersionsError(null)
    const filters =
      profile && profile.edition === 'java' && profile.java
        ? {
            gameVersion:
              activeKind === 'mod' || activeKind === 'datapack' || activeKind === 'resourcepack' || activeKind === 'shader'
                ? profile.java.versionId
                : null,
            loader: activeKind === 'mod' ? profile.java.loader : null
          }
        : { gameVersion: null, loader: null }
    window.pleton.content
      .versions({
        provider,
        projectId,
        edition,
        gameVersion: filters.gameVersion,
        loader: filters.loader,
        kind: activeKind
      })
      .then((list) => {
        if (cancelled) return
        setVersions(list)
        setSelectedVersionId((current) => {
          if (current && list.some((entry) => entry.id === current)) return current
          const preferred = preferredVersionId
            ? list.find((entry) => entry.id === preferredVersionId)
            : undefined
          return (preferred ?? list.find((entry) => entry.isPrimary) ?? list[0])?.id ?? ''
        })
      })
      .catch((error) => {
        if (!cancelled) {
          setVersions([])
          setVersionsError(friendlyError(error, t))
        }
      })
      .finally(() => {
        if (!cancelled) setVersionsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [provider, projectId, edition, activeKind, profileId, profiles, isBedrock, isModpack, preferredVersionId, t])

  useEffect(() => {
    if (!isModpack && !isBedrock) return
    let cancelled = false
    setVersionsLoading(true)
    setVersionsError(null)
    window.pleton.content
      .versions({
        provider,
        projectId,
        edition,
        gameVersion: null,
        loader: null,
        kind: activeKind
      })
      .then((list) => {
        if (cancelled) return
        setVersions(list)
        setSelectedVersionId((current) => {
          if (current && list.some((entry) => entry.id === current)) return current
          const preferred = preferredVersionId
            ? list.find((entry) => entry.id === preferredVersionId)
            : undefined
          return (preferred ?? list.find((entry) => entry.isPrimary) ?? list[0])?.id ?? ''
        })
      })
      .catch((error) => {
        if (!cancelled) {
          setVersions([])
          setVersionsError(friendlyError(error, t))
        }
      })
      .finally(() => {
        if (!cancelled) setVersionsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [provider, projectId, edition, isModpack, isBedrock, preferredVersionId, t])

  useEffect(() => {
    if (activeKind !== 'datapack' || !profileId) {
      setWorlds([])
      return
    }
    let cancelled = false
    setWorldsLoading(true)
    window.pleton.content
      .worlds(profileId)
      .then((list) => {
        if (cancelled) return
        setWorlds(list)
        setWorldFolder((current) =>
          current && list.some((world) => world.folder === current)
            ? current
            : list[0]?.folder ?? ''
        )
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
  }, [activeKind, profileId])

  const selectedVersion = versions.find((version) => version.id === selectedVersionId) ?? null
  const selectedProfile = profiles.find((profile) => profile.id === profileId) ?? null
  const installedIn = useInstalledIn(!isModpack && !isBedrock && selectedProfile ? [selectedProfile] : [])
  const repeated = Boolean(project) && installedIn(activeKind, project?.id ?? '', worldFolder).length > 0
  const modLoaders = (selectedVersion?.loaders ?? []).filter((loader) =>
    ['fabric', 'forge', 'quilt', 'neoforge'].includes(loader)
  )
  const modLoaderMismatch =
    activeKind === 'mod' &&
    !isBedrock &&
    Boolean(selectedProfile?.java) &&
    modLoaders.length > 0 &&
    !modLoaders.includes(selectedProfile?.java?.loader ?? 'vanilla')

  const download = useDownloadState(isDownloadOf(project?.title ?? ''))

  /** Leaves the finished state on screen for a moment before closing. */
  const finish = async () => {
    setBusy(false)
    setInstalled(true)
    await new Promise((resolve) => { window.setTimeout(resolve, 900) })
    closeModal()
  }

  const install = async () => {
    if (!project || busy || installed) return
    if (!isModpack && !isBedrock && !profileId) {
      setFormError(t('install.profileRequired'))
      return
    }
    if (activeKind === 'datapack' && !worldFolder) {
      setFormError(t('install.worldRequired'))
      return
    }
    if (!selectedVersionId) {
      setFormError(t('install.noVersions'))
      return
    }
    setBusy(true)
    setFormError(null)
    try {
      if (isModpack) {
        const result = await window.pleton.content.installModpack({
          provider,
          projectId,
          versionId: selectedVersionId,
          name: project.title,
          memoryMb: settings.java.defaultMemoryMb
        })
        await refreshDownloads()
        pushToast({
          kind: 'success',
          title: t('install.modpackSuccess'),
          message: t('install.modpackSuccessBody', { name: result.profileName })
        })
        await afterModpackInstalled(result)
        await finish()
        return
      }
      const result = await window.pleton.content.install({
        provider,
        projectId,
        versionId: selectedVersionId,
        profileId: isBedrock ? 'bedrock' : profileId,
        kind: activeKind,
        worldFolder: activeKind === 'datapack' ? worldFolder : null,
        installDependencies
      })
      await refreshDownloads()
      await refreshProfiles()
      pushToast({
        kind: 'success',
        title: t('install.success'),
        message: t('install.successBody', { count: result.installed.length })
      })
      if (result.skipped.length > 0) {
        pushToast({
          kind: 'warning',
          title: t('install.skipped'),
          message: result.skipped.map((entry) => `${entry.title}: ${entry.reason}`).join('\n')
        })
      }
      await finish()
    } catch (error) {
      setFormError(friendlyError(error, t))
    } finally {
      setBusy(false)
    }
  }

  if (projectError) {
    return (
      <div className="stack">
        <div className="notice danger">
          <Lock size={16} />
          <span>{projectError}</span>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-secondary" onClick={() => setReloadKey((key) => key + 1)}>
            {t('common.retry')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={closeModal}>
            {t('common.close')}
          </button>
        </div>
      </div>
    )
  }

  if (!project) {
    return <ListSkeleton label={t('common.loading')} />
  }

  const needsProfile = !isModpack && !isBedrock
  const noProfiles = needsProfile && javaProfiles.length === 0

  return (
    <div className="stack">
      <div className="row" style={{ gap: 12, alignItems: 'center' }}>
        {project.iconUrl ? (
          <img className="content-icon" src={project.iconUrl} alt="" />
        ) : (
          <div className="content-icon fallback">{project.title.slice(0, 1).toUpperCase()}</div>
        )}
        <div style={{ minWidth: 0 }}>
          <div className="section-title">{project.title}</div>
          <div className="row wrap" style={{ gap: 6, marginTop: 4 }}>
            <span className="badge">{providerLabel(t, provider)}</span>
            <span className="badge">{t(`category.${activeKind}`)}</span>
            <span className="faint small">{formatCompact(project.downloads, locale)} {t('common.downloadsCount')}</span>
          </div>
        </div>
      </div>

      {hybridProject ? (
        <div className="field">
          <span className="label">{t('install.installAs')}</span>
          <div className="chip-row">
            <button
              type="button"
              className={`chip ${activeKind === 'mod' ? 'active' : ''}`}
              onClick={() => setInstallAs('mod')}
            >
              {t('category.mod')}
            </button>
            <button
              type="button"
              className={`chip ${activeKind === 'datapack' ? 'active' : ''}`}
              onClick={() => setInstallAs('datapack')}
            >
              {t('category.datapack')}
            </button>
          </div>
        </div>
      ) : null}

      {isModpack ? (
        <div className="notice accent">
          <Box size={16} />
          <span>{t('install.modpackHint')}</span>
        </div>
      ) : null}

      {isBedrock ? (
        <div className="notice accent">
          <Globe2 size={16} />
          <span>{t('install.bedrockHint')}</span>
        </div>
      ) : null}

      {noProfiles ? (
        <div className="notice warning">
          <Folder size={16} />
          <div className="grow">
            <div>{t('install.noProfile')}</div>
            <button
              type="button"
              className="btn btn-secondary btn-sm mt-6"
              onClick={() => openModal({ type: 'profile', edition: 'java' })}
            >
              {t('install.createProfileFirst')}
            </button>
          </div>
        </div>
      ) : null}

      {needsProfile && !noProfiles ? (
        <div className="field">
          <label className="label" htmlFor="install-profile">
            {t('install.chooseProfile')}
          </label>
          <Select
            id="install-profile"
            className="select"
            value={profileId}
            disabled={Boolean(targetProfileId)}
            onChange={(value) => setProfileId(value)}
          >
            {javaProfiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name}, {profile.java?.versionId}
                {profile.java?.loader && profile.java.loader !== 'vanilla'
                  ? ` ${loaderShortLabel(profile.java.loader)}`
                  : ''}
              </option>
            ))}
          </Select>
          {selectedProfile?.java ? (
            <span className="hint">
              {targetProfileId
                ? t('install.installToInstance', { name: selectedProfile.name })
                : <>{t('versions.versionColumn')}: {selectedProfile.java.versionId}, {loaderShortLabel(selectedProfile.java.loader)}</>}
            </span>
          ) : null}
        </div>
      ) : null}

      {isBedrock ? (
        <div className="summary-tile">
          <div className="summary-label">{t('install.target')}</div>
          <div className="summary-value">{t('install.bedrockTarget')}</div>
        </div>
      ) : null}

      {activeKind === 'datapack' ? (
        <div className="field">
          <label className="label" htmlFor="install-world">
            {t('install.chooseWorld')}
          </label>
          {worldsLoading ? (
            <div className="row">
              <span className="spinner sm" />
              <span className="hint">{t('install.worldsLoading')}</span>
            </div>
          ) : worlds.length === 0 ? (
            <div className="notice warning">{t('install.noWorlds')}</div>
          ) : (
            <Select
              id="install-world"
              className="select"
              value={worldFolder}
              onChange={(value) => setWorldFolder(value)}
            >
              {worlds.map((world) => (
                <option key={world.folder} value={world.folder}>
                  {world.name}
                </option>
              ))}
            </Select>
          )}
        </div>
      ) : null}

      <div className="field">
        <span className="label">{t('install.chooseVersion')}</span>
        {versionsLoading ? (
          <ListSkeleton label={t('install.loadingVersions')} />
        ) : versionsError ? (
          <div className="notice danger">{versionsError}</div>
        ) : versions.length === 0 ? (
          <div className="version-empty">{t('install.noVersions')}</div>
        ) : (
          <div className="version-picker-list" style={{ maxHeight: 260 }}>
            {versions.map((version) => (
              <button
                key={version.id}
                type="button"
                className={`version-item ${selectedVersionId === version.id ? 'selected' : ''}`}
                onClick={() => setSelectedVersionId(version.id)}
              >
                <div className="version-item-top">
                  <span className="version-item-name">
                    {version.versionNumber || version.name}
                  </span>
                  <span className={`badge ${version.channel === 'release' ? 'badge-success' : ''}`}>
                    {version.channel}
                  </span>
                </div>
                <div className="version-item-meta">
                  <span className="tag">{formatBytes(version.fileSize)}</span>
                  <span className="tag">{formatDate(version.datePublished, locale)}</span>
                  {version.gameVersions.slice(0, 2).map((entry) => (
                    <span key={entry} className="tag">
                      {entry}
                    </span>
                  ))}
                  {version.loaders.slice(0, 2).map((entry) => (
                    <span key={entry} className="tag">
                      {entry}
                    </span>
                  ))}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {(activeKind === 'mod' || activeKind === 'resourcepack' || activeKind === 'shader') && !isBedrock ? (
        <label className="checkbox">
          <input
            type="checkbox"
            checked={installDependencies}
            onChange={(event) => setInstallDependencies(event.target.checked)}
          />
          <span>
            {t('install.dependencies')}
            <span className="hint" style={{ display: 'block' }}>
              {t('install.dependenciesHint')}
            </span>
          </span>
        </label>
      ) : null}

      {modLoaderMismatch ? (
        <div className="notice warning">
          <AlertTriangle size={16} />
          <span>{t('install.loaderWarning')}</span>
        </div>
      ) : null}

      {repeated && !busy && !installed ? (
        <div className="notice">
          <Check size={16} />
          <span>{t('common.installedIn', { names: selectedProfile?.name ?? '' })}</span>
        </div>
      ) : null}

      {formError ? <div className="notice danger">{formError}</div> : null}

      <div className="modal-footer-inline">
        <div className="hint">
          {selectedVersion
            ? `${selectedVersion.fileName}, ${formatBytes(selectedVersion.fileSize)}`
            : t('install.chooseVersion')}
        </div>
        <div className="row">
          <button type="button" className="btn btn-ghost" onClick={closeModal} disabled={busy}>
            {t('common.cancel')}
          </button>
          <DownloadButton
            status={busy ? 'downloading' : installed ? 'done' : 'idle'}
            progress={download.status === 'downloading' ? download.progress : null}
            label={repeated && !busy ? t('common.installed') : t('install.installButton')}
            description={`${t('install.installButton')}: ${project.title}`}
            disabled={(repeated && !busy && !installed) || !selectedVersionId || noProfiles || (activeKind === 'datapack' && !worldFolder)}
            onStart={() => void install()}
            onCancel={busy && download.cancellable && download.id ? () => void window.pleton.downloads.cancel(download.id as string) : undefined}
          />
        </div>
      </div>
    </div>
  )
}
