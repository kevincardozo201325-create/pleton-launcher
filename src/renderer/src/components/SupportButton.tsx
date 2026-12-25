import { Heart } from 'lucide-react'
import { useT } from '../lib/useT'
import { useApp } from '../store/app'

export function SupportButton() {
  const t = useT()
  const openModal = useApp((state) => state.openModal)
  return (
    <button type="button" className="flow-button" title={t('app.openSupport')} aria-label={t('app.openSupport')} onClick={() => openModal({ type: 'support' })}>
      <Heart aria-hidden="true" />
      <span>{t('app.support')}</span>
    </button>
  )
}
