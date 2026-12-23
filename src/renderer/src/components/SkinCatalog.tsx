import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import type { SkinVariant } from '@shared/types'
import { EmptyState } from './EmptyState'
import { SkinHead } from './SkinHead'
import { Select } from './Select'
import {
  SKIN_COSMETICS,
  SKIN_PRESETS,
  findSkinCosmetic,
  type SkinPreset,
  type SkinPresetCategory
} from '../lib/skinCatalog'
import { useT } from '../lib/useT'

type CatalogTab = 'skins' | 'cosmetics'
type CategoryFilter = 'all' | SkinPresetCategory
type Translation = ReturnType<typeof useT>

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
  basePreviewSrc: string | null
  baseName: string
  baseIsLegacy: boolean
  disabled: boolean
  resetKey: number
  onSelectPreset: (preset: SkinPreset) => void
  onSelectCosmetic: (cosmeticId: string | null) => void
}

export function SkinCatalog({
  selectedPresetId,
  selectedCosmeticId,
  basePreviewSrc,
  baseName,
  baseIsLegacy,
  disabled,
  resetKey,
  onSelectPreset,
  onSelectCosmetic
}: SkinCatalogProps) {
  const t = useT()
  const [tab, setTab] = useState<CatalogTab>('skins')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<CategoryFilter>('all')

  useEffect(() => {
    setTab('skins')
    setQuery('')
    setCategory('all')
  }, [resetKey])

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
        matchesQuery(query, [t(`skins.catalog.cosmetics.${cosmetic.id}.name`), ...cosmetic.keywords])
      ),
    [query, t]
  )

  const changeTab = (next: CatalogTab) => {
    setTab(next)
    setQuery('')
  }

  const clearFilters = () => {
    setQuery('')
    setCategory('all')
  }

  const placeholder =
    tab === 'cosmetics' ? t('skins.catalog.searchCosmetics') : t('skins.catalog.searchSkins')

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
        </div>
        <div className="searchbar">
          <Search size={18} />
          <input
            type="text"
            value={query}
            placeholder={placeholder}
            aria-label={placeholder}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query ? (
            <button
              type="button"
              className="icon-btn"
              aria-label={t('common.clear')}
              onClick={() => setQuery('')}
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
      </div>

      {tab === 'skins' ? (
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
              {cosmeticItems.map((cosmetic) => {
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
                      <SkinHead
                        src={basePreviewSrc}
                        overlaySrc={cosmetic.asset}
                        name={baseName}
                        size={56}
                      />
                    </span>
                    <span className="skin-cosmetic-name">{name}</span>
                  </button>
                )
              })}
            </div>
          )}
        </>
      )}
    </section>
  )
}
