import { useEffect, useState } from 'react'
import { Check, Copy, ExternalLink, X } from 'lucide-react'
import type { DeviceCodeInfo } from '@shared/types'
import { useT } from '../lib/useT'

interface DeviceCodeCardProps {
  info: DeviceCodeInfo
  onCancel?: () => void
}

export function DeviceCodeCard({ info, onCancel }: DeviceCodeCardProps) {
  const t = useT()
  const [copied, setCopied] = useState(false)
  const [remaining, setRemaining] = useState(info.expiresIn)

  useEffect(() => {
    setRemaining(info.expiresIn)
    const started = Date.now()
    const timer = window.setInterval(() => {
      setRemaining(Math.max(0, info.expiresIn - Math.floor((Date.now() - started) / 1000)))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [info])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(info.userCode)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      const area = document.createElement('textarea')
      area.value = info.userCode
      document.body.appendChild(area)
      area.select()
      try {
        document.execCommand('copy')
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1800)
      } finally {
        area.remove()
      }
    }
  }

  const minutes = Math.floor(remaining / 60)
  const seconds = remaining % 60

  return (
    <div className="device-code">
      <div className="device-code-head">
        <div>
          <div className="device-code-label">{t('account.deviceCode')}</div>
          <div className="device-code-value mono">{info.userCode}</div>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copy()}>
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? t('account.codeCopied') : t('account.copyCode')}
        </button>
      </div>
      <div className="device-code-meta">
        <span>
          {t('account.expires', {
            time: `${minutes}:${String(seconds).padStart(2, '0')}`
          })}
        </span>
        {onCancel ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
            <X size={12} />
            {t('account.cancelLogin')}
          </button>
        ) : null}
      </div>
      <button
        type="button"
        className="btn btn-primary btn-sm"
        onClick={() => void window.pleton.shell.openExternal(info.verificationUri)}
      >
        <ExternalLink size={13} />
        {t('account.openPage')}
      </button>
      <p className="hint">{t('account.loginWaiting')}</p>
    </div>
  )
}
