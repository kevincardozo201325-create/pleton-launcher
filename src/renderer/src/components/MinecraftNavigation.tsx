import { ChevronDown } from 'lucide-react'
import type { Edition } from '@shared/types'
import { useApp } from '../store/app'
import { useT } from '../lib/useT'
import { Avatar } from './Avatar'
import { LauncherIcon } from './LauncherIcon'
import type { Page } from '../store/app'

function BlockIcon({ edition }: { edition: Edition }) {
  return <svg className="mc-block-icon" viewBox="0 0 32 32" shapeRendering="crispEdges" aria-hidden="true">
    <path fill="#65472d" d="M2 11l14 5v14L2 25z" />
    <path fill="#493421" d="M16 16l14-5v14l-14 5z" />
    <path fill="#79583b" d="M4 17l4 1v3l-4-1zm7 4l3 1v4l-3-1zm7-1l4-1v3l-4 1zm7 2l3-1v3l-3 1z" />
    <path fill={edition === 'java' ? '#618c39' : '#697e4c'} d="M2 10l14-6 14 6-14 6z" />
    <path fill="#4b712d" d="M2 10l14 6v5l-3-1v-2l-3-1v2l-4-2v-2l-4-2z" />
    <path fill="#375525" d="M16 16l14-6v5l-4 2v-2l-4 2v3l-6 2z" />
    <path fill="#82a64c" d="M7 10l5-2 4 2-5 2zm11-3l4 2-4 2-4-2zm3 5l5-2 2 1-5 2z" />
  </svg>
}

const LINKS: Array<{ page: Page; key: string }> = [
  { page: 'profiles', key: 'nav.profiles' },
  { page: 'discover', key: 'nav.discover' },
  { page: 'enchantments', key: 'nav.enchantments' },
  { page: 'downloads', key: 'nav.downloads' }
]

export function MinecraftSidebar() {
  const t = useT()
  const route = useApp((s) => s.route)
  const settings = useApp((s) => s.settings)
  const account = useApp((s) => s.activeAccount)
  const version = useApp((s) => s.appVersion)
  const navigate = useApp((s) => s.navigate)
  const openModal = useApp((s) => s.openModal)
  const instance = useApp((s) => s.profiles.find((p) => p.id === s.route.instanceId))
  const activeEdition = route.page === 'instance' ? instance?.edition : route.edition

  return <aside className="mc-sidebar" aria-label={t('nav.menu')}>
    <button type="button" className="mc-account" onClick={() => openModal({ type: 'account' })}>
      <Avatar name={account?.name ?? '?'} skinUrl={account?.skinUrl} size={28} square />
      <span><strong>{account?.name ?? t('home.noAccount')}</strong><small>{account ? (account.type === 'microsoft' ? t('account.microsoft') : t('account.offline')) : t('home.addAccount')}</small></span>
      <ChevronDown size={15} />
    </button>
    <nav className="mc-side-nav">
      <button type="button" className={`mc-nav-item ${route.page === 'home' && !route.edition ? 'active' : ''}`} onClick={() => navigate({ page: 'home' })}>
        <LauncherIcon page="home" /><span>{t('nav.home')}</span>
      </button>
      {(['java', 'bedrock'] as const).filter((edition) => settings?.editions[edition]).map((edition) => (
        <button type="button" key={edition} className={`mc-nav-item ${activeEdition === edition && ['home', 'profiles', 'instance'].includes(route.page) ? 'active' : ''}`} onClick={() => navigate({ page: 'home', edition })}>
          <BlockIcon edition={edition} /><span className="mc-edition-label"><strong>Minecraft:</strong><small>{t(`edition.${edition}Short`)} Edition</small></span>
        </button>
      ))}
      {LINKS.map(({ page, key }) => {
        const active = route.page === page || (page === 'discover' && route.page === 'project')
        return <button key={page} type="button" className={`mc-nav-item ${active && !activeEdition ? 'active' : ''}`} onClick={() => navigate({ page })}>
          <LauncherIcon page={page} /><span>{t(key)}</span>
        </button>
      })}
    </nav>
    <div className="mc-side-bottom">
      <button type="button" className={`mc-nav-item ${route.page === 'settings' ? 'active' : ''}`} onClick={() => navigate({ page: 'settings' })}>
        <LauncherIcon page="settings" /><span>{t('nav.settings')}</span>
      </button>
      <div className="mc-version">PLETON v{version || '1.0.0'}</div>
    </div>
  </aside>
}

export function MinecraftHeader() {
  const t = useT()
  const route = useApp((s) => s.route)
  const settings = useApp((s) => s.settings)
  const instance = useApp((s) => s.profiles.find((p) => p.id === s.route.instanceId))
  const navigate = useApp((s) => s.navigate)
  const edition = (route.page === 'instance' ? instance?.edition : route.edition) ?? settings?.defaultEdition ?? 'java'
  const tabs = [
    { id: 'play', label: t('settings.minecraftPlay'), route: { page: 'home' as const, edition } },
    { id: 'installations', label: t('settings.minecraftInstallations'), route: { page: 'profiles' as const, edition } },
    { id: 'news', label: t('settings.minecraftNews'), route: { page: 'home' as const, edition, section: 'news' as const } }
  ]
  const active = route.page === 'home' ? (route.section === 'news' ? 'news' : 'play') : 'installations'
  return <header className="mc-header">
    <div className="mc-header-title">{route.page === 'profiles' && !route.edition ? 'Minecraft' : `Minecraft: ${t(`edition.${edition}Short`)} Edition`}</div>
    <nav aria-label={t(`edition.${edition}`)} className="mc-tabs">
      {tabs.map((tab) => <button key={tab.id} type="button" className={active === tab.id ? 'active' : ''}
        aria-current={active === tab.id ? 'page' : undefined} onClick={() => navigate(tab.route)}>{tab.label}</button>)}
    </nav>
  </header>
}
