import { useState } from 'react'
import { Gauge } from 'lucide-react'
import type { Profile } from '@shared/types'
import { useApp } from '../store/app'
import { useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { boostInstance, canBoost } from '../lib/boost'

export function BoostButton({ profile, className = 'btn btn-secondary', onDone }: { profile: Profile; className?: string; onDone?: () => void }) {
  const t = useT()
  const pushToast = useApp((state) => state.pushToast)
  const playing = useApp((state) => state.game.running)
  const [busy, setBusy] = useState(false)

  if (!canBoost(profile)) return null

  const run = async () => {
    setBusy(true)
    try {
      const { installed, present, failed } = await boostInstance(profile.id)
      if (installed) pushToast({ kind: 'success', title: t('boost.done', { count: installed }), message: failed ? t('boost.partial', { count: failed }) : profile.name })
      else if (present && !failed) pushToast({ kind: 'info', title: t('boost.already'), message: profile.name })
      else pushToast({ kind: 'error', title: t('boost.failed'), message: profile.name })
      onDone?.()
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <button type="button" className={className} disabled={busy || playing} title={t('boost.hint')} onClick={() => void run()}>
      {busy ? <span className="spinner sm" /> : <Gauge size={16} />}
      {busy ? t('boost.working') : t('boost.action')}
    </button>
  )
}
