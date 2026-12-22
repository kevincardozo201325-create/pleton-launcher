import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, FolderOpen, Pencil, Play, Plus } from 'lucide-react'
import { useApp } from '../store/app'
import { useSettings } from '../lib/hooks'
import { useLocale, useT } from '../lib/useT'
import { friendlyError } from '../lib/errors'
import { formatPlaytime } from '../lib/format'
import { loaderShortLabel } from '../lib/content'
import { MinecraftNewsSection } from '../components/MinecraftNewsSection'
import hero from '../assets/minecraft-deep-freeze.jpg'

export function MinecraftHomePage() {
  const t = useT()
  const locale = useLocale()
  const settings = useSettings()
  const route = useApp((s) => s.route)
  const profiles = useApp((s) => s.profiles)
  const game = useApp((s) => s.game)
  const bedrock = useApp((s) => s.bedrock)
  const refreshBedrock = useApp((s) => s.refreshBedrock)
  const navigate = useApp((s) => s.navigate)
  const openModal = useApp((s) => s.openModal)
  const pushToast = useApp((s) => s.pushToast)
  const account = useApp((s) => s.activeAccount)
  const [selectedId, setSelectedId] = useState('')
  const [launching, setLaunching] = useState(false)
  const edition = route.edition ?? settings.defaultEdition
  const instances = useMemo(() => profiles.filter((p) => p.edition === edition), [profiles, edition])
  const selected = instances.find((p) => p.id === selectedId) ??
    instances.find((p) => p.id === settings.defaultProfileId) ?? instances[0] ?? null

  useEffect(() => {
    if (edition === 'bedrock') void refreshBedrock()
  }, [edition, refreshBedrock])

  useEffect(() => {
    if (route.section !== 'news') return
    const frame = requestAnimationFrame(() => document.getElementById('minecraft-home-news')?.scrollIntoView({ block: 'start' }))
    return () => cancelAnimationFrame(frame)
  }, [route.section])

  const play = async () => {
    if (!selected) {
      openModal({ type: 'profile', edition })
      return
    }
    setLaunching(true)
    try {
      if (edition === 'bedrock') await window.pleton.game.launchBedrock()
      else await window.pleton.game.launchJava(selected.id)
    } catch (error) {
      pushToast({ kind: 'error', title: friendlyError(error, t) })
    } finally {
      setLaunching(false)
    }
  }

  const playtime = instances.reduce((total, instance) => total + instance.playTimeMs, 0)
  return <div className="mc-home">
    {/* Artwork from the official Minecraft Deep Freeze update page. */}
    <div className="mc-hero">
      <img src={hero} alt="" />
    </div>
    <div className="mc-playbar">
      <div className="mc-instance-select">
        <span className="mc-select-mark" aria-hidden="true">{selected?.icon ? <img src={selected.icon} alt="" /> : selected?.name.slice(0, 1).toUpperCase() || '+'}</span>
        <span className="mc-select-copy"><strong>{selected?.name ?? t('profiles.newProfile')}</strong>
          <small>{selected?.java ? `${loaderShortLabel(selected.java.loader)} · ${selected.java.versionId}` : selected ? t('edition.bedrockShort') : t('settings.minecraftCreate')}</small>
        </span>
        {instances.length > 0 && <>
          <ChevronDown size={16} aria-hidden="true" />
          <select aria-label={t('home.changeInstance')} value={selected?.id ?? ''} onChange={(event) => setSelectedId(event.target.value)}>
            {instances.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </>}
      </div>
      <button type="button" className="mc-play-button" disabled={launching || game.running || (edition === 'bedrock' && !!selected && !bedrock?.installed)} onClick={() => void play()}>
        {selected ? <Play size={17} fill="currentColor" /> : <Plus size={18} />}
        {launching ? t('home.launching') : game.running && selected ? t('home.running') : selected ? t('settings.minecraftPlay') : t('profiles.newProfile')}
      </button>
      <div className="mc-play-actions">
        <button type="button" title={t('profiles.newProfile')} aria-label={t('profiles.newProfile')} onClick={() => openModal({ type: 'profile', edition })}><Plus size={18} /></button>
        {selected && <>
          <button type="button" title={t('common.openFolder')} aria-label={t('common.openFolder')} onClick={() => void window.pleton.profiles.openFolder(selected.id)}><FolderOpen size={17} /></button>
          <button type="button" title={t('common.edit')} aria-label={t('common.edit')} onClick={() => openModal({ type: 'profile', profileId: selected.id })}><Pencil size={16} /></button>
        </>}
        {account && <span className="mc-play-account">{account.name}</span>}
      </div>
    </div>
    {edition === 'bedrock' && selected && !bedrock?.installed && <div className="mc-bedrock-notice">
      <span>{t('library.bedrockNotInstalled')}</span>
      <button type="button" onClick={() => void window.pleton.bedrock.openStore()}>{t('home.openStore')}</button>
    </div>}
    <div className="mc-home-content">
      <div id="minecraft-home-news"><MinecraftNewsSection collapsible={false} /></div>
      <div className="mc-home-summary">
        <span>{t('home.totalPlaytime')} <strong>{formatPlaytime(playtime, locale)}</strong></span>
        <button type="button" onClick={() => navigate({ page: 'profiles', edition })}>{t('settings.minecraftInstallations')}</button>
      </div>
    </div>
  </div>
}
