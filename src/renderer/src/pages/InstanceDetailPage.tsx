import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  Box,
  Boxes,
  Clock3,
  Cog,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  Globe2,
  HardDrive,
  Package,
  Play,
  RefreshCw,
  Settings2,
  Upload
} from 'lucide-react'
import type { InstanceContentOverview, LogPreview, Profile, WorldEntry } from '@shared/types'
import { useApp } from '../store/app'
import { useSettings } from '../lib/hooks'
import { useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { formatPlaytime } from '../lib/format'
import { loaderShortLabel } from '../lib/content'
import { LibraryPage } from './LibraryPage'

type InstanceTab = 'content' | 'folders' | 'worlds' | 'logs' | 'console'

const FOLDERS = ['mods', 'config', 'resourcepacks', 'shaderpacks', 'datapacks', 'saves', 'logs']
const EMPTY_LOGS: string[] = []

function InstanceIcon({ profile }: { profile: Profile }) {
  if (profile.icon) return <img className="instance-hero-icon" src={profile.icon} alt="" />
  return <div className="instance-hero-icon instance-icon-fallback">{profile.name.slice(0, 1).toUpperCase()}</div>
}

export function InstanceDetailPage({ profileId }: { profileId: string }) {
  const t = useT()
  const settings = useSettings()
  const profile = useApp((state) => state.profiles.find((entry) => entry.id === profileId) ?? null)
  const game = useApp((state) => state.game)
  const logs = useApp((state) => state.gameLogs[profileId] ?? EMPTY_LOGS)
  const bedrock = useApp((state) => state.bedrock)
  const navigate = useApp((state) => state.navigate)
  const openModal = useApp((state) => state.openModal)
  const pushToast = useApp((state) => state.pushToast)
  const [tab, setTab] = useState<InstanceTab>('content')
  const [content, setContent] = useState<InstanceContentOverview | null>(null)
  const [worlds, setWorlds] = useState<WorldEntry[]>([])
  const [logPreview, setLogPreview] = useState<LogPreview | null>(null)
  const [loading, setLoading] = useState(false)
  const [launching, setLaunching] = useState(false)

  useEffect(() => {
    if (!profile) return
    let cancelled = false
    void window.pleton.content.worlds(profile.id).then((entries) => {
      if (!cancelled) setWorlds(entries)
    }).catch(() => {
      if (!cancelled) setWorlds([])
    })
    if (profile.edition === 'java') {
      void window.pleton.profiles.content(profile.id).then((value) => {
        if (!cancelled) setContent(value)
      }).catch(() => {
        if (!cancelled) setContent(null)
      })
    }
    return () => { cancelled = true }
  }, [profile])

  useEffect(() => {
    if (!profile || tab !== 'logs' || profile.edition !== 'java') return
    let cancelled = false
    const load = () => {
      setLoading(true)
      void window.pleton.profiles.readLog(profile.id).then((value) => {
        if (!cancelled) setLogPreview(value)
      }).catch((error) => {
        if (!cancelled) pushToast({ kind: 'error', title: friendlyError(error, t) })
      }).finally(() => {
        if (!cancelled) setLoading(false)
      })
    }
    load()
    const timer = window.setInterval(load, 5000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [profile, tab, pushToast, t])

  const modCount = content?.mods.length ?? 0
  const isDefault = settings.defaultProfileId === profile?.id
  const running = Boolean(profile && game.running && game.profileId === profile.id)
  const folderItems = useMemo(() => FOLDERS.map((name) => ({
    name,
    label: t(`instance.folder.${name}`),
    icon: name === 'saves' ? Globe2 : name === 'mods' ? Package : Folder
  })), [t])

  if (!profile) {
    return (
      <div className="page">
        <button type="button" className="btn btn-ghost" onClick={() => navigate({ page: 'profiles' })}>
          <ArrowLeft size={15} /> {t('instance.back')}
        </button>
        <div className="notice warning mt-10">{t('errors.unknown')}</div>
      </div>
    )
  }

  const launch = async () => {
    if (launching || (game.running && !running)) return
    if (profile.edition === 'bedrock' && !bedrock?.installed) {
      await window.pleton.bedrock.openStore()
      return
    }
    setLaunching(true)
    try {
      if (profile.edition === 'bedrock') await window.pleton.game.launchBedrock()
      else await window.pleton.game.launchJava(profile.id)
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setLaunching(false)
    }
  }

  const openFolder = async (folder?: string) => {
    try {
      await window.pleton.profiles.openFolder(profile.id, folder)
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    }
  }

  const tabs: Array<{ id: InstanceTab; label: string; icon: typeof Box }> = [
    { id: 'content', label: t('instance.content'), icon: Box },
    { id: 'folders', label: t('instance.folders'), icon: Folder },
    { id: 'worlds', label: t('library.worldsTab'), icon: Globe2 },
    { id: 'logs', label: t('instance.logs'), icon: FileText },
    { id: 'console', label: t('instance.console'), icon: HardDrive }
  ]

  return (
    <div className="page instance-detail-page">
      <button type="button" className="btn btn-ghost btn-sm instance-back" onClick={() => navigate({ page: 'profiles' })}>
        <ArrowLeft size={14} /> {t('instance.back')}
      </button>

      <section className="instance-hero">
        <div className="instance-identity">
          <InstanceIcon profile={profile} />
          <div className="instance-identity-copy">
            <div className="eyebrow">{t('instance.eyebrow')}</div>
            <h1 className="instance-title">{profile.name}</h1>
            <div className="instance-subtitle">
              {profile.edition === 'java' && profile.java
                ? `${loaderShortLabel(profile.java.loader)} · ${profile.java.versionId} · ${t('edition.java')}`
                : t('edition.bedrock')}
            </div>
            <div className="instance-tags">
              {profile.java ? <span className="tag">{loaderShortLabel(profile.java.loader)}</span> : null}
              {profile.java ? <span className="tag"><Box size={11} /> {profile.java.versionId}</span> : null}
              <span className="tag"><HardDrive size={11} /> {t('instance.isolated')}</span>
              {isDefault ? <span className="badge badge-accent">{t('profiles.default')}</span> : null}
              {running ? <span className="badge badge-success"><span className="pulse-dot" /> {t('home.running')}</span> : null}
            </div>
          </div>
        </div>
        <div className="instance-hero-actions">
          <button type="button" className="icon-btn" title={t('common.openFolder')} aria-label={t('common.openFolder')} onClick={() => void openFolder()}>
            <FolderOpen size={16} />
          </button>
          <button type="button" className="icon-btn" title={t('instance.importWorld')} aria-label={t('instance.importWorld')} onClick={() => setTab('worlds')}>
            <Upload size={16} />
          </button>
          <button type="button" className="icon-btn" title={t('profiles.editProfile')} aria-label={t('profiles.editProfile')} onClick={() => openModal({ type: 'profile', profileId: profile.id })}>
            <Settings2 size={16} />
          </button>
          <button type="button" className="btn btn-primary instance-play" disabled={launching || (game.running && !running)} onClick={() => void launch()}>
            {launching ? <span className="spinner sm" /> : <Play size={15} fill="currentColor" />}
            {launching ? t('home.launching') : profile.edition === 'bedrock' && !bedrock?.installed ? t('home.openStore') : running ? t('home.running') : t('common.play')}
          </button>
        </div>
      </section>

      <section className="instance-stat-grid">
        <div className="instance-stat"><span className="instance-stat-icon"><Cog size={19} /></span><div><div className="eyebrow">{t('instance.loader')}</div><strong>{profile.java ? loaderShortLabel(profile.java.loader) : '—'}</strong></div></div>
        <div className="instance-stat"><span className="instance-stat-icon"><GitBranch size={19} /></span><div><div className="eyebrow">{t('instance.version')}</div><strong>{profile.java?.versionId ?? bedrock?.version ?? '—'}</strong></div></div>
        <div className="instance-stat"><span className="instance-stat-icon"><Boxes size={19} /></span><div><div className="eyebrow">{t('library.modsTab')}</div><strong>{profile.edition === 'java' ? modCount : '—'}</strong></div></div>
        <div className="instance-stat"><span className="instance-stat-icon"><Globe2 size={19} /></span><div><div className="eyebrow">{t('library.worldsTab')}</div><strong>{worlds.length}</strong></div></div>
      </section>

      <section className="instance-control">
        <div className="instance-control-head">
          <div>
            <div className="eyebrow">{t('instance.controlCenter')}</div>
            <h2>{profile.name}</h2>
            <p>{t('instance.controlSubtitle')}</p>
          </div>
          <div className="instance-control-meta">
            <Clock3 size={13} /> {formatPlaytime(profile.playTimeMs, settings.locale)}
          </div>
        </div>
        <div className="instance-tabs" role="tablist" aria-label={t('instance.controlCenter')}>
          {profile.edition === 'java' ? (
            <button type="button" className="instance-discover-tab" onClick={() => navigate({ page: 'discover', instanceId: profile.id })}>
              <Globe2 size={15} /> {t('instance.discover')}
            </button>
          ) : null}
          {tabs.map((entry) => {
            const Icon = entry.icon
            return (
              <button key={entry.id} type="button" role="tab" aria-selected={tab === entry.id} className={tab === entry.id ? 'active' : ''} onClick={() => setTab(entry.id)}>
                <Icon size={15} /> {entry.label}
                {entry.id === 'worlds' ? <span className="tab-count">{worlds.length}</span> : null}
              </button>
            )
          })}
        </div>

        <div className="instance-tab-panel">
          {tab === 'content' || tab === 'worlds' ? (
            <LibraryPage embedded profileId={profile.id} initialTab={tab === 'worlds' ? 'worlds' : undefined} key={`${profile.id}-${tab}`} />
          ) : null}

          {tab === 'folders' ? (
            <div className="instance-folder-panel">
              <div className="instance-panel-heading">
                <div><h3>{t('instance.folders')}</h3><p>{t('instance.foldersHint')}</p></div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void openFolder()}><FolderOpen size={14} /> {t('common.openFolder')}</button>
              </div>
              <div className="instance-folder-grid">
                {folderItems.map(({ name, label, icon: Icon }) => (
                  <button key={name} type="button" className="instance-folder-item" onClick={() => void openFolder(name)}>
                    <span><Icon size={17} /></span><div><strong>{label}</strong><small>{name}</small></div><FolderOpen size={14} />
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {tab === 'logs' ? (
            <div className="instance-log-panel">
              <div className="instance-panel-heading">
                <div><h3>{t('instance.logs')}</h3><p>{logPreview?.path || t('instance.logUnavailable')}</p></div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
                  setLoading(true)
                  void window.pleton.profiles.readLog(profile.id).then(setLogPreview).catch((error) => pushToast({ kind: 'error', title: friendlyError(error, t) })).finally(() => setLoading(false))
                }} disabled={loading}>
                  {loading ? <span className="spinner sm" /> : <RefreshCw size={13} />} {t('library.refresh')}
                </button>
              </div>
              {profile.edition !== 'java' ? <div className="notice accent">{t('instance.logUnavailable')}</div> : logPreview?.content ? <pre className="instance-log-output">{logPreview.content}</pre> : <div className="empty"><FileText size={24} /><div className="empty-title">{t('instance.noLogs')}</div><p className="empty-body">{t('instance.noLogsBody')}</p></div>}
            </div>
          ) : null}

          {tab === 'console' ? (
            <div className="instance-log-panel">
              <div className="instance-panel-heading">
                <div><h3>{t('instance.console')}</h3><p>{running ? t('instance.consoleLive') : t('instance.consoleIdle')}</p></div>
              </div>
              {logs.length ? <pre className="instance-log-output">{logs.join('\n')}</pre> : <div className="empty"><HardDrive size={24} /><div className="empty-title">{t('instance.consoleEmpty')}</div><p className="empty-body">{t('instance.consoleEmptyBody')}</p></div>}
            </div>
          ) : null}
        </div>
      </section>
    </div>
  )
}
