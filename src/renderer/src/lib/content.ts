import { categoriesForEdition } from '@shared/catalog'
import type {
  ContentKind,
  ContentProject,
  Edition,
  FavoriteEntry,
  ProviderId
} from '@shared/types'
import type { TFunction } from './i18n'

export interface KindOption {
  id: ContentKind | 'all'
  label: string
  description: string
}

export function kindOptions(t: TFunction, edition: Edition): KindOption[] {
  return categoriesForEdition(edition).map((category) => ({
    id: category.id,
    label: t(`category.${category.id}`),
    description: t(`category.${category.id}Desc`)
  }))
}

export function kindLabel(t: TFunction, kind: ContentKind): string {
  return t(`category.${kind}`)
}

export function providerLabel(t: TFunction, provider: ProviderId): string {
  return provider === 'modrinth' ? t('discover.providerModrinth') : t('discover.providerCurseforge')
}

export function loaderShortLabel(loader: string): string {
  switch (loader) {
    case 'vanilla':
      return 'Vanilla'
    case 'fabric':
      return 'Fabric'
    case 'forge':
      return 'Forge'
    case 'neoforge':
      return 'NeoForge'
    case 'quilt':
      return 'Quilt'
    default:
      return loader
  }
}

export function editionForKind(kind: ContentKind): Edition {
  return kind === 'addon' || kind === 'behaviorpack' || kind === 'skin' ? 'bedrock' : 'java'
}

export function favoriteFromProject(
  project: ContentProject,
  edition?: Edition,
  kind?: ContentKind
): FavoriteEntry {
  const resolvedKind = kind ?? project.kind
  return {
    provider: project.provider,
    id: project.id,
    title: project.title,
    description: project.description,
    iconUrl: project.iconUrl,
    kind: resolvedKind,
    edition: edition ?? editionForKind(resolvedKind),
    addedAt: Date.now()
  }
}

export function isFavorite(
  favorites: FavoriteEntry[],
  provider: ProviderId,
  id: string
): boolean {
  return favorites.some((entry) => entry.provider === provider && entry.id === id)
}

/** Bedrock packs installed through CurseForge may use a generic resource category. */
export function projectLoaderText(loaders: string[] | undefined): string {
  if (!loaders?.length) return ''
  return loaders.join(', ')
}

/** "Fabric 1.21.4" for Java, the edition name for Bedrock. The one way an instance is described. */
export function instanceSummary(
  t: (key: string) => string,
  profile: { edition: 'java' | 'bedrock'; java?: { loader: string; versionId: string } }
): string {
  return profile.java
    ? `${loaderShortLabel(profile.java.loader)} ${profile.java.versionId}`
    : t(`edition.${profile.edition}`)
}
