import { Mascot } from '../components/Mascot'
import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  Box,
  FileText,
  Folder,
  FolderOpen,
  Globe2,
  HardDrive,
  Package,
  Play,
  RefreshCw,
  Settings2,
  Upload,
  Users
} from 'lucide-react'
import type { InstanceContentOverview, LogPreview, Profile, WorldEntry } from '@shared/types'
import { InstanceIcon, InstanceWorld } from '../components/InstanceArt'
import { useApp } from '../store/app'
import { useSettings } from '../lib/hooks'
import { useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { formatPlaytime } from '../lib/format'
import { instanceSummary } from '../lib/content'
import { BoostButton } from '../components/BoostButton'
import { InstanceContentPanel } from './InstanceContentPanel'
import { SlidingTabs } from '../components/SlidingTabs'

type InstanceTab = 'content' | 'folders' | 'worlds' | 'logs' | 'console'

const FOLDERS = ['mods', 'config', 'resourcepacks', 'shaderpacks', 'datapacks', 'saves', 'logs']
const EMPTY_LOGS: string[] = []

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
      if (profile.edition === 'bedrock') await useApp.getState().launchBedrock()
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
      <section className="instance-hero">
        <InstanceWorld id={profile.id} view="wide" />
        <div className="instance-identity">
          {profile.icon ? <InstanceIcon profile={profile} className="instance-hero-icon" /> : null}
          <div className="instance-identity-copy">
            <h1 className="instance-title">{profile.name}</h1>
            <div className="instance-subtitle">
              <span>{instanceSummary(t, profile)}</span>
              {profile.edition === 'java' ? <span>{t('library.modsTab')} <strong>{modCount}</strong></span> : null}
              <span>{t('library.worldsTab')} <strong>{worlds.length}</strong></span>
              <span>{t('profiles.playTime')} <strong>{formatPlaytime(profile.playTimeMs, settings.locale)}</strong></span>
            </div>
            <div className="instance-tags">
              {isDefault ? <span className="badge badge-accent">{t('profiles.default')}</span> : null}
              {running ? <span className="badge badge-success"><span className="pulse-dot" /> {t('home.running')}</span> : null}
            </div>
          </div>
        </div>
        <div className="instance-hero-actions">
          <Mascot spot="header" />
          <button type="button" className="btn btn-glass btn-square" title={t('common.openFolder')} aria-label={t('common.openFolder')} onClick={() => void openFolder()}>
            <FolderOpen size={16} />
          </button>
          <button type="button" className="btn btn-glass btn-square" title={t('instance.importWorld')} aria-label={t('instance.importWorld')} onClick={() => setTab('worlds')}>
            <Upload size={16} />
          </button>
          <button type="button" className="btn btn-glass btn-square" title={t('profiles.editProfile')} aria-label={t('profiles.editProfile')} onClick={() => openModal({ type: 'profile', profileId: profile.id })}>
            <Settings2 size={16} />
          </button>
          {profile.edition === 'java' ? (
            <>
              <BoostButton profile={profile} className="btn btn-glass" />
              <button type="button" className="btn btn-glass" onClick={() => openModal({ type: 'share', profileId: profile.id })}>
                <Users size={16} />{t('share.action')}
              </button>
            </>
          ) : null}
          <button type="button" className="btn btn-primary btn-lg instance-play" disabled={launching || (game.running && !running)} onClick={() => void launch()}>
            {launching ? <span className="spinner sm" /> : <Play size={15} fill="currentColor" />}
            {launching ? t('home.launching') : profile.edition === 'bedrock' && !bedrock?.installed ? t('home.openStore') : running ? t('home.running') : t('common.play')}
          </button>
        </div>
      </section>

      <section className="instance-control">
        <SlidingTabs className="instance-tabs" label={t('instance.controlCenter')}>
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
        </SlidingTabs>

        <div className="instance-tab-panel">
          {tab === 'content' || tab === 'worlds' ? (
            <InstanceContentPanel profileId={profile.id} initialTab={tab === 'worlds' ? 'worlds' : undefined} key={`${profile.id}-${tab}`} />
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
              {profile.edition !== 'java' ? <div className="notice accent">{t('instance.logUnavailable')}</div> : logPreview?.content ? <pre className="instance-log-output">{logPreview.content}</pre> : <div className="empty"><div className="empty-title">{t('instance.noLogs')}</div><p className="empty-body">{t('instance.noLogsBody')}</p></div>}
            </div>
          ) : null}

          {tab === 'console' ? (
            <div className="instance-log-panel">
              <div className="instance-panel-heading">
                <div><h3>{t('instance.console')}</h3><p>{running ? t('instance.consoleLive') : t('instance.consoleIdle')}</p></div>
              </div>
              {logs.length ? <pre className="instance-log-output">{logs.join('\n')}</pre> : <div className="empty"><div className="empty-title">{t('instance.consoleEmpty')}</div><p className="empty-body">{t('instance.consoleEmptyBody')}</p></div>}
            </div>
          ) : null}
        </div>
      </section>
    </div>
  )
}
