import type { ContentHit } from '@shared/types'
import { Check, Star } from 'lucide-react'
import { useLocale, useT } from '../lib/useT'
import { formatCompact, timeAgo } from '../lib/format'
import { kindLabel, loaderShortLabel } from '../lib/content'
import { isDownloadOf, useDownloadState } from '../lib/projectDownload'
import { DownloadButton } from './DownloadButton'

interface ContentCardProps {
  hit: ContentHit
  favorite: boolean
  /** The target already has it: nothing to install. */
  installed?: boolean
  /** Some instances have it; installing into another one stays possible. */
  installedIn?: string
  onOpen: () => void
  onInstall: () => void
  onToggleFavorite: () => void
}

/** One search result as a full-width row: what it is on the left, what to do with it on the right. */
export function ContentCard({ hit, favorite, installed, installedIn, onOpen, onInstall, onToggleFavorite }: ContentCardProps) {
  const t = useT()
  const locale = useLocale()
  const download = useDownloadState(isDownloadOf(hit.title))
  const favoriteLabel = favorite ? t('project.unfavorite') : t('project.favorite')
  const facts = [
    kindLabel(t, hit.kind),
    (hit.loaders ?? []).slice(0, 3).map(loaderShortLabel).join(', '),
    installedIn ? t('common.installedIn', { names: installedIn }) : ''
  ].filter(Boolean)

  return (
    <article
      className="content-row"
      onClick={(event) => {
        if (!(event.target as HTMLElement).closest('button')) onOpen()
      }}
    >
      {hit.iconUrl ? (
        <img className="content-icon" src={hit.iconUrl} alt="" loading="lazy" />
      ) : (
        <div className="content-icon fallback" aria-hidden="true">{hit.title.slice(0, 1).toUpperCase()}</div>
      )}
      <div className="content-row-copy">
        <div className="content-row-heading">
          <h3>{hit.title}</h3>
          <span>{t('common.by')} {hit.author}</span>
        </div>
        <p title={hit.description}>{hit.description}</p>
        <div className="content-row-facts">
          {facts.map((fact) => <span key={fact}>{fact}</span>)}
        </div>
      </div>
      <div className="content-row-stats">
        <strong>{formatCompact(hit.downloads, locale)} {t('common.downloadsCount')}</strong>
        <span>{t('common.updated')} {timeAgo(hit.dateModified, locale)}</span>
      </div>
      <div className="content-row-actions">
        <button type="button" className={`icon-btn ${favorite ? 'active' : ''}`} aria-label={`${favoriteLabel}: ${hit.title}`} title={favoriteLabel} onClick={onToggleFavorite}>
          <Star size={16} fill={favorite ? 'currentColor' : 'none'} />
        </button>
        <button type="button" className="btn btn-ghost" aria-label={`${t('common.view')}: ${hit.title}`} onClick={onOpen}>{t('common.view')}</button>
        {installed ? (
          <button type="button" className="btn btn-secondary btn-sm" disabled>
            <Check size={15} aria-hidden="true" />{t('common.installed')}
          </button>
        ) : (
          <DownloadButton
            size="sm"
            status={download.status}
            progress={download.progress}
            label={t('common.install')}
            description={`${t('common.install')}: ${hit.title}`}
            onStart={onInstall}
            onCancel={download.cancellable && download.id ? () => void window.pleton.downloads.cancel(download.id as string) : undefined}
          />
        )}
      </div>
    </article>
  )
}
