import { useCallback, useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import type { ShareExport } from '@shared/types'
import { useApp } from '../store/app'
import { useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'

export const DOWNLOAD_URL = 'https://github.com/kevincardozo201325-create/pleton-launcher/releases/latest'

export function ShareModal({ profileId }: { profileId: string }) {
  const t = useT()
  const pushToast = useApp((state) => state.pushToast)
  const [result, setResult] = useState<ShareExport | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState<'message' | 'code' | null>(null)

  const load = useCallback(() => {
    setError('')
    window.pleton.share.export(profileId).then(setResult).catch((failure) => setError(friendlyError(failure, t)))
  }, [profileId, t])
  useEffect(load, [profileId])

  const copy = async (what: 'message' | 'code') => {
    if (!result) return
    const text = what === 'code' ? result.code : t('share.message', { name: result.name, url: DOWNLOAD_URL, code: result.code })
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
    } catch {
      pushToast({ kind: 'error', title: t('share.copyFailed') })
    }
  }

  if (error) {
    return (
      <div className="stack">
        <div className="notice danger" role="alert">{error}</div>
        <button type="button" className="btn btn-secondary" onClick={load}>{t('common.retry')}</button>
      </div>
    )
  }
  if (!result) return <p className="share-wait" role="status"><span className="spinner sm" />{t('share.reading')}</p>

  return (
    <div className="stack">
      <p className="muted">{t('share.summary', { count: result.included })}</p>
      <textarea className="textarea share-code" readOnly rows={4} value={result.code} aria-label={t('share.code')} onFocus={(event) => event.target.select()} />
      {result.missing.length ? (
        <div className="notice warning">
          <div>
            <strong>{t('share.missing', { count: result.missing.length })}</strong>
            <ul className="share-files">{result.missing.slice(0, 6).map((name) => <li key={name}>{name}</li>)}</ul>
          </div>
        </div>
      ) : null}
      <p className="hint">{t('share.notIncluded')}</p>
      <div className="row right">
        <button type="button" className="btn btn-ghost" onClick={() => void copy('code')}>
          {copied === 'code' ? <Check size={15} /> : <Copy size={15} />}{t('share.copyCode')}
        </button>
        <button type="button" className="btn btn-primary" onClick={() => void copy('message')}>
          {copied === 'message' ? <Check size={15} /> : <Copy size={15} />}{copied === 'message' ? t('share.copied') : t('share.copyMessage')}
        </button>
      </div>
    </div>
  )
}
