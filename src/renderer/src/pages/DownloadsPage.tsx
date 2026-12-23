import { useEffect, useMemo, useState } from 'react'
import {
  Box,
  Coffee,
  Download,
  FolderOpen,
  Gamepad2,
  Layers,
  Package,
  Pause,
  Play,
  RefreshCw,
  X
} from 'lucide-react'
import type { DownloadItem, DownloadStatus } from '@shared/types'
import { useApp } from '../store/app'
import { useLocale, useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import {
  formatBytes,
  formatDateTime,
  formatEta,
  formatSpeed,
  percent
} from '../lib/format'
import { EmptyState } from '../components/EmptyState'
import { HoldButton } from '../components/HoldButton'

type DownloadsTab = 'active' | 'history'

const ACTIVE_STATUSES = new Set<DownloadStatus>([
  'queued',
  'downloading',
  'paused',
  'verifying',
  'installing'
])

const TERMINAL_STATUSES = new Set<DownloadStatus>(['completed', 'failed', 'cancelled'])

const STATUS_KEYS: Record<DownloadStatus, string> = {
  queued: 'downloads.statusQueued',
  downloading: 'downloads.statusDownloading',
  paused: 'downloads.statusPaused',
  verifying: 'downloads.statusVerifying',
  completed: 'downloads.statusCompleted',
  failed: 'downloads.statusFailed',
  cancelled: 'downloads.statusCancelled',
  installing: 'downloads.statusInstalling'
}

function isOperation(item: DownloadItem): boolean {
  return Boolean(item.meta?.operation)
}

function DownloadKindIcon({ item }: { item: DownloadItem }) {
  if (item.iconUrl) {
    return <img src={item.iconUrl} alt="" />
  }
  if (item.kind === 'runtime') return <Coffee size={16} />
  if (item.kind === 'game') return <Gamepad2 size={16} />
  if (item.kind === 'loader') return <Layers size={16} />
  if (item.kind === 'modpack') return <Package size={16} />
  if (item.kind === 'content') return <Box size={16} />
  return <Download size={16} />
}

function statusClass(status: DownloadStatus): string {
  switch (status) {
    case 'completed':
      return 'badge-success'
    case 'failed':
      return 'badge-danger'
    case 'paused':
      return 'badge-warning'
    case 'downloading':
    case 'verifying':
    case 'installing':
      return 'badge-accent'
    default:
      return ''
  }
}

export function DownloadsPage() {
  const t = useT()
  const locale = useLocale()
  const downloads = useApp((state) => state.downloads)
  const refreshDownloads = useApp((state) => state.refreshDownloads)
  const pushToast = useApp((state) => state.pushToast)

  const [tab, setTab] = useState<DownloadsTab>('active')
  const [busy, setBusy] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    void refreshDownloads()
  }, [refreshDownloads])

  const activeItems = useMemo(
    () => downloads.filter((item) => ACTIVE_STATUSES.has(item.status)),
    [downloads]
  )
  const historyItems = useMemo(
    () => downloads.filter((item) => TERMINAL_STATUSES.has(item.status)),
    [downloads]
  )
  const visible = tab === 'active' ? activeItems : historyItems

  const completedCount = historyItems.filter((item) => item.status === 'completed').length
  const failedCount = historyItems.filter((item) => item.status === 'failed').length

  const refresh = async () => {
    setRefreshing(true)
    try {
      await refreshDownloads()
    } finally {
      setRefreshing(false)
    }
  }

  const runAction = async (
    id: string,
    action: string,
    call: () => Promise<void>
  ): Promise<void> => {
    const key = `${action}:${id}`
    if (busy) return
    setBusy(key)
    try {
      await call()
      await refreshDownloads()
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setBusy(null)
    }
  }

  const openDestination = async (item: DownloadItem) => {
    if (!item.destination) return
    try {
      await window.pleton.shell.showItem(item.destination)
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    }
  }

  const clearHistory = async () => {
    try {
      await window.pleton.downloads.clearHistory()
      await refreshDownloads()
      pushToast({ kind: 'success', title: t('downloads.clearDone') })
      return true
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
      return false
    }
  }

  return (
    <div className="page">
      <h1 className="sr-only">{t('downloads.title')}</h1>
      <div className="filter-bar">
        <div className="segmented" role="group" aria-label={t('downloads.title')}>
          {([['active', activeItems.length], ['history', historyItems.length]] as const).map(([id, count]) => (
            <button key={id} type="button" className={`segment ${tab === id ? 'active' : ''}`} aria-pressed={tab === id} onClick={() => setTab(id)}>
              {t(`downloads.${id}`)}<span className="tab-count">{count}</span>
            </button>
          ))}
        </div>
        <span className="hint">
          {t('downloads.completedCount', { count: completedCount })}
          {failedCount > 0 ? `, ${t('downloads.failedCount', { count: failedCount })}` : ''}
        </span>
        <div className="page-actions right">
          <button type="button" className="btn btn-secondary" disabled={refreshing} onClick={() => void refresh()}>
            <RefreshCw size={16} className={refreshing ? 'spin' : undefined} />
            {t('common.refresh')}
          </button>
          {historyItems.length > 0 ? <HoldButton label={t('downloads.holdToClear')} onConfirm={clearHistory} /> : null}
        </div>
      </div>

      {visible.length === 0 ? (
        tab === 'active' ? (
          <EmptyState
            title={t('downloads.noActive')}
            body={t('downloads.noActiveBody')}
            action={
              historyItems.length > 0 ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setTab('history')}
                >
                  {t('downloads.history')}
                </button>
              ) : undefined
            }
          />
        ) : (
          <EmptyState
            title={t('downloads.empty')}
            body={t('downloads.emptyBody')}
            action={
              activeItems.length > 0 ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setTab('active')}
                >
                  {t('downloads.active')}
                </button>
              ) : undefined
            }
          />
        )
      ) : (
        <div className="download-list">
          {visible.map((item) => {
            const operation = isOperation(item)
            const terminal = TERMINAL_STATUSES.has(item.status)
            const downloading = item.status === 'downloading'
            const progress = item.status === 'completed' ? 100 : percent(item.progress)
            const subtitle = [item.batchTitle, item.subtitle].filter(Boolean).join(', ')
            const pauseKey = `pause:${item.id}`
            const resumeKey = `resume:${item.id}`
            const retryKey = `retry:${item.id}`
            const cancelKey = `cancel:${item.id}`
            const canRetry =
              !operation && (item.status === 'failed' || item.status === 'cancelled')
            const timestamp = item.completedAt ?? item.createdAt

            return (
              <article key={item.id} className="download-item">
                <div className="download-head">
                  <div className="download-icon">
                    <DownloadKindIcon item={item} />
                  </div>
                  <div className="download-title-wrap">
                    <div className="download-title">{item.title}</div>
                    <div className="download-subtitle">
                      {subtitle || t('downloads.operation')}
                    </div>
                  </div>
                  <span className={`badge download-status ${statusClass(item.status)}`}>
                    {item.status === 'downloading' || item.status === 'installing' ? (
                      <span className="spinner sm" style={{ width: 10, height: 10 }} />
                    ) : null}
                    {t(STATUS_KEYS[item.status])}
                  </span>
                  <div className="download-actions">
                    {item.status === 'downloading' || item.status === 'queued' ? (
                      <button
                        type="button"
                        className="icon-btn"
                        title={t('downloads.pause')}
                        aria-label={t('downloads.pause')}
                        disabled={Boolean(busy)}
                        onClick={() =>
                          void runAction(item.id, 'pause', () =>
                            window.pleton.downloads.pause(item.id)
                          )
                        }
                      >
                        {busy === pauseKey ? (
                          <span className="spinner sm" style={{ width: 12, height: 12 }} />
                        ) : (
                          <Pause size={14} />
                        )}
                      </button>
                    ) : null}

                    {item.status === 'paused' && !operation ? (
                      <button
                        type="button"
                        className="icon-btn"
                        title={t('downloads.resume')}
                        aria-label={t('downloads.resume')}
                        disabled={Boolean(busy)}
                        onClick={() =>
                          void runAction(item.id, 'resume', () =>
                            window.pleton.downloads.resume(item.id)
                          )
                        }
                      >
                        {busy === resumeKey ? (
                          <span className="spinner sm" style={{ width: 12, height: 12 }} />
                        ) : (
                          <Play size={14} />
                        )}
                      </button>
                    ) : null}

                    {canRetry ? (
                      <button
                        type="button"
                        className="icon-btn"
                        title={t('downloads.retry')}
                        aria-label={t('downloads.retry')}
                        disabled={Boolean(busy)}
                        onClick={() =>
                          void runAction(item.id, 'retry', () =>
                            window.pleton.downloads.retry(item.id)
                          )
                        }
                      >
                        {busy === retryKey ? (
                          <span className="spinner sm" style={{ width: 12, height: 12 }} />
                        ) : (
                          <RefreshCw size={14} />
                        )}
                      </button>
                    ) : null}

                    {!terminal ? (
                      <button
                        type="button"
                        className="icon-btn danger"
                        title={t('downloads.cancel')}
                        aria-label={t('downloads.cancel')}
                        disabled={Boolean(busy)}
                        onClick={() =>
                          void runAction(item.id, 'cancel', () =>
                            window.pleton.downloads.cancel(item.id)
                          )
                        }
                      >
                        {busy === cancelKey ? (
                          <span className="spinner sm" style={{ width: 12, height: 12 }} />
                        ) : (
                          <X size={15} />
                        )}
                      </button>
                    ) : null}

                    {item.status === 'completed' && item.destination ? (
                      <button
                        type="button"
                        className="icon-btn"
                        title={t('downloads.openDestination')}
                        aria-label={t('downloads.openDestination')}
                        onClick={() => void openDestination(item)}
                      >
                        <FolderOpen size={14} />
                      </button>
                    ) : null}
                  </div>
                </div>

                {!terminal || item.status === 'completed' ? (
                  <div className="progress">
                    <div
                      className={`progress-bar ${
                        item.status === 'failed'
                          ? 'failed'
                          : item.indeterminate && !terminal
                            ? 'indeterminate'
                            : ''
                      }`}
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                ) : null}

                <div className="download-meta">
                  {downloading ? (
                    <>
                      <span>
                        {t('downloads.speed')}: {formatSpeed(item.speedBps)}
                      </span>
                      <span>
                        {t('downloads.eta')}:{' '}
                        {item.etaSeconds === null
                          ? t('downloads.unknownEta')
                          : formatEta(item.etaSeconds)}
                      </span>
                    </>
                  ) : null}
                  {item.totalBytes > 0 ? (
                    <span>
                      {t('downloads.of', {
                        done: formatBytes(item.downloadedBytes),
                        total: formatBytes(item.totalBytes)
                      })}
                    </span>
                  ) : !terminal ? (
                    <span>{t('downloads.unknownEta')}</span>
                  ) : null}
                  {item.stage && !terminal && item.status !== 'queued' ? (
                    <span>
                      {t('downloads.stage')}: <span className="mono">{item.stage}</span>
                    </span>
                  ) : null}
                  <span className="right">
                    {formatDateTime(new Date(timestamp).toISOString(), locale)}
                  </span>
                </div>

                {item.error ? (
                  <div className="download-error">
                    {t('downloads.failedTitle')}: {item.error}
                  </div>
                ) : null}
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
