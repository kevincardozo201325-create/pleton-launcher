import { useState } from 'react'
import type { CrashDiagnosis } from '@shared/types'
import { useApp } from '../store/app'
import { useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'

/** Why the game closed, in the player's words, with the one step that usually fixes it. */
export function CrashModal({ profileId, diagnosis, code }: { profileId: string; diagnosis: CrashDiagnosis | null; code: number | null }) {
  const t = useT()
  const closeModal = useApp((state) => state.closeModal)
  const navigate = useApp((state) => state.navigate)
  const pushToast = useApp((state) => state.pushToast)
  const profile = useApp((state) => state.profiles.find((item) => item.id === profileId))
  const lines = useApp((state) => state.gameLogs[profileId])
  const total = useApp((state) => state.javaEnvironment?.totalMemoryMb ?? 8192)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  const kind = diagnosis?.code ?? 'unknown'
  const detail = diagnosis?.detail.join(', ') ?? ''
  const memory = profile?.java?.memoryMb ?? 4096
  // Leave room for Windows: never more than the machine can spare.
  const more = Math.min(memory + 2048, Math.max(total - 3072, 2048))
  const less = Math.max(Math.min(memory - 1024, Math.floor(total / 2)), 1024)
  const nextMemory = kind === 'memory' && more > memory ? more : kind === 'memoryReserve' && less < memory ? less : null
  const opensMods = ['duplicateMods', 'modConflict', 'incompatibleMods'].includes(kind)
  const gigabytes = (mb: number) => Number((mb / 1024).toFixed(1))

  const openInstance = () => {
    closeModal()
    navigate({ page: 'instance', instanceId: profileId })
  }

  const attempt = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try {
      await action()
      await useApp.getState().refreshProfiles()
      pushToast({ kind: 'success', title: done })
      closeModal()
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    const report = [
      `PLETON · ${profile?.name ?? ''} · Minecraft ${profile?.java?.versionId ?? ''} ${profile?.java?.loader ?? ''}`,
      `${t('crash.exitCode')}: ${code ?? '?'} · ${kind} ${detail}`,
      '',
      ...(lines ?? []).slice(-80)
    ].join('\n')
    try {
      await navigator.clipboard.writeText(report)
      setCopied(true)
    } catch {
      pushToast({ kind: 'error', title: t('share.copyFailed') })
    }
  }

  return (
    <div className="stack">
      <h3 className="crash-title">{t(`crash.${kind}.title`, { detail })}</h3>
      <p className="muted">{t(`crash.${kind}.body`, { detail, memory: gigabytes(memory) })}</p>
      <div className="row right">
        <button type="button" className="btn btn-ghost" onClick={() => void copy()}>{copied ? t('share.copied') : t('crash.copy')}</button>
        <button type="button" className={`btn ${nextMemory || kind === 'missingDependency' || opensMods ? 'btn-ghost' : 'btn-primary'}`} onClick={openInstance}>
          {opensMods ? t('crash.openMods') : t('crash.openInstance')}
        </button>
        {nextMemory ? (
          <button type="button" className="btn btn-primary" disabled={busy}
            onClick={() => void attempt(() => window.pleton.profiles.update(profileId, { java: { memoryMb: nextMemory } }), t('crash.memorySet', { memory: gigabytes(nextMemory) }))}>
            {t('crash.setMemory', { memory: gigabytes(nextMemory) })}
          </button>
        ) : null}
        {kind === 'missingDependency' ? (
          <button type="button" className="btn btn-primary" disabled={busy}
            onClick={() => void attempt(() => window.pleton.mods.installMissing(profileId), t('crash.installed'))}>
            {busy ? <span className="spinner sm" /> : null}{t('crash.installMissing')}
          </button>
        ) : null}
      </div>
    </div>
  )
}
