import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Newspaper, RefreshCw } from 'lucide-react'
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
  const [cardWidth, setCardWidth] = useState<number | null>(null)
  const trackRef = useRef<HTMLDivElement | null>(null)
  const filterRef = useRef<HTMLDivElement | null>(null)
  const previousFilterRef = useRef<NewsFilter>(filter)
  const [pill, setPill] = useState({ left: 0, width: 0 })
  useLayoutEffect(() => {
    const group = filterRef.current
    if (!group) return
    const measure = () => {
      const active = group.querySelector<HTMLButtonElement>('[aria-selected="true"]')
      if (active) setPill({ left: active.offsetLeft, width: active.offsetWidth })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(group)
    return () => observer.disconnect()
  }, [filter, collapsible])
  const filtered = useMemo(() => news.filter((item) =>
    filter === 'all' || item.editionTags.some((tag) => tag.toLowerCase().includes(filter))
  ), [news, filter])

  useLayoutEffect(() => {
    const track = trackRef.current
    if (!track) {
      setCardWidth(null)
      return
    }
    const measure = () => {
      const gap = Number.parseFloat(window.getComputedStyle(track).columnGap) || 16
      const width = track.clientWidth
      if (width <= 0) return
      const columns = Math.max(1, Math.floor((width + gap) / (300 + gap)))
      const nextWidth = Math.round(((width - gap * (columns - 1)) / columns) * 100) / 100
      setCardWidth((current) => (current === nextWidth ? current : nextWidth))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(track)
    return () => observer.disconnect()
  }, [filtered.length, filter, collapsible])

  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    if (previousFilterRef.current !== filter) {
      previousFilterRef.current = filter
      track.scrollLeft = 0
    }
    const update = () => {
      setLeft(track.scrollLeft > 4)
      setRight(track.scrollLeft + track.clientWidth < track.scrollWidth - 4)
    }
    update()
    track.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      track.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [filtered.length, filter, cardWidth])

  const scrollPage = (direction: -1 | 1) => {
    const track = trackRef.current
    if (!track) return
    const gap = Number.parseFloat(window.getComputedStyle(track).columnGap) || 16
    track.scrollBy({ left: direction * (track.clientWidth + gap), behavior: 'smooth' })
  }

  const toolbar = (
    <div className="news-toolbar">
      <div ref={filterRef} className="news-filter-group" role="tablist" aria-label={t('home.newsFilterLabel')}>
        <span className="news-filter-pill" aria-hidden="true" style={{ width: pill.width, transform: `translateX(${pill.left}px)` }} />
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
      {left ? <button type="button" className="news-arrow news-arrow-left" aria-label={t('home.previousNews')} onClick={() => scrollPage(-1)}><ChevronLeft size={20} /></button> : null}
      <div className="news-grid" ref={trackRef} style={cardWidth ? { gridAutoColumns: `${cardWidth}px` } : undefined}>
        {filtered.map((item) => (
          <article key={item.id} className="news-card" role={item.link ? 'button' : undefined} tabIndex={item.link ? 0 : undefined} onClick={() => { if (item.link) void window.pleton.shell.openExternal(item.link) }} onKeyDown={(event) => { if (item.link && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); void window.pleton.shell.openExternal(item.link) } }}>
            {item.imageUrl ? <div className="news-frame"><img className="news-image" src={item.imageUrl} alt="" loading="lazy" /></div> : <div className="news-image-fallback"><Newspaper size={26} /></div>}
            <div className="news-body"><div className="news-title">{item.title}</div><div className="news-meta"><span>{timeAgo(item.date, locale)}</span></div></div>
          </article>
        ))}
      </div>
      {right ? <button type="button" className="news-arrow news-arrow-right" aria-label={t('home.nextNews')} onClick={() => scrollPage(1)}><ChevronRight size={20} /></button> : null}
    </div>
  )

  if (!collapsible) {
    return (
      <section className="section home-news-section">
        <div className="section-header news-section-header">
          <div className="section-title">{t('home.news')}</div>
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
