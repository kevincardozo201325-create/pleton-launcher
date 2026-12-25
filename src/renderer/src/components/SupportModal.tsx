import { useEffect, useState } from 'react'
import { Heart, RefreshCw } from 'lucide-react'
import { SUPPORT_URL } from '@shared/catalog'
import { useT, useLocale } from '../lib/useT'
import { forgetSupporters, loadSupporters, type Supporter } from '../lib/supporters'

type BoardState =
  | { status: 'loading' }
  | { status: 'ready'; list: Supporter[] }
  | { status: 'error' }

export function SupportModal() {
  const t = useT()
  const locale = useLocale()
  const [board, setBoard] = useState<BoardState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    setBoard({ status: 'loading' })
    loadSupporters()
      .then((list) => { if (alive) setBoard({ status: 'ready', list }) })
      .catch(() => { if (alive) setBoard({ status: 'error' }) })
    return () => { alive = false }
  }, [attempt])

  const money = (entry: Supporter) => new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: entry.currency,
    maximumFractionDigits: entry.amount % 1 === 0 ? 0 : 2
  }).format(entry.amount)

  return (
    <div className="support-panel">
      <p className="support-intro">{t('app.supportIntro')}</p>
      <button type="button" className="btn btn-primary" onClick={() => void window.pleton.shell.openExternal(SUPPORT_URL)}>
        <Heart size={16} aria-hidden="true" />
        {t('app.supportDonate')}
      </button>
      <section className="support-board" aria-labelledby="support-board-title">
        <h3 className="support-board-title" id="support-board-title">{t('app.supportBoard')}</h3>
        {board.status === 'loading' ? (
          <p className="support-note" role="status">{t('app.supportLoading')}</p>
        ) : board.status === 'error' ? (
          <div className="support-error">
            <p className="support-note">{t('app.supportError')}</p>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => { forgetSupporters(); setAttempt((n) => n + 1) }}>
              <RefreshCw size={14} aria-hidden="true" />
              {t('app.supportRetry')}
            </button>
          </div>
        ) : board.list.length === 0 ? (
          <p className="support-note">{t('app.supportEmpty')}</p>
        ) : (
          <ol className="support-list">
            {board.list.map((entry, index) => (
              <li key={`${entry.name}-${index}`} className="support-row">
                <span className="support-rank" aria-hidden="true">{index + 1}</span>
                <span className="support-name">{entry.name}</span>
                <span className="support-amount">{money(entry)}</span>
              </li>
            ))}
          </ol>
        )}
        <p className="support-note support-foot">{t('app.supportNote')}</p>
      </section>
    </div>
  )
}
