import { useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import { useApp } from '../store/app'
import { useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { AccountsPanel } from './AccountsPanel'
import { InstallModal } from './InstallModal'
import { LogsModal } from './LogsModal'
import { ProfileEditor } from './ProfileEditor'

export function Modal() {
  const t = useT()
  const modal = useApp((state) => state.modal)
  const closeModal = useApp((state) => state.closeModal)
  const pushToast = useApp((state) => state.pushToast)

  useEffect(() => {
    if (!modal) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeModal()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [modal, closeModal])

  if (!modal) return null

  if (modal.type === 'confirm') {
    return <ConfirmModal />
  }

  let title = ''
  let subtitle: string | undefined
  let wide = false
  let narrow = false
  let content: ReactNode = null

  switch (modal.type) {
    case 'account':
      title = t('account.title')
      subtitle = t('account.subtitle')
      content = <AccountsPanel />
      break
    case 'profile':
      title = modal.profileId ? t('editor.editTitle') : t('editor.createTitle')
      subtitle = modal.profileId ? undefined : t('editor.profileType')
      wide = true
      content = (
        <ProfileEditor
          profileId={modal.profileId}
          edition={modal.edition}
          initialVersionId={modal.versionId}
        />
      )
      break
    case 'install':
      title = t('install.modalTitle')
      wide = true
      content = (
        <InstallModal
          provider={modal.provider}
          projectId={modal.projectId}
          kind={modal.kind}
          preferredVersionId={modal.versionId}
          preferredEdition={modal.edition}
          targetProfileId={modal.targetProfileId}
        />
      )
      break
    case 'logs':
      title = t('settings.logTitle')
      wide = true
      content = <LogsModal />
      break
    default:
      return null
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeModal()
      }}
    >
      <div className={`modal ${wide ? 'wide' : ''} ${narrow ? 'narrow' : ''}`}>
        <div className="modal-header">
          <div>
            <div className="modal-title">{title}</div>
            {subtitle ? <div className="modal-subtitle">{subtitle}</div> : null}
          </div>
          <button type="button" className="icon-btn" aria-label={t('common.close')} onClick={closeModal}>
            <X size={17} />
          </button>
        </div>
        <div className="modal-body">{content}</div>
      </div>
    </div>
  )
}

function ConfirmModal() {
  const t = useT()
  const modal = useApp((state) => state.modal)
  const closeModal = useApp((state) => state.closeModal)
  const pushToast = useApp((state) => state.pushToast)
  const [busy, setBusy] = useState(false)

  if (!modal || modal.type !== 'confirm') return null

  const run = async () => {
    setBusy(true)
    try {
      await modal.onConfirm()
      closeModal()
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeModal()
      }}
    >
      <div className="modal narrow">
        <div className="modal-header">
          <div className="row" style={{ alignItems: 'center' }}>
            <div className={`settings-section-icon ${modal.danger ? 'danger' : ''}`}>
              <AlertTriangle size={18} />
            </div>
            <div className="modal-title">{modal.title}</div>
          </div>
          <button type="button" className="icon-btn" aria-label={t('common.close')} onClick={closeModal}>
            <X size={17} />
          </button>
        </div>
        {modal.body ? (
          <div className="modal-body">
            <p className="muted small" style={{ lineHeight: 1.6 }}>
              {modal.body}
            </p>
          </div>
        ) : null}
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={closeModal} disabled={busy}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className={`btn ${modal.danger ? 'btn-danger' : 'btn-primary'}`}
            disabled={busy}
            onClick={() => void run()}
          >
            {busy ? <span className="spinner sm" /> : null}
            {modal.confirmLabel ?? t('common.confirm')}
          </button>
        </div>
      </div>
    </div>
  )
}
