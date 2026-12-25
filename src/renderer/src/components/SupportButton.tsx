import { Heart } from 'lucide-react'
import { SUPPORT_URL } from '@shared/catalog'
import { useT } from '../lib/useT'

export function SupportButton() {
  const t = useT()
  return (
    <button type="button" className="flow-button" title={t('app.openSupport')} aria-label={t('app.openSupport')} onClick={() => void window.pleton.shell.openExternal(SUPPORT_URL)}>
      <Heart aria-hidden="true" />
      <span>{t('app.support')}</span>
    </button>
  )
}
