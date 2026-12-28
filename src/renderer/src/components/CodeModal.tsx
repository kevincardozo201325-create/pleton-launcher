import { useEffect, useState } from 'react'
import { ClipboardPaste } from 'lucide-react'
import type { SharePreview } from '@shared/types'
import { useApp } from '../store/app'
import { useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { LOADERS } from '@shared/catalog'

export function CodeModal({ initial = '' }: { initial?: string }) {
  const t = useT()
  const closeModal = useApp((state) => state.closeModal)
  const navigate = useApp((state) => state.navigate)
  const pushToast = useApp((state) => state.pushToast)
  const [code, setCode] = useState(initial)
  const [preview, setPreview] = useState<SharePreview | null>(null)
  const [busy, setBusy] = useState<'preview' | 'install' | null>(null)
  const [error, setError] = useState('')

  const run = async (kind: 'preview' | 'install', text = code) => {
    setBusy(kind)
    setError('')
    try {
      if (kind === 'preview') setPreview(await window.pleton.share.preview(text))
      else {
        const result = await window.pleton.share.install(text)
        await useApp.getState().refreshProfiles()
        await useApp.getState().refreshSettings()
        pushToast({ kind: 'success', title: t('share.installed'), message: result.profileName })
        closeModal()
        navigate({ page: 'instance', instanceId: result.profileId })
      }
    } catch (failure) {
      setError(friendlyError(failure, t))
    } finally {
      setBusy(null)
    }
  }

  /** A pasted invite goes straight to the preview: nothing else to press. */
  const accept = (text: string) => {
    setCode(text)
    setPreview(null)
    setError('')
    if (text.includes('PLETON1-')) void run('preview', text)
  }
  useEffect(() => {
    if (initial) accept(initial)
  }, [])

  const pasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (text.includes('PLETON1-')) accept(text)
      else setError(t('share.clipboardEmpty'))
    } catch {
      setError(t('share.clipboardEmpty'))
    }
  }

  return (
    <div className="stack">
      {!preview ? (
        <>
          <p className="muted">{t('share.joinHint')}</p>
          <button type="button" className="btn btn-primary btn-lg btn-block" disabled={busy !== null} onClick={() => void pasteClipboard()}>
            {busy === 'preview' ? <span className="spinner sm" /> : <ClipboardPaste size={18} />}{t('share.pasteButton')}
          </button>
        </>
      ) : null}
      {!preview ? (
        <div className="field">
          <label className="label" htmlFor="friend-code">{t('share.paste')}</label>
          <textarea id="friend-code" className="textarea share-code" rows={2} value={code} placeholder="PLETON1-…" disabled={busy !== null}
            onChange={(event) => { setCode(event.target.value); setPreview(null); setError('') }}
            onPaste={(event) => {
              const text = event.clipboardData.getData('text')
              if (text.includes('PLETON1-')) { event.preventDefault(); accept(text) }
            }} />
        </div>
      ) : null}
      {error ? <div className="notice danger" role="alert">{error}</div> : null}
      {preview ? (
        <div className="share-preview">
          <h3>{preview.name}</h3>
          <p className="muted">
            Minecraft {preview.minecraft}, {LOADERS.find((entry) => entry.id === preview.loader)?.label ?? preview.loader}. {t('share.files', { count: preview.files.length })}
          </p>
          {preview.files.length ? <ul className="share-files">{preview.files.map((file, index) => <li key={`${file.title}-${index}`}>{file.title}</li>)}</ul> : null}
          {preview.unavailable ? <p className="instance-row-warning">{t('share.unavailable', { count: preview.unavailable })}</p> : null}
          {preview.omitted.length ? <p className="instance-row-warning">{t('share.omitted', { names: preview.omitted.join(', ') })}</p> : null}
        </div>
      ) : null}
      {busy === 'install' ? <p className="share-wait" role="status"><span className="spinner sm" />{t('share.installing')}</p> : null}
      <div className="row right">
        {preview ? (
          <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => void run('install')}>{t('common.install')}</button>
        ) : (
          <button type="button" className="btn btn-secondary" disabled={busy !== null || !code.includes('PLETON1-')} onClick={() => void run('preview')}>
            {busy === 'preview' ? <span className="spinner sm" /> : null}{t('share.review')}
          </button>
        )}
      </div>
    </div>
  )
}
