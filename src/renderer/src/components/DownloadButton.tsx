import { useEffect, useRef, useState } from 'react'
import { useT } from '../lib/useT'

/*
 * Ported to plain CSS from the "Download button" by Yash Bavadiya (xevrion), MIT License, (c) 2026.
 * https://21st.dev/@xevrion/components/xevrion-download-button
 */
const DONE_MS = 1800

export type DownloadButtonStatus = 'idle' | 'downloading' | 'done'

interface DownloadButtonProps {
  status: DownloadButtonStatus
  /** 0 to 100. Null while the size is not known: the button shows movement instead of a number. */
  progress?: number | null
  label: string
  description?: string
  size?: 'md' | 'sm'
  disabled?: boolean
  onStart: () => void
  onCancel?: () => void
}

/** Holds "done" for a moment after a download that this button watched. */
function useSettled(status: DownloadButtonStatus): DownloadButtonStatus {
  const previous = useRef(status)
  const [celebrating, setCelebrating] = useState(false)
  useEffect(() => {
    const finished = previous.current === 'downloading' && status === 'done'
    previous.current = status
    if (!finished) {
      setCelebrating(false)
      return
    }
    setCelebrating(true)
    const timer = window.setTimeout(() => setCelebrating(false), DONE_MS)
    return () => window.clearTimeout(timer)
  }, [status])
  return status === 'downloading' ? 'downloading' : celebrating ? 'done' : 'idle'
}

export function DownloadButton({ status, progress = null, label, description, size = 'md', disabled, onStart, onCancel }: DownloadButtonProps) {
  const t = useT()
  const shown = useSettled(status)
  const busy = shown === 'downloading'
  const known = busy && progress !== null
  const amount = shown === 'done' ? 100 : known ? Math.round(progress) : 0

  const face = (
    <>
      <svg className="download-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path className="download-arrow" d="M12 3.75v10M7.75 9.5 12 13.75l4.25-4.25" />
        <path className="download-tray" d="M4.25 14.5v3.25c0 1.1.9 2 2 2h11.5c1.1 0 2-.9 2-2V14.5" />
        <path className="download-check" d="m5 12.5 4.5 4.5L19 7" />
      </svg>
      <span className="download-words">
        <span data-on={shown === 'idle' || undefined}>{label}</span>
        <span className="download-amount" data-on={busy || undefined}>{known ? `${amount} %` : t('common.preparing')}</span>
        {onCancel ? <span className="download-cancel">{t('common.cancel')}</span> : null}
        <span data-on={shown === 'done' || undefined}>{t('common.done')}</span>
      </span>
    </>
  )

  return (
    <button
      type="button"
      className={`download-button download-${size}`}
      data-status={shown}
      data-unknown={(busy && !known) || undefined}
      data-cancellable={(busy && Boolean(onCancel)) || undefined}
      disabled={disabled || (busy && !onCancel)}
      aria-label={busy && onCancel ? `${t('common.cancel')}: ${description ?? label}` : description ?? label}
      onClick={() => {
        if (busy) onCancel?.()
        else if (shown === 'idle') onStart()
      }}
    >
      <span className="download-face">{face}</span>
      <span className="download-face download-fill" aria-hidden="true" style={{ clipPath: `inset(0 ${100 - amount}% 0 0)` }}>{face}</span>
      {busy ? <span className="sr-only" role="progressbar" aria-label={description ?? label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={known ? amount : undefined} /> : null}
    </button>
  )
}
