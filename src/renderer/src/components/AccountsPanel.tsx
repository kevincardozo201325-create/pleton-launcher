import { useState } from 'react'
import {
  Check,
  LogIn,
  LogOut,
  Plus,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserRound
} from 'lucide-react'
import { useApp } from '../store/app'
import { useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { Avatar } from './Avatar'
import { DeviceCodeCard } from './DeviceCodeCard'

export function AccountsPanel() {
  const t = useT()
  const accounts = useApp((state) => state.accounts)
  const activeAccount = useApp((state) => state.activeAccount)
  const deviceCode = useApp((state) => state.deviceCode)
  const authBusy = useApp((state) => state.authBusy)
  const microsoft = useApp((state) => state.microsoft)
  const pushToast = useApp((state) => state.pushToast)
  const setDeviceCode = useApp((state) => state.setDeviceCode)
  const setAuthBusy = useApp((state) => state.setAuthBusy)
  const setActiveAccount = useApp((state) => state.setActiveAccount)
  const refreshAccounts = useApp((state) => state.refreshAccounts)

  const [offlineOpen, setOfflineOpen] = useState(false)
  const [offlineName, setOfflineName] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null)
  const [confirmLogout, setConfirmLogout] = useState(false)

  const microsoftAccounts = accounts.filter((account) => account.type === 'microsoft')

  const signIn = async () => {
    setAuthBusy(true)
    setDeviceCode(null)
    try {
      const account = await window.pleton.accounts.beginMicrosoft()
      setActiveAccount(account)
      await refreshAccounts()
      pushToast({
        kind: 'success',
        title: t('account.loginSuccess', { name: account.name })
      })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setAuthBusy(false)
      setDeviceCode(null)
    }
  }

  const cancelSignIn = async () => {
    try {
      await window.pleton.accounts.cancelMicrosoft()
    } catch {
      /* the pending sign-in handles the rejection */
    }
  }

  const addOffline = async () => {
    const name = offlineName.trim()
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) {
      pushToast({ kind: 'warning', title: t('errors.invalidUsername') })
      return
    }
    setBusy(true)
    try {
      const account = await window.pleton.accounts.addOffline(name)
      setActiveAccount(account)
      await refreshAccounts()
      setOfflineName('')
      setOfflineOpen(false)
      pushToast({ kind: 'success', title: t('account.offlineAdded') })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setBusy(false)
    }
  }

  const useAccount = async (id: string) => {
    if (activeAccount?.id === id) return
    setBusy(true)
    try {
      const account = await window.pleton.accounts.setActive(id)
      setActiveAccount(account)
      await refreshAccounts()
      pushToast({ kind: 'success', title: t('account.switched') })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setBusy(false)
    }
  }

  const removeAccount = async (id: string) => {
    setBusy(true)
    try {
      await window.pleton.accounts.remove(id)
      await refreshAccounts()
      setConfirmRemove(null)
      pushToast({ kind: 'success', title: t('account.removed') })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setBusy(false)
    }
  }

  const logout = async () => {
    setBusy(true)
    try {
      await window.pleton.accounts.logout()
      await refreshAccounts()
      setConfirmLogout(false)
      pushToast({ kind: 'success', title: t('account.loggedOut') })
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <p className="hint">{t('account.subtitle')}</p>

      {deviceCode ? <DeviceCodeCard info={deviceCode} onCancel={() => void cancelSignIn()} /> : null}

      {microsoft && !microsoft.encryptionAvailable ? (
        <div className="notice warning">
          <ShieldOff size={16} />
          <span>{t('account.encryptionWarning')}</span>
        </div>
      ) : microsoft?.encryptionAvailable ? (
        <div className="notice">
          <ShieldCheck size={16} />
          <span>{t('account.securityNote')}</span>
        </div>
      ) : null}

      <div className="stack" style={{ gap: 8 }}>
        {accounts.length === 0 ? (
          <div className="notice">
            <UserRound size={16} />
            <span>{t('account.noAccounts')}</span>
          </div>
        ) : (
          accounts.map((account) => {
            const active = activeAccount?.id === account.id
            return (
              <div key={account.id} className={`account-row ${active ? 'active' : ''}`}>
                <Avatar name={account.name} skinUrl={account.skinUrl} size={38} />
                <div className="account-row-info">
                  <div className="account-row-name">
                    {account.name}
                    {active ? (
                      <span className="badge badge-accent">
                        <Check size={11} />
                        {t('account.active')}
                      </span>
                    ) : null}
                    {account.type === 'microsoft' ? (
                      <span className="badge badge-java">{t('account.microsoft')}</span>
                    ) : (
                      <span className="badge">{t('account.offline')}</span>
                    )}
                    {account.type === 'microsoft' ? (
                      <span className={`badge ${account.licensed ? 'badge-success' : 'badge-warning'}`}>
                        {account.licensed ? (
                          <ShieldCheck size={11} />
                        ) : (
                          <ShieldOff size={11} />
                        )}
                        {account.licensed ? t('account.licensed') : t('account.unlicensed')}
                      </span>
                    ) : (
                      <span className="badge badge-warning">{t('account.unlicensed')}</span>
                    )}
                  </div>
                  <div className="account-row-meta">
                    {account.type === 'microsoft'
                      ? t('account.microsoftDesc')
                      : t('account.offlineDesc')}
                  </div>
                </div>
                {!active ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={busy}
                    onClick={() => void useAccount(account.id)}
                  >
                    {t('account.switchTo')}
                  </button>
                ) : null}
                {confirmRemove === account.id ? (
                  <div className="row" style={{ gap: 5 }}>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={busy}
                      onClick={() => void removeAccount(account.id)}
                    >
                      {t('common.confirm')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setConfirmRemove(null)}
                    >
                      {t('common.cancel')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="icon-btn danger"
                    title={t('account.remove')}
                    aria-label={t('account.remove')}
                    disabled={busy}
                    onClick={() => setConfirmRemove(account.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            )
          })
        )}
      </div>

      {offlineOpen ? (
        <div className="panel" style={{ padding: 14 }}>
          <div className="field">
            <label className="label" htmlFor="offline-name">
              {t('account.offlineName')}
            </label>
            <input
              id="offline-name"
              className="input"
              value={offlineName}
              maxLength={16}
              placeholder={t('account.offlinePlaceholder')}
              onChange={(event) => setOfflineName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void addOffline()
              }}
            />
            <span className="hint">{t('account.offlineWarning')}</span>
          </div>
          <div className="row mt-10" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setOfflineOpen(false)}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy || !offlineName.trim()}
              onClick={() => void addOffline()}
            >
              {busy ? t('common.creating') : t('account.addOffline')}
            </button>
          </div>
        </div>
      ) : null}

      <div className="row wrap">
        <button
          type="button"
          className="btn btn-primary"
          disabled={authBusy || busy}
          onClick={() => void signIn()}
        >
          {authBusy ? <span className="spinner sm" /> : <LogIn size={15} />}
          {authBusy ? t('account.loginWaiting') : t('account.addMicrosoft')}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={busy}
          onClick={() => setOfflineOpen((open) => !open)}
        >
          <Plus size={15} />
          {t('account.addOffline')}
        </button>
        {microsoftAccounts.length > 0 ? (
          confirmLogout ? (
            <div className="row" style={{ gap: 5, marginLeft: 'auto' }}>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={busy}
                onClick={() => void logout()}
              >
                {t('common.confirm')}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setConfirmLogout(false)}
              >
                {t('common.cancel')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ marginLeft: 'auto' }}
              disabled={busy}
              onClick={() => setConfirmLogout(true)}
            >
              <LogOut size={15} />
              {t('account.logoutMicrosoft')}
            </button>
          )
        ) : null}
      </div>
      <p className="hint">{t('account.manageHint')}</p>
    </div>
  )
}
