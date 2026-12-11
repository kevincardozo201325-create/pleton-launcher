import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, RefreshCw, Sparkles } from 'lucide-react'
import { useApp } from '../store/app'
import { useLocale, useT } from '../lib/useT'
import { timeAgo } from '../lib/format'

type NewsFilter = 'all' | 'java' | 'bedrock'

export function MinecraftNewsSection({ collapsible = true }: { collapsible?: boolean }) {
  const t = useT()
  const locale = useLocale()
  const news = useApp((state) => state.news)
  const refreshNews = useApp((state) => state.refreshNews)
  const [filter, setFilter] = useState<NewsFilter>('all')
  const [left, setLeft] = useState(false)
  const [right, setRight] = useState(false)
  const trackRef = useRef<HTMLDivElement | null>(null)
  const filtered = useMemo(() => news.filter((item) =>
    filter === 'all' || item.editionTags.some((tag) => tag.toLowerCase().includes(filter))
  ), [news, filter])

  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    const update = () => {
      setLeft(track.scrollLeft > 4)
      setRight(track.scrollLeft + track.clientWidth < track.scrollWidth - 4)
    }
    track.scrollLeft = 0
    update()
    track.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      track.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [filtered.length, filter])

  const toolbar = (
    <div className="news-toolbar">
      <div className="news-filter-group" role="tablist" aria-label={t('home.newsFilterLabel')}>
        {(['all', 'java', 'bedrock'] as const).map((item) => (
          <button key={item} type="button" role="tab" aria-selected={filter === item} className={`news-filter-chip ${filter === item ? 'active' : ''}`} onClick={() => setFilter(item)}>
            {t(`home.newsFilter.${item}`)}
          </button>
        ))}
      </div>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refreshNews(true)}><RefreshCw size={13} />{t('common.refresh')}</button>
    </div>
  )
  const feed = news.length === 0 ? <div className="empty"><div className="empty-title">{t('home.newsEmpty')}</div></div> : filtered.length === 0 ? <div className="empty"><div className="empty-title">{t('home.newsCategoryEmpty')}</div></div> : (
    <div className="news-carousel">
      {left ? <button type="button" className="news-arrow news-arrow-left" aria-label={t('home.previousNews')} onClick={() => trackRef.current?.scrollBy({ left: -(trackRef.current.clientWidth * 0.78), behavior: 'smooth' })}><ChevronLeft size={20} /></button> : null}
      <div className="news-grid" ref={trackRef}>
        {filtered.map((item) => (
          <article key={item.id} className="news-card" role={item.link ? 'button' : undefined} tabIndex={item.link ? 0 : undefined} onClick={() => { if (item.link) void window.pleton.shell.openExternal(item.link) }} onKeyDown={(event) => { if (item.link && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); void window.pleton.shell.openExternal(item.link) } }}>
            {item.imageUrl ? <img className="news-image" src={item.imageUrl} alt="" loading="lazy" /> : <div className="news-image-fallback"><Sparkles size={26} /></div>}
            <div className="news-body"><div className="news-meta"><span>{item.category}</span><span>·</span><span>{timeAgo(item.date, locale)}</span></div><div className="news-title">{item.title}</div></div>
          </article>
        ))}
      </div>
      {right ? <button type="button" className="news-arrow news-arrow-right" aria-label={t('home.nextNews')} onClick={() => trackRef.current?.scrollBy({ left: trackRef.current.clientWidth * 0.78, behavior: 'smooth' })}><ChevronRight size={20} /></button> : null}
    </div>
  )

  if (!collapsible) {
    return (
      <section className="section home-news-section">
        <div className="section-header news-section-header">
          <div className="section-title"><CalendarDays size={17} />{t('home.news')}</div>
          {toolbar}
        </div>
        {feed}
      </section>
    )
  }

  return <details className="minecraft-news-disclosure">
    <summary><CalendarDays size={16} />{t('home.news')}<span>{t('home.newsSecondary')}</span></summary>
    <div className="minecraft-news-content">{toolbar}{feed}</div>
  </details>
}
