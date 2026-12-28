import { useState, type ReactNode } from 'react'
import { Check, Trash2, X } from 'lucide-react'
import { useApp, type ModalState } from '../store/app'
import { useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { AccountsPanel } from './AccountsPanel'
import { InstallModal } from './InstallModal'
import { LogsModal } from './LogsModal'
import { ProfileEditor } from './ProfileEditor'
import { SupportModal } from './SupportModal'
import { ShareModal } from './ShareModal'
import { CodeModal } from './CodeModal'
import { CrashModal } from './CrashModal'
import { HoldButton } from './HoldButton'
import { DialogLayer } from './DialogLayer'

export function Modal() {
  const modal = useApp((state) => state.modal)
  const history = useApp((state) => state.modalHistory)
  if (!modal) return null
  const layers = [...history, modal]
  return <>{layers.map((entry, depth) => <ModalLayer key={depth} modal={entry} depth={depth} active={depth === layers.length - 1} />)}</>
}

function ModalLayer({ modal, depth, active }: { modal: ModalState; depth: number; active: boolean }) {
  const t = useT()
  const closeModal = useApp((state) => state.closeModal)

  if (modal.type === 'confirm') {
    return <ConfirmModal modal={modal} depth={depth} active={active} />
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
    case 'support':
      title = t('app.supportTitle')
      subtitle = t('app.supportSubtitle')
      narrow = true
      content = <SupportModal />
      break
    case 'share':
      title = t('share.title')
      subtitle = t('share.subtitle')
      content = <ShareModal profileId={modal.profileId} />
      break
    case 'code':
      title = t('share.useTitle')
      content = <CodeModal initial={modal.code} />
      break
    case 'crash':
      title = t('crash.title')
      content = <CrashModal profileId={modal.profileId} diagnosis={modal.diagnosis} code={modal.code} />
      break
    default:
      return null
  }

  return (
    <DialogLayer className={`modal ${wide ? 'wide' : ''} ${narrow ? 'narrow' : ''}`} titleId={`dialog-title-${depth}`}
      depth={depth} active={active} onDismiss={closeModal}>
        <div className="modal-header">
          <div>
            <div className="modal-title" id={`dialog-title-${depth}`}>{title}</div>
            {subtitle ? <div className="modal-subtitle">{subtitle}</div> : null}
          </div>
          <button type="button" className="icon-btn" aria-label={t('common.close')} onClick={closeModal}>
            <X size={17} />
          </button>
        </div>
        <div className="modal-body">{content}</div>
    </DialogLayer>
  )
}

function ConfirmModal({ modal, depth, active }: {
  modal: Extract<ModalState, { type: 'confirm' }>; depth: number; active: boolean
}) {
  const t = useT()
  const closeModal = useApp((state) => state.closeModal)
  const pushToast = useApp((state) => state.pushToast)
  const [busy, setBusy] = useState(false)

  const run = async () => {
    setBusy(true)
    try {
      await modal.onConfirm()
      closeModal()
      return true
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
      return false
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogLayer className="modal narrow" titleId={`dialog-title-${depth}`} depth={depth} active={active}
      onDismiss={() => { if (!busy) closeModal() }}>
        <div className="modal-header">
          <div className="modal-title" id={`dialog-title-${depth}`}>{modal.title}</div>
          <button type="button" className="icon-btn" aria-label={t('common.close')} onClick={closeModal} disabled={busy}>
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
          {modal.danger || modal.hold ? <HoldButton
            label={t('common.holdTo', { action: (modal.confirmLabel ?? t('common.confirm')).toLowerCase() })}
            icon={modal.danger ? Trash2 : Check}
            tone={modal.danger ? 'danger' : 'accent'}
            onConfirm={run}
          /> : <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void run()}
          >
            {busy ? <span className="spinner sm" /> : null}
            {modal.confirmLabel ?? t('common.confirm')}
          </button>}
        </div>
    </DialogLayer>
  )
}
