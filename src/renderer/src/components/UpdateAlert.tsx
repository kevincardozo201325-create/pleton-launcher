import { useState } from 'react'
import { AlertVersionUpdate } from '@/components/ui/alert-version-update'
import { friendlyError } from '../lib/errors'
import { useT } from '../lib/useT'
import { useApp } from '../store/app'

const DISMISSED_KEY = 'pleton.update.dismissedVersion'

function readDismissedVersion(): string | null {
  try {
    return localStorage.getItem(DISMISSED_KEY)
  } catch {
    return null
  }
}

export function UpdateAlert() {
  const t = useT()
  const status = useApp((state) => state.updateStatus)
  const settings = useApp((state) => state.settings)
  const setUpdateStatus = useApp((state) => state.setUpdateStatus)
  const pushToast = useApp((state) => state.pushToast)
  const [dismissed, setDismissed] = useState<string | null>(readDismissedVersion)
  const [installing, setInstalling] = useState(false)

  if (!settings?.updates.enabled || !status) return null
  const version = status.availableVersion
  const state = status.state
  const visibleState = state === 'available' || state === 'downloading' || state === 'downloaded'
  if (!version || !visibleState || dismissed === version) return null

  const dismiss = () => {
    setDismissed(version)
    try {
      localStorage.setItem(DISMISSED_KEY, version)
    } catch {
      /* storage can be unavailable */
    }
  }

  const install = async () => {
    if (installing) return
    setInstalling(true)
    try {
      const next = await window.pleton.update.install()
      if (next) setUpdateStatus(next)
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setInstalling(false)
    }
  }

  const downloading = state === 'downloading'
  const downloaded = state === 'downloaded'
  const description = downloading
    ? t('settings.updateDownloadingHint', {
        progress: Math.round(status.progress ?? 0)
      })
    : downloaded
      ? t('settings.updateDownloadedHint')
      : t('settings.updateNotificationBody')

  return (
    <div className="update-alert-stack">
      <AlertVersionUpdate
        title={t('settings.updateNotificationTitle', { version })}
        description={description}
        installLabel={
          downloaded ? t('settings.updateRestartInstall') : t('settings.updateInstall')
        }
        laterLabel={t('settings.updateLater')}
        closeLabel={t('settings.updateClose')}
        installDisabled={installing || downloading}
        onInstall={() => void install()}
        onLater={dismiss}
      />
    </div>
  )
}
