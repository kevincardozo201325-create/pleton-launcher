import { useCallback, useEffect, useState } from 'react'
import { Copy, FolderOpen, RefreshCw } from 'lucide-react'
import type { LogPreview } from '@shared/types'
import { useT } from '../lib/useT'

export function LogsModal() {
  const t = useT()
  const [log, setLog] = useState<LogPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const load = useCallback(async () => {
    setError(null)
    try {
      setLog(await window.pleton.logs())
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const copy = async () => {
    if (!log?.content) return
    try {
      await navigator.clipboard.writeText(log.content)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="stack">
      <div className="row wrap">
        <span className="hint mono truncate" style={{ flex: 1 }}>
          {log?.path ?? t('common.loading')}
        </span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void load()}>
          <RefreshCw size={13} />
          {t('settings.refreshLogs')}
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={!log?.path}
          onClick={() => {
            if (log?.path) void window.pleton.shell.showItem(log.path)
          }}
        >
          <FolderOpen size={13} />
          {t('settings.openLogFolder')}
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={!log?.content}
          onClick={() => void copy()}
        >
          <Copy size={13} />
          {copied ? t('common.copied') : t('common.copy')}
        </button>
      </div>
      {error ? <div className="notice danger">{error}</div> : null}
      <textarea className="log-view" readOnly value={log?.content ?? ''} />
    </div>
  )
}
