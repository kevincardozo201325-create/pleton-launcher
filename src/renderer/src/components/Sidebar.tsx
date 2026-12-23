import { useState } from 'react'
import { PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react'
import type { Page } from '../store/app'
import { useApp } from '../store/app'
import { useT } from '../lib/useT'
import { InstanceIcon } from './InstanceArt'
import { LauncherIcon } from './LauncherIcon'

const ACTIVE_DOWNLOAD_STATES = new Set([
  'queued',
  'downloading',
  'paused',
  'verifying',
  'installing'
])

const NAV: Page[] = ['home', 'discover', 'enchantments', 'profiles', 'skins', 'downloads']
const PINNED_KEY = 'pleton.sidebarPinned'

/** Opens over the page while it is pointed at or focused. The last button keeps it open. */
export function Sidebar() {
  const t = useT()
  const route = useApp((state) => state.route)
  const navigate = useApp((state) => state.navigate)
  const downloads = useApp((state) => state.downloads)
  const profiles = useApp((state) => state.profiles)
  const settings = useApp((state) => state.settings)
  const openModal = useApp((state) => state.openModal)
  const [pinned, setPinned] = useState(() => localStorage.getItem(PINNED_KEY) === '1')

  const activeDownloads = downloads.filter((item) => ACTIVE_DOWNLOAD_STATES.has(item.status)).length
  const quickProfiles = [...profiles]
    .sort((a, b) => Number(b.id === settings?.defaultProfileId) - Number(a.id === settings?.defaultProfileId))
    .slice(0, 4)

  const togglePinned = () => {
    localStorage.setItem(PINNED_KEY, pinned ? '0' : '1')
    setPinned(!pinned)
  }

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
        className={`nav-item ${active ? 'active' : ''}`}
        aria-current={active ? 'page' : undefined}
        onClick={() => navigate({ page })}
      >
        <span className="nav-icon">
          <LauncherIcon page={page} />
          {badge > 0 ? <span className="nav-badge">{badge}</span> : null}
        </span>
        <span className="nav-label">{t(`nav.${page}`)}</span>
      </button>
    )
  }

  return (
    <aside className={`sidebar ${pinned ? 'pinned' : ''}`}>
      <div className="sidebar-panel">
        <nav className="sidebar-group" aria-label={t('nav.menu')}>{NAV.map(navItem)}</nav>

        {profiles.length >= 2 ? (
          <div className="sidebar-group sidebar-quick" role="group" aria-label={t('sidebar.quickInstances')}>
            {quickProfiles.map((profile) => {
              const active = route.page === 'instance' && route.instanceId === profile.id
              return (
                <button
                  key={profile.id}
                  type="button"
                  className={`nav-item ${active ? 'active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => navigate({ page: 'instance', instanceId: profile.id })}
                >
                  <span className="nav-icon"><InstanceIcon profile={profile} /></span>
                  <span className="nav-label">{profile.name}</span>
                </button>
              )
            })}
            <button type="button" className="nav-item" onClick={() => openModal({ type: 'profile' })}>
              <span className="nav-icon"><Plus size={20} /></span>
              <span className="nav-label">{t('profiles.newProfile')}</span>
            </button>
          </div>
        ) : null}

        <div className="sidebar-spacer" />
        {navItem('settings')}
        <button type="button" className="nav-item" aria-pressed={pinned} onClick={togglePinned}>
          <span className="nav-icon">{pinned ? <PanelLeftClose size={20} /> : <PanelLeftOpen size={20} />}</span>
          <span className="nav-label">{pinned ? t('sidebar.collapse') : t('sidebar.keepOpen')}</span>
        </button>
      </div>
    </aside>
  )
}
