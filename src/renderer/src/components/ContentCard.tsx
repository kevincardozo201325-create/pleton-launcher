import type { ContentHit } from '@shared/types'
import { Download, Star } from 'lucide-react'
import { useLocale } from '../lib/useT'
import { useT } from '../lib/useT'
import { formatCompact } from '../lib/format'
import { kindLabel, providerLabel } from '../lib/content'

interface ContentCardProps {
  hit: ContentHit
  favorite: boolean
  onOpen: () => void
  onToggleFavorite?: () => void
}

export function ContentCard({ hit, favorite, onOpen, onToggleFavorite }: ContentCardProps) {
  const t = useT()
  const locale = useLocale()

  return (
    <article
      className="content-card"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpen()
        }
      }}
    >
      <span className="provider-tag">{providerLabel(t, hit.provider)}</span>
      <div className="content-card-top">
        {hit.iconUrl ? (
          <img className="content-icon" src={hit.iconUrl} alt="" loading="lazy" />
        ) : (
          <div className="content-icon fallback">{hit.title.slice(0, 1).toUpperCase()}</div>
        )}
        <div style={{ minWidth: 0 }}>
          <div className="content-title">{hit.title}</div>
          <div className="content-author">
            {t('common.by')} {hit.author}
          </div>
        </div>
      </div>
      <p className="content-desc">{hit.description || '—'}</p>
      <div className="content-meta">
        <span className="row" style={{ gap: 5 }}>
          <Download size={12} />
          {formatCompact(hit.downloads, locale)}
        </span>
        <span className="tag">{kindLabel(t, hit.kind)}</span>
        {hit.gameVersions[0] ? <span className="tag">{hit.gameVersions[0]}</span> : null}
      </div>
      {onToggleFavorite ? (
        <button
          type="button"
          className={`favorite-btn ${favorite ? 'active' : ''}`}
          aria-label={favorite ? t('project.unfavorite') : t('project.favorite')}
          title={favorite ? t('project.unfavorite') : t('project.favorite')}
          onClick={(event) => {
            event.stopPropagation()
            onToggleFavorite()
          }}
        >
          <Star size={14} fill={favorite ? 'currentColor' : 'none'} />
        </button>
      ) : null}
    </article>
  )
}
