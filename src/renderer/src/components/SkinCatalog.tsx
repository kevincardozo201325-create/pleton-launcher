import { useEffect, useMemo, useState } from 'react'
import { Check, Search } from 'lucide-react'
import type { SkinCatalogArms, SkinCatalogItem, SkinVariant } from '@shared/types'
import { EmptyState } from './EmptyState'
import { SkinHead } from './SkinHead'
import { SkinPart } from './SkinPart'
import { SkinThumb3D } from './SkinThumb3D'
import { Select } from './Select'
import { friendlyError } from '../lib/errors'
import {
  SKIN_COSMETICS,
  SKIN_PRESETS,
  findSkinCosmetic,
  type OnlineSkinSelection,
  type SkinCosmeticSection,
  type SkinPreset,
  type SkinPresetCategory
} from '../lib/skinCatalog'
import { SKIN_PARTS, type SkinPartId } from '../lib/skinParts'
import { useT } from '../lib/useT'

type CatalogTab = 'skins' | 'cosmetics' | 'online' | 'parts'
type CategoryFilter = 'all' | SkinPresetCategory
type ArmsFilter = 'all' | SkinCatalogArms
type Translation = ReturnType<typeof useT>

const ONLINE_CREDIT = { text: 'Catalogue by Mosaicary', url: 'https://mosaicary.com/skins?from=pleton' }
const COSMETIC_SECTIONS: SkinCosmeticSection[] = ['headwear', 'top', 'trousers', 'shoes']
const PART_LABEL_KEYS: Record<SkinPartId, string> = {
  head: 'skins.catalog.partsHead',
  rightArm: 'skins.catalog.partsRightArm',
  torso: 'skins.catalog.partsTorso',
  leftArm: 'skins.catalog.partsLeftArm',
  rightLeg: 'skins.catalog.partsRightLeg',
  leftLeg: 'skins.catalog.partsLeftLeg'
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

function matchesQuery(query: string, parts: string[]): boolean {
  const tokens = normalizeText(query).split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return true
  const haystack = normalizeText(parts.join(' '))
  return tokens.every((token) => haystack.includes(token))
}

function variantLabel(t: Translation, variant: SkinVariant): string {
  return variant === 'slim' ? t('skins.slim') : t('skins.classic')
}

function categoryLabel(t: Translation, category: SkinPresetCategory): string {
  return category === 'themed' ? t('skins.catalog.categoryThemed') : t('skins.catalog.categoryDefault')
}

interface SkinCatalogProps {
  selectedPresetId: string | null
  selectedCosmeticId: string | null
  selectedOnlineKey: string | null
  basePreviewSrc: string | null
  baseVariant: SkinVariant
  baseName: string
  baseIsLegacy: boolean
  disabled: boolean
  resetKey: number
  onSelectPreset: (preset: SkinPreset) => void
  onSelectCosmetic: (cosmeticId: string | null) => void
  onSelectOnlineSkin: (skin: OnlineSkinSelection) => void
  onAddSkinParts: (sourceUrl: string, parts: SkinPartId[]) => void
}

export function SkinCatalog({
  selectedPresetId,
  selectedCosmeticId,
  selectedOnlineKey,
  basePreviewSrc,
  baseVariant,
  baseName,
  baseIsLegacy,
  disabled,
  resetKey,
  onSelectPreset,
  onSelectCosmetic,
  onSelectOnlineSkin,
  onAddSkinParts
}: SkinCatalogProps) {
  const t = useT()
  const [tab, setTab] = useState<CatalogTab>('skins')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<CategoryFilter>('all')
  const [onlineQuery, setOnlineQuery] = useState('')
  const [onlineArms, setOnlineArms] = useState<ArmsFilter>('all')
  const [onlineItems, setOnlineItems] = useState<SkinCatalogItem[]>([])
  const [onlinePage, setOnlinePage] = useState(1)
  const [onlinePages, setOnlinePages] = useState(1)
  const [onlineLoading, setOnlineLoading] = useState(false)
  const [onlineLoadingMore, setOnlineLoadingMore] = useState(false)
  const [onlineError, setOnlineError] = useState<unknown>(null)
  const [onlineActionError, setOnlineActionError] = useState<unknown>(null)
  const [onlineDownloadingId, setOnlineDownloadingId] = useState<string | null>(null)
  const [onlineCredit, setOnlineCredit] = useState(ONLINE_CREDIT)
  const [partSkin, setPartSkin] = useState<{
    id: string
    name: string
    dataUrl: string
  } | null>(null)
  const [partChoice, setPartChoice] = useState<SkinPartId[]>([])
  const [partDownloadingId, setPartDownloadingId] = useState<string | null>(null)
  const [partError, setPartError] = useState<unknown>(null)

  useEffect(() => {
    setTab('skins')
    setQuery('')
    setCategory('all')
    setOnlineQuery('')
    setOnlineArms('all')
    setOnlineError(null)
    setOnlineActionError(null)
    setPartSkin(null)
    setPartChoice([])
    setPartDownloadingId(null)
    setPartError(null)
  }, [resetKey])

  useEffect(() => {
    if (tab !== 'online' && tab !== 'parts') return
    let cancelled = false
    setOnlineLoading(true)
    setOnlineError(null)
    setOnlineActionError(null)
    const timer = setTimeout(() => {
      window.pleton.skins
        .catalog({
          query: onlineQuery.trim() || undefined,
          arms: onlineArms === 'all' ? undefined : onlineArms,
          sort: 'popular',
          page: 1,
          per: 24
        })
        .then((result) => {
          if (cancelled) return
          setOnlineItems(result.items)
          setOnlinePage(result.page)
          setOnlinePages(result.pages)
          if (result.credit) setOnlineCredit(result.credit)
        })
        .catch((error: unknown) => {
          if (cancelled) return
          setOnlineItems([])
          setOnlinePages(1)
          setOnlineError(error)
        })
        .finally(() => {
          if (!cancelled) setOnlineLoading(false)
        })
    }, 350)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [tab, onlineQuery, onlineArms])

  const activeCosmetic = findSkinCosmetic(selectedCosmeticId)

  const presets = useMemo(
    () =>
      SKIN_PRESETS.filter((preset) => category === 'all' || preset.category === category).filter(
        (preset) =>
          matchesQuery(query, [
            t(`skins.catalog.presets.${preset.id}.name`),
            t(`skins.catalog.presets.${preset.id}.desc`),
            ...preset.keywords,
            variantLabel(t, preset.variant),
            categoryLabel(t, preset.category)
          ])
      ),
    [category, query, t]
  )

  const cosmeticItems = useMemo(
    () =>
      SKIN_COSMETICS.filter((cosmetic) =>
        matchesQuery(query, [
          t(`skins.catalog.cosmetics.${cosmetic.id}.name`),
          ...cosmetic.keywords
        ])
      ),
    [query, t]
  )

  const cosmeticGroups = useMemo(
    () =>
      COSMETIC_SECTIONS.map((section) => ({
        section,
        items: cosmeticItems.filter((cosmetic) => cosmetic.section === section)
      })).filter((group) => group.items.length > 0),
    [cosmeticItems]
  )

  const changeTab = (next: CatalogTab) => {
    setTab(next)
    setQuery('')
    setOnlineError(null)
    setOnlineActionError(null)
    setPartError(null)
  }

  const clearFilters = () => {
    if (tab === 'online' || tab === 'parts') {
      setOnlineQuery('')
      setOnlineArms('all')
      return
    }
    setQuery('')
    setCategory('all')
  }

  const usesOnlineSearch = tab === 'online' || tab === 'parts'
  const searchValue = usesOnlineSearch ? onlineQuery : query
  const setSearchValue = (value: string) => {
    if (usesOnlineSearch) setOnlineQuery(value)
    else setQuery(value)
  }
  const placeholder =
    tab === 'parts'
      ? t('skins.catalog.searchParts')
      : tab === 'online'
        ? t('skins.catalog.searchOnline')
        : tab === 'cosmetics'
          ? t('skins.catalog.searchCosmetics')
          : t('skins.catalog.searchSkins')

  const loadMoreOnline = async () => {
    if (onlineLoading || onlineLoadingMore || disabled || onlinePage >= onlinePages) return
    setOnlineLoadingMore(true)
    setOnlineError(null)
    try {
      const result = await window.pleton.skins.catalog({
        query: onlineQuery.trim() || undefined,
        arms: onlineArms === 'all' ? undefined : onlineArms,
        sort: 'popular',
        page: onlinePage + 1,
        per: 24
      })
      setOnlineItems((previous) => {
        const seen = new Set(previous.map((item) => item.id))
        return [...previous, ...result.items.filter((item) => !seen.has(item.id))]
      })
      setOnlinePage(result.page)
      setOnlinePages(result.pages)
      if (result.credit) setOnlineCredit(result.credit)
    } catch (error) {
      setOnlineError(error)
    } finally {
      setOnlineLoadingMore(false)
    }
  }

  const chooseOnlineSkin = async (skin: SkinCatalogItem) => {
    if (disabled || onlineDownloadingId) return
    setOnlineActionError(null)
    setOnlineDownloadingId(skin.id)
    try {
      const file = await window.pleton.skins.catalogDownload(skin.id)
      onSelectOnlineSkin({
        id: skin.id,
        name: skin.name,
        dataBase64: file.dataBase64,
        dataUrl: `data:image/png;base64,${file.dataBase64}`,
        width: file.width,
        height: file.height,
        sizeBytes: file.sizeBytes,
        variant: skin.arms
      })
    } catch (error) {
      setOnlineActionError(error)
    } finally {
      setOnlineDownloadingId(null)
    }
  }

  const choosePartSkin = async (skin: SkinCatalogItem) => {
    if (disabled || partDownloadingId) return
    setPartError(null)
    setPartDownloadingId(skin.id)
    try {
      const file = await window.pleton.skins.catalogDownload(skin.id)
      setPartSkin({
        id: skin.id,
        name: skin.name,
        dataUrl: `data:image/png;base64,${file.dataBase64}`
      })
      setPartChoice(SKIN_PARTS.map((part) => part.id))
    } catch (error) {
      setPartError(error)
    } finally {
      setPartDownloadingId(null)
    }
  }

  const togglePart = (id: SkinPartId) => {
    setPartChoice((current) =>
      current.includes(id) ? current.filter((part) => part !== id) : [...current, id]
    )
  }

  const addParts = () => {
    if (!partSkin || partChoice.length === 0 || disabled) return
    onAddSkinParts(partSkin.dataUrl, partChoice)
    setPartSkin(null)
    setPartChoice([])
  }

  return (
    <section className="skin-catalog" aria-labelledby="skin-catalog-title">
      <div className="skin-catalog-head">
        <h2 id="skin-catalog-title">{t('skins.catalog.title')}</h2>
        <p>{t('skins.catalog.description')}</p>
      </div>

      <div className="filter-bar skin-catalog-filters">
        <div className="segmented" role="group" aria-label={t('skins.catalog.tabsLabel')}>
          <button
            type="button"
            className={`segment ${tab === 'skins' ? 'active' : ''}`}
            aria-pressed={tab === 'skins'}
            onClick={() => changeTab('skins')}
          >
            {t('skins.catalog.tabSkins')}
          </button>
          <button
            type="button"
            className={`segment ${tab === 'cosmetics' ? 'active' : ''}`}
            aria-pressed={tab === 'cosmetics'}
            onClick={() => changeTab('cosmetics')}
          >
            {t('skins.catalog.tabCosmetics')}
          </button>
          <button
            type="button"
            className={`segment ${tab === 'online' ? 'active' : ''}`}
            aria-pressed={tab === 'online'}
            onClick={() => changeTab('online')}
          >
            {t('skins.catalog.tabOnline')}
          </button>
          <button
            type="button"
            className={`segment ${tab === 'parts' ? 'active' : ''}`}
            aria-pressed={tab === 'parts'}
            onClick={() => changeTab('parts')}
          >
            {t('skins.catalog.tabParts')}
          </button>
        </div>
        <div className="searchbar">
          <Search size={18} />
          <input
            type="text"
            value={searchValue}
            placeholder={placeholder}
            aria-label={placeholder}
            onChange={(event) => setSearchValue(event.target.value)}
          />
          {searchValue ? (
            <button
              type="button"
              className="icon-btn"
              aria-label={t('common.clear')}
              onClick={() => setSearchValue('')}
            >
              ×
            </button>
          ) : null}
        </div>
        {tab === 'skins' ? (
          <Select
            className="filter-select"
            value={category}
            aria-label={t('skins.catalog.categoryFilterLabel')}
            onChange={(value) => setCategory(value as CategoryFilter)}
          >
            <option value="all">{t('skins.catalog.allCategories')}</option>
            <option value="default">{t('skins.catalog.categoryDefault')}</option>
            <option value="themed">{t('skins.catalog.categoryThemed')}</option>
          </Select>
        ) : null}
        {tab === 'online' || tab === 'parts' ? (
          <Select
            className="filter-select"
            value={onlineArms}
            aria-label={t('skins.catalog.onlineArmsLabel')}
            onChange={(value) => setOnlineArms(value as ArmsFilter)}
          >
            <option value="all">{t('skins.catalog.onlineArmsAll')}</option>
            <option value="classic">{t('skins.catalog.onlineArmsClassic')}</option>
            <option value="slim">{t('skins.catalog.onlineArmsSlim')}</option>
          </Select>
        ) : null}
      </div>

      {tab === 'parts' && (!basePreviewSrc || baseIsLegacy) ? (
        <EmptyState
          title={t(basePreviewSrc ? 'skins.catalog.partsLegacyTitle' : 'skins.catalog.partsEmptyTitle')}
          body={t(basePreviewSrc ? 'skins.catalog.partsLegacyBody' : 'skins.catalog.partsEmptyBody')}
          action={
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => changeTab('skins')}>
              {t('skins.catalog.cosmeticsEmptyAction')}
            </button>
          }
        />
      ) : tab === 'online' || tab === 'parts' ? (
        <div className="skin-online">
          {onlineError ? (
            <p className="error-text" role="alert">
              {friendlyError(onlineError, t)}
            </p>
          ) : null}
          {onlineActionError ? (
            <p className="error-text" role="alert">
              {friendlyError(onlineActionError, t)}
            </p>
          ) : null}
          {tab === 'parts' && partError ? (
            <p className="error-text" role="alert">
              {friendlyError(partError, t)}
            </p>
          ) : null}
          {tab === 'parts' && partSkin ? (
            <div className="skin-parts-editor">
              <div className="skin-parts-head">
                <div>
                  <strong>{partSkin.name}</strong>
                  <p className="skin-parts-hint">{t('skins.catalog.partsPickHint')}</p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={disabled || partChoice.length === 0}
                  onClick={addParts}
                >
                  {t('skins.catalog.partsPickAction')}
                </button>
              </div>
              <div className="skin-part-grid">
                {SKIN_PARTS.map((part) => {
                  const checked = partChoice.includes(part.id)
                  return (
                    <button
                      key={part.id}
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      className={`skin-part-tile ${checked ? 'selected' : ''}`}
                      disabled={disabled}
                      onClick={() => togglePart(part.id)}
                    >
                      <span className="skin-part-picture">
                        <SkinPart src={partSkin.dataUrl} part={part} />
                      </span>
                      <span className="skin-part-name">{t(PART_LABEL_KEYS[part.id])}</span>
                      <span className="skin-part-check">
                        <Check size={12} />
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          ) : null}
          {onlineLoading && onlineItems.length === 0 ? (
            <div className="skin-online-status">
              <span className="spinner sm" />
              <span>{t('skins.catalog.onlineLoading')}</span>
            </div>
          ) : null}
          {!onlineLoading && !onlineError && onlineItems.length === 0 ? (
            <EmptyState
              title={t('skins.catalog.onlineEmptyTitle')}
              body={t('skins.catalog.onlineEmptyBody')}
              action={
                <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>
                  {t('skins.catalog.clearSearch')}
                </button>
              }
            />
          ) : null}
          {onlineItems.length > 0 ? (
            <>
              <div className="skin-online-grid">
                {onlineItems.map((skin) => {
                  const isParts = tab === 'parts'
                  const selected = isParts ? partSkin?.id === skin.id : selectedOnlineKey === skin.id
                  const downloading = isParts
                    ? partDownloadingId === skin.id
                    : onlineDownloadingId === skin.id
                  const busy = isParts ? Boolean(partDownloadingId) : Boolean(onlineDownloadingId)
                  return (
                    <button
                      key={skin.id}
                      type="button"
                      className={`skin-online-tile ${selected ? 'selected' : ''}`}
                      aria-pressed={selected}
                      aria-label={skin.by ? `${skin.name} — ${skin.by}` : skin.name}
                      disabled={disabled || busy}
                      onClick={() => {
                        if (isParts) void choosePartSkin(skin)
                        else void chooseOnlineSkin(skin)
                      }}
                    >
                      <span className="skin-online-picture">
                        <img src={skin.picture} alt="" loading="lazy" draggable={false} />
                        {downloading ? (
                          <span className="skin-online-downloading">
                            <span className="spinner sm" />
                          </span>
                        ) : null}
                      </span>
                      <span className="skin-online-name" title={skin.name}>
                        {skin.name}
                      </span>
                      {skin.by ? <span className="skin-online-by">{skin.by}</span> : null}
                    </button>
                  )
                })}
              </div>
              {onlinePage < onlinePages ? (
                <div className="skin-online-more">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={onlineLoadingMore || disabled}
                    onClick={() => void loadMoreOnline()}
                  >
                    {onlineLoadingMore ? (
                      <>
                        <span className="spinner sm" /> {t('skins.catalog.onlineLoading')}
                      </>
                    ) : (
                      t('skins.catalog.onlineLoadMore')
                    )}
                  </button>
                </div>
              ) : null}
            </>
          ) : null}
          <p className="skin-catalog-credit">
            <a
              href={onlineCredit.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => {
                event.preventDefault()
                void window.pleton.shell.openExternal(onlineCredit.url)
              }}
            >
              {onlineCredit.text}
            </a>
          </p>
        </div>
      ) : tab === 'skins' ? (
        presets.length === 0 ? (
          <EmptyState
            title={t('skins.catalog.noResultsTitle')}
            body={t('skins.catalog.noResultsBody')}
            action={
              <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>
                {t('skins.catalog.clearSearch')}
              </button>
            }
          />
        ) : (
          <div className="skin-preset-rows">
            {presets.map((preset) => {
              const name = t(`skins.catalog.presets.${preset.id}.name`)
              const description = t(`skins.catalog.presets.${preset.id}.desc`)
              const selected = selectedPresetId === preset.id
              return (
                <article
                  key={preset.id}
                  className={`skin-preset-row ${selected ? 'selected' : ''}`}
                  onClick={(event) => {
                    if (disabled || selected) return
                    if ((event.target as HTMLElement).closest('button')) return
                    onSelectPreset(preset)
                  }}
                >
                  <div className="skin-preset-preview">
                    <SkinHead
                      src={preset.asset}
                      overlaySrc={activeCosmetic?.asset ?? null}
                      name={name}
                      size={56}
                    />
                  </div>
                  <div className="skin-preset-copy">
                    <h3>{name}</h3>
                    <p title={description}>{description}</p>
                    <div className="skin-preset-facts">
                      <span>{categoryLabel(t, preset.category)}</span>
                      <span>{variantLabel(t, preset.variant)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm skin-preset-action"
                    aria-label={`${selected ? t('skins.catalog.chosen') : t('skins.catalog.choose')} ${name}`}
                    aria-pressed={selected}
                    disabled={disabled}
                    onClick={() => {
                      if (!selected) onSelectPreset(preset)
                    }}
                  >
                    {selected ? t('skins.catalog.chosen') : t('skins.catalog.choose')}
                  </button>
                </article>
              )
            })}
          </div>
        )
      ) : !basePreviewSrc ? (
        <EmptyState
          title={t('skins.catalog.cosmeticsEmptyTitle')}
          body={t('skins.catalog.cosmeticsEmptyBody')}
          action={
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => changeTab('skins')}>
              {t('skins.catalog.cosmeticsEmptyAction')}
            </button>
          }
        />
      ) : baseIsLegacy ? (
        <EmptyState
          title={t('skins.catalog.cosmeticsLegacyTitle')}
          body={t('skins.catalog.cosmeticsLegacyBody')}
          action={
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => changeTab('skins')}>
              {t('skins.catalog.cosmeticsEmptyAction')}
            </button>
          }
        />
      ) : (
        <>
          <p className="skin-catalog-context">
            {t('skins.catalog.cosmeticsOn', { name: baseName })}
          </p>
          {cosmeticItems.length === 0 ? (
            <EmptyState
              title={t('skins.catalog.noResultsTitle')}
              body={t('skins.catalog.noResultsBody')}
              action={
                <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>
                  {t('skins.catalog.clearSearch')}
                </button>
              }
            />
          ) : (
            <div className="skin-cosmetic-sections">
              <div className="skin-cosmetic-section">
                <h3 className="skin-cosmetic-section-title">
                  {t('skins.catalog.cosmeticSections.base')}
                </h3>
                <div className="skin-cosmetic-grid">
                  <button
                    type="button"
                    className={`skin-cosmetic-tile ${selectedCosmeticId === null ? 'selected' : ''}`}
                    aria-pressed={selectedCosmeticId === null}
                    disabled={disabled}
                    onClick={() => onSelectCosmetic(null)}
                  >
                    <span className="skin-cosmetic-preview">
                      <SkinHead src={basePreviewSrc} name={baseName} size={56} />
                    </span>
                    <span className="skin-cosmetic-name">{t('skins.catalog.cosmeticsNone')}</span>
                  </button>
                </div>
              </div>
              {cosmeticGroups.map((group) => (
                <div key={group.section} className="skin-cosmetic-section">
                  <h3 className="skin-cosmetic-section-title">
                    {t(`skins.catalog.cosmeticSections.${group.section}`)}
                  </h3>
                  <div className="skin-cosmetic-grid">
                    {group.items.map((cosmetic) => {
                      const name = t(`skins.catalog.cosmetics.${cosmetic.id}.name`)
                      const selected = selectedCosmeticId === cosmetic.id
                      return (
                        <button
                          key={cosmetic.id}
                          type="button"
                          className={`skin-cosmetic-tile ${selected ? 'selected' : ''}`}
                          aria-pressed={selected}
                          disabled={disabled}
                          onClick={() => onSelectCosmetic(selected ? null : cosmetic.id)}
                        >
                          <span className="skin-cosmetic-preview">
                            {cosmetic.section === 'headwear' ? (
                              <SkinHead
                                src={basePreviewSrc}
                                overlaySrc={cosmetic.asset}
                                name={baseName}
                                size={56}
                              />
                            ) : (
                              <SkinThumb3D
                                src={basePreviewSrc}
                                overlaySrc={cosmetic.asset}
                                view={cosmetic.previewView ?? 'front'}
                                variant={baseVariant}
                                name={baseName}
                                width={88}
                                height={108}
                              />
                            )}
                          </span>
                          <span className="skin-cosmetic-name">{name}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
