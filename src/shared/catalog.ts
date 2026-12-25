import type { ContentKind, Edition, LoaderKind, ProviderId } from './types'

export const APP_NAME = 'PLETON'
export const APP_VERSION = '1.0.0'
export const USER_AGENT = 'PLETON/1.0.0 (Minecraft desktop launcher)'
export const GITHUB_OWNER = 'kevincardozo201325-create'
export const GITHUB_REPO = 'pleton-launcher'
export const GITHUB_REPOSITORY_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`
export const GITHUB_RELEASES_URL = `${GITHUB_REPOSITORY_URL}/releases`
/** PayPal.Me link for the Support button. Replace TUUSUARIO with your PayPal.Me name. */
export const SUPPORT_URL = 'https://paypal.me/TUUSUARIO'
export const MODRINTH_API = 'https://api.modrinth.com/v2'
export const CURSEFORGE_API = 'https://api.curseforge.com/v1'
export const CURSEFORGE_KEY_URL = 'https://console.curseforge.com/'
export const MINECRAFT_NEWS_URL = 'https://launchercontent.mojang.com/v2/news.json'
export const MINECRAFT_CONTENT_BASE = 'https://launchercontent.mojang.com'
export const VERSION_MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'
export const BEDROCK_STORE_PRODUCT_ID = '9NBLGGH2JHXJ'
export const BEDROCK_STORE_URL = `ms-windows-store://pdp/?ProductId=${BEDROCK_STORE_PRODUCT_ID}`

export const CF_GAME_IDS: Record<Edition, number> = { java: 432, bedrock: 78022 }

/** CurseForge class IDs for Minecraft: Java Edition. */
export const CF_CLASS_IDS: Partial<Record<ContentKind, number>> = {
  mod: 6,
  modpack: 4471,
  resourcepack: 12,
  map: 17,
  shader: 6552,
  datapack: 6945
}

export const CF_MOD_LOADER_IDS: Record<Exclude<LoaderKind, 'vanilla'>, number> = {
  forge: 1,
  fabric: 4,
  quilt: 5,
  neoforge: 6
}

export interface CategoryDef {
  id: ContentKind
  labelKey: string
  descriptionKey: string
  modrinthType: string | null
  providers: ProviderId[]
}

export const CONTENT_CATEGORIES: Record<Edition, CategoryDef[]> = {
  java: [
    {
      id: 'mod',
      labelKey: 'category.mod',
      descriptionKey: 'category.mod.desc',
      modrinthType: 'mod',
      providers: ['modrinth', 'curseforge']
    },
    {
      id: 'modpack',
      labelKey: 'category.modpack',
      descriptionKey: 'category.modpack.desc',
      modrinthType: 'modpack',
      providers: ['modrinth', 'curseforge']
    },
    {
      id: 'datapack',
      labelKey: 'category.datapack',
      descriptionKey: 'category.datapack.desc',
      modrinthType: 'datapack',
      providers: ['modrinth', 'curseforge']
    },
    {
      id: 'resourcepack',
      labelKey: 'category.resourcepack',
      descriptionKey: 'category.resourcepack.desc',
      modrinthType: 'resourcepack',
      providers: ['modrinth', 'curseforge']
    },
    {
      id: 'shader',
      labelKey: 'category.shader',
      descriptionKey: 'category.shader.desc',
      modrinthType: 'shader',
      providers: ['modrinth', 'curseforge']
    },
    {
      id: 'map',
      labelKey: 'category.map',
      descriptionKey: 'category.map.desc',
      modrinthType: 'world',
      providers: ['modrinth']
    }
  ],
  bedrock: [
    {
      id: 'addon',
      labelKey: 'category.addon',
      descriptionKey: 'category.addon.desc',
      modrinthType: null,
      providers: ['curseforge']
    },
    {
      id: 'resourcepack',
      labelKey: 'category.resourcepack',
      descriptionKey: 'category.resourcepack.bedrock.desc',
      modrinthType: null,
      providers: ['curseforge']
    },
    {
      id: 'behaviorpack',
      labelKey: 'category.behaviorpack',
      descriptionKey: 'category.behaviorpack.desc',
      modrinthType: null,
      providers: ['curseforge']
    },
    {
      id: 'map',
      labelKey: 'category.map',
      descriptionKey: 'category.map.desc',
      modrinthType: null,
      providers: ['curseforge']
    },
    {
      id: 'skin',
      labelKey: 'category.skin',
      descriptionKey: 'category.skin.desc',
      modrinthType: null,
      providers: ['curseforge']
    }
  ]
}

export const BEDROCK_CATEGORY_MATCHERS: Record<ContentKind, RegExp> = {
  addon: /addon|add-on/i,
  resourcepack: /resource|texture/i,
  behaviorpack: /behavior|behaviour/i,
  map: /world|map/i,
  skin: /skin/i,
  mod: /addon/i,
  modpack: /addon/i,
  datapack: /addon/i,
  shader: /addon/i
}

export const LOADERS: Array<{ id: LoaderKind; label: string }> = [
  { id: 'vanilla', label: 'Vanilla' },
  { id: 'fabric', label: 'Fabric' },
  { id: 'forge', label: 'Forge' },
  { id: 'neoforge', label: 'NeoForge' },
  { id: 'quilt', label: 'Quilt' }
]

export const DEFAULT_JVM_ARGS =
  '-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20 -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 -XX:InitiatingHeapOccupancyPercent=15 -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32 -XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1 -Dfile.encoding=UTF-8'

export const MIN_MEMORY_MB = 1024
export const MAX_MEMORY_MB = 65536
export const MAX_SKIN_FILE_BYTES = 512 * 1024

export function categoriesForEdition(edition: Edition): CategoryDef[] {
  return CONTENT_CATEGORIES[edition] ?? []
}

export function findCategory(edition: Edition, id: ContentKind): CategoryDef | undefined {
  return categoriesForEdition(edition).find((category) => category.id === id)
}

export function isCategoryForEdition(edition: Edition, id: ContentKind): boolean {
  return Boolean(findCategory(edition, id))
}

export function providersFor(edition: Edition, kind: ContentKind): ProviderId[] {
  return findCategory(edition, kind)?.providers ?? []
}

export function availableProviders(edition: Edition): ProviderId[] {
  const set = new Set<ProviderId>()
  for (const category of categoriesForEdition(edition)) {
    for (const provider of category.providers) set.add(provider)
  }
  return [...set]
}

export function loaderLabel(loader: LoaderKind): string {
  return LOADERS.find((item) => item.id === loader)?.label ?? loader
}

export function isJavaOnlyKind(kind: ContentKind): boolean {
  return kind === 'mod' || kind === 'modpack' || kind === 'datapack' || kind === 'shader'
}

export function kindMatchesFileName(kind: ContentKind, fileName: string): boolean {
  const extension = /\.([a-z0-9]+)$/i.exec(fileName)?.[1]?.toLowerCase() ?? ''
  if (kind === 'mod') return extension === 'jar'
  if (kind === 'resourcepack' || kind === 'shader' || kind === 'datapack' || kind === 'map') {
    return extension === 'zip'
  }
  return true
}

export function kindForProjectType(projectType: string): ContentKind {
  switch (projectType) {
    case 'mod':
      return 'mod'
    case 'modpack':
      return 'modpack'
    case 'datapack':
      return 'datapack'
    case 'resourcepack':
      return 'resourcepack'
    case 'shader':
      return 'shader'
    case 'world':
      return 'map'
    default:
      return 'mod'
  }
}
