import { useEffect, useState } from 'react'
import { ExternalLink, X } from 'lucide-react'
import type { DeviceCodeInfo } from '@shared/types'
import { microsoftLoginUrl } from '@shared/auth'
import { useT } from '../lib/useT'

interface DeviceCodeCardProps {
  info: DeviceCodeInfo
  onCancel?: () => void
}

export function DeviceCodeCard({ info, onCancel }: DeviceCodeCardProps) {
  const t = useT()
  const [remaining, setRemaining] = useState(info.expiresIn)

  useEffect(() => {
    setRemaining(info.expiresIn)
    const started = Date.now()
    const timer = window.setInterval(() => {
      setRemaining(Math.max(0, info.expiresIn - Math.floor((Date.now() - started) / 1000)))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [info])

  const minutes = Math.floor(remaining / 60)
  const seconds = remaining % 60

  return (
    <div className="device-code">
      <div className="device-code-head">
        <div>
          <div className="device-code-label">{t('account.loginTitle')}</div>
          <p className="hint" style={{ marginTop: 4 }}>
            {t('account.loginBody')}
          </p>
        </div>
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
        onClick={() => void window.pleton.shell.openExternal(microsoftLoginUrl(info))}
      >
        <ExternalLink size={13} />
        {t('account.openPage')}
      </button>
      <p className="hint">{t('account.loginWaiting')}</p>
    </div>
  )
}
