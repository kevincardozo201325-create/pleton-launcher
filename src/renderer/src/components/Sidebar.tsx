import {
  Compass,
  Calculator,
  Download,
  FolderOpen,
  Home,
  Layers,
  Plus,
  Settings
} from 'lucide-react'
import type { Page } from '../store/app'
import { useApp } from '../store/app'
import { useT } from '../lib/useT'
import { Avatar } from './Avatar'
import { loaderShortLabel } from '../lib/content'

const ACTIVE_DOWNLOAD_STATES = new Set([
  'queued',
  'downloading',
  'paused',
  'verifying',
  'installing'
])

const NAV: Array<{ page: Page; key: string; icon: typeof Home }> = [
  { page: 'home', key: 'nav.home', icon: Home },
  { page: 'discover', key: 'nav.discover', icon: Compass },
  { page: 'enchantments', key: 'nav.enchantments', icon: Calculator },
  { page: 'profiles', key: 'nav.profiles', icon: Layers },
  { page: 'library', key: 'nav.library', icon: FolderOpen },
  { page: 'downloads', key: 'nav.downloads', icon: Download },
  { page: 'settings', key: 'nav.settings', icon: Settings }
]

export function Sidebar() {
  const t = useT()
  const route = useApp((state) => state.route)
  const navigate = useApp((state) => state.navigate)
  const downloads = useApp((state) => state.downloads)
  const activeAccount = useApp((state) => state.activeAccount)
  const appVersion = useApp((state) => state.appVersion)
  const profiles = useApp((state) => state.profiles)
  const settings = useApp((state) => state.settings)
  const openModal = useApp((state) => state.openModal)

  const activeDownloads = downloads.filter((item) => ACTIVE_DOWNLOAD_STATES.has(item.status)).length
  const quickProfiles = [...profiles]
    .sort((a, b) => Number(b.id === settings?.defaultProfileId) - Number(a.id === settings?.defaultProfileId))
    .slice(0, 4)

  return (
    <aside className="sidebar">
      <div className="nav-label">{t('nav.menu')}</div>
      {NAV.map((item) => {
        const Icon = item.icon
        const active =
          route.page === item.page ||
          (item.page === 'discover' && route.page === 'project') ||
          (item.page === 'profiles' && route.page === 'instance')
        return (
          <button
            key={item.page}
            type="button"
            className={`nav-item ${active ? 'active' : ''}`}
            onClick={() => navigate({ page: item.page })}
          >
            <Icon size={17} />
            <span>{t(item.key)}</span>
            {item.page === 'downloads' && activeDownloads > 0 ? (
              <span className="nav-badge">{activeDownloads}</span>
            ) : null}
          </button>
        )
      })}

      {quickProfiles.length > 0 ? (
        <div className="sidebar-quick-instances">
          <div className="nav-label">{t('sidebar.quickInstances')}</div>
          {quickProfiles.map((profile) => {
            const active = route.page === 'instance' && route.instanceId === profile.id
            return (
              <button
                key={profile.id}
                type="button"
                className={`sidebar-quick-item ${active ? 'active' : ''}`}
                title={`${profile.name} · ${profile.java ? `${loaderShortLabel(profile.java.loader)} ${profile.java.versionId}` : t(`edition.${profile.edition}`)}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => navigate({ page: 'instance', instanceId: profile.id })}
              >
                <span className="sidebar-quick-icon">
                  {profile.icon ? <img src={profile.icon} alt="" /> : profile.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="sidebar-quick-copy">
                  <strong>{profile.name}</strong>
                  <small>{profile.java ? `${loaderShortLabel(profile.java.loader)} · ${profile.java.versionId}` : t(`edition.${profile.edition}`)}</small>
                </span>
              </button>
            )
          })}
          {profiles.length > quickProfiles.length ? (
            <button type="button" className="btn btn-ghost sidebar-quick-more" onClick={() => navigate({ page: 'profiles' })}>
              {t('sidebar.allInstances')}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="sidebar-spacer" />
      <button
        type="button"
        className="btn btn-primary btn-sm"
        onClick={() => openModal({ type: 'profile' })}
      >
        <Plus size={14} />
        {t('profiles.newProfile')}
      </button>
      <div className="sidebar-divider" />
      <button
        type="button"
        className="account-mini"
        onClick={() => openModal({ type: 'account' })}
        title={t('account.title')}
      >
        <Avatar
          name={activeAccount?.name ?? '?'}
          skinUrl={activeAccount?.skinUrl}
          size={32}
        />
        <div className="account-mini-info">
          <div className="account-mini-name">
            {activeAccount?.name ?? t('home.noAccount')}
          </div>
          <div className="account-mini-type">
            {activeAccount
              ? activeAccount.type === 'microsoft'
                ? t('account.microsoft')
                : t('account.offline')
              : t('home.addAccount')}
          </div>
        </div>
      </button>
      <div className="sidebar-version">
        <span>PLETON v{appVersion || '1.0.0'}</span>
        <span>{t('edition.javaShort')} + {t('edition.bedrockShort')}</span>
      </div>
    </aside>
  )
}
