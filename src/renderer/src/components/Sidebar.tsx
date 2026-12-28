import type { Page } from '../store/app'
import { useApp } from '../store/app'
import { useT } from '../lib/useT'
import { LauncherIcon } from './LauncherIcon'

const ACTIVE_DOWNLOAD_STATES = new Set([
  'queued',
  'downloading',
  'paused',
  'verifying',
  'installing'
])

const NAV: Page[] = ['home', 'profiles', 'discover', 'skins', 'enchantments', 'downloads']

/** A fixed rail: every destination keeps its name in view. */
export function Sidebar() {
  const t = useT()
  const route = useApp((state) => state.route)
  const navigate = useApp((state) => state.navigate)
  const downloads = useApp((state) => state.downloads)

  const activeDownloads = downloads.filter((item) => ACTIVE_DOWNLOAD_STATES.has(item.status)).length

  const navItem = (page: Page) => {
    const active =
      route.page === page ||
      (page === 'discover' && route.page === 'project') ||
      (page === 'profiles' && route.page === 'instance')
    const badge = page === 'downloads' ? activeDownloads : 0
    return (
      <button
        key={page}
        type="button"
        className={`rail-item ${active ? 'active' : ''}`}
        aria-current={active ? 'page' : undefined}
        onClick={() => navigate({ page })}
      >
        <span className="rail-icon">
          <LauncherIcon page={page} />
          {badge > 0 ? <span className="nav-badge">{badge}</span> : null}
        </span>
        <span className="rail-label">{t(`sidebar.short.${page}`)}</span>
      </button>
    )
  }

  return (
    <aside className="rail">
      <nav aria-label={t('nav.menu')}>{NAV.map(navItem)}</nav>
      {navItem('settings')}
    </aside>
  )
}
