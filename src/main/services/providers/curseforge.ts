/* CurseForge v1 provider.
 * Requires a user-supplied API key (stored encrypted with safeStorage) per CurseForge terms.
 * Java Edition gameId 432, Bedrock Edition gameId 78022.
 */
import type {
  ContentDependency,
  ContentGalleryImage,
  ContentHit,
  ContentKind,
  ContentProject,
  ContentSearchQuery,
  ContentSearchResult,
  ContentVersion,
  ContentVersionsQuery,
  Edition,
  LoaderKind
} from '../../../shared/types'
import {
  CF_CLASS_IDS,
  CF_GAME_IDS,
  CF_MOD_LOADER_IDS,
  CURSEFORGE_API,
  USER_AGENT
} from '../../../shared/catalog'
import { fetchJson } from '../../util/http'
import { AppError, errorMessage } from '../../util/errors'
import { deleteSecret, setSecret, getSecret } from '../secrets'
import { log } from '../../util/logger'

const SEARCH_TTL_MS = 60 * 1000
const CACHE_TTL_MS = 5 * 60 * 1000
const CLASSES_TTL_MS = 30 * 60 * 1000
const VERSIONS_TTL_MS = 60 * 60 * 1000
const STATUS_TTL_MS = 5 * 60 * 1000
const KEY_NAME = 'curseforge-api-key'

export interface CurseforgeRawAuthor {
  id: number
  name: string
  url?: string
}

export interface CurseforgeRawCategory {
  id: number
  gameId: number
  name: string
  slug: string
  url?: string
  iconUrl?: string
  classId?: number | null
  parentCategoryId?: number | null
  isClass?: boolean
}

export interface CurseforgeRawFileIndex {
  gameVersion: string
  fileId: number
  filename: string
  releaseType?: number
  gameVersionTypeId?: number | null
  modLoader?: number | null
}

export interface CurseforgeRawFileHash {
  value: string
  algo: number
}

export interface CurseforgeRawFileDependency {
  modId: number
  relationType: number
}

export interface CurseforgeRawSortableGameVersion {
  gameVersionName?: string
  gameVersionPadded?: string
  gameVersion?: string
  gameVersionReleaseDate?: string
  gameVersionTypeId?: number | null
}

export interface CurseforgeRawFile {
  id: number
  gameId: number
  modId: number
  isAvailable?: boolean
  displayName: string
  fileName: string
  releaseType: number
  fileStatus?: number
  hashes?: CurseforgeRawFileHash[]
  fileDate?: string
  fileLength?: number
  downloadCount?: number
  downloadUrl?: string | null
  gameVersions?: string[]
  sortableGameVersions?: CurseforgeRawSortableGameVersion[]
  dependencies?: CurseforgeRawFileDependency[]
  alternateFileId?: number
  isServerPack?: boolean
  fileFingerprint?: number
  modules?: Array<{ name: string; fingerprint: number }>
}

export interface CurseforgeRawModAssets {
  id?: number
  modId?: number
  title?: string
  description?: string
  thumbnailUrl?: string
  url?: string
}

export interface CurseforgeRawMod {
  id: number
  gameId: number
  name: string
  slug: string
  links?: {
    websiteUrl?: string
    wikiUrl?: string
    issuesUrl?: string
    sourceUrl?: string
  }
  summary: string
  status?: number
  downloadCount?: number
  isFeatured?: boolean
  primaryCategoryId?: number
  categories?: CurseforgeRawCategory[]
  classId?: number | null
  authors?: CurseforgeRawAuthor[]
  logo?: CurseforgeRawModAssets | null
  screenshots?: CurseforgeRawModAssets[]
  latestFiles?: CurseforgeRawFile[]
  latestFilesIndexes?: CurseforgeRawFileIndex[]
  dateCreated?: string
  dateModified?: string
  dateReleased?: string
  allowModDistribution?: boolean | null
  gamePopularityRank?: number
  externalUrl?: string
}

interface CurseforgePage<T> {
  data: T[]
  pagination?: { index: number; pageSize: number; resultCount: number; totalCount: number }
}

interface CurseforgeSingle<T> {
  data: T
}

const searchCache = new Map<string, { at: number; value: ContentSearchResult }>()
const projectCache = new Map<string, { at: number; value: ContentProject }>()
const filesCache = new Map<string, { at: number; value: ContentVersion[] }>()
const modCache = new Map<number, { at: number; value: CurseforgeRawMod }>()
const fileCache = new Map<number, { at: number; value: CurseforgeRawFile }>()
const classesCache = new Map<number, { at: number; classes: CurseforgeRawCategory[]; categories: CurseforgeRawCategory[] }>()
const gameVersionsCache = new Map<number, { at: number; versions: string[] }>()
let statusCache: { at: number; value: { configured: boolean; valid: boolean | null; message?: string } } | null = null

const LOADER_FROM_CF: Record<number, LoaderKind> = {
  1: 'forge',
  4: 'fabric',
  5: 'quilt',
  6: 'neoforge'
}
const CF_FROM_LOADER: Record<string, number> = {
  forge: 1,
  fabric: 4,
  quilt: 5,
  neoforge: 6
}

const KIND_BY_CLASS_JAVA: Record<number, ContentKind> = Object.fromEntries(
  Object.entries(CF_CLASS_IDS).map(([kind, id]) => [id as number, kind as ContentKind])
)

const BEDROCK_KIND_MATCHERS: Array<{ kind: ContentKind; pattern: RegExp }> = [
  { kind: 'behaviorpack', pattern: /behavio(?:u)?r/i },
  { kind: 'resourcepack', pattern: /resource|texture/i },
  { kind: 'skin', pattern: /skin/i },
  { kind: 'map', pattern: /world|map/i },
  { kind: 'addon', pattern: /add-?on|mod/i }
]

export async function getCurseforgeKey(): Promise<string | null> {
  return getSecret(KEY_NAME)
}

function authHeaders(key: string): Record<string, string> {
  return { 'x-api-key': key, 'User-Agent': USER_AGENT }
}

async function requireKey(): Promise<string> {
  const key = await getCurseforgeKey()
  if (!key) {
    throw new AppError(
      'CF_NO_KEY',
      'CurseForge requires a personal API key. Add yours in Settings → Content sources.'
    )
  }
  return key
}

async function cfFetch<T>(path: string, key: string, options: { method?: string; body?: string } = {}): Promise<T> {
  try {
    return await fetchJson<T>(`${CURSEFORGE_API}${path}`, {
      headers: authHeaders(key),
      timeoutMs: 25000,
      method: options.method,
      body: options.body
    })
  } catch (error) {
    if (error instanceof AppError && (error.code === 'FORBIDDEN' || error.code === 'RATE_LIMITED')) {
      if (error.code === 'RATE_LIMITED') throw error
      statusCache = { at: Date.now(), value: { configured: true, valid: false, message: 'CurseForge rejected the API key.' } }
      throw new AppError(
        'CF_KEY_INVALID',
        'CurseForge rejected the API key. Generate a new key at console.curseforge.com and try again.'
      )
    }
    throw error
  }
}

export async function validateKey(key: string): Promise<{ valid: boolean; message?: string }> {
  const trimmed = key.trim()
  if (!trimmed) return { valid: false, message: 'The API key is empty.' }
  try {
    await fetchJson<CurseforgePage<unknown>>(`${CURSEFORGE_API}/games?pageSize=1`, {
      headers: authHeaders(trimmed),
      timeoutMs: 20000,
      retries: 1
    })
    return { valid: true }
  } catch (error) {
    if (error instanceof AppError && error.code === 'FORBIDDEN') {
      return {
        valid: false,
        message: 'The API key was rejected. Create a key at console.curseforge.com and paste it again.'
      }
    }
    return { valid: false, message: errorMessage(error) }
  }
}

export async function saveKey(key: string): Promise<{ valid: boolean; message?: string }> {
  const validation = await validateKey(key)
  if (!validation.valid) return validation
  await setSecret(KEY_NAME, key.trim())
  clearCaches()
  return { valid: true }
}

export async function clearKey(): Promise<void> {
  await deleteSecret(KEY_NAME)
  clearCaches()
}

export async function getStatus(force = false): Promise<{ configured: boolean; valid: boolean | null; message?: string }> {
  if (!force && statusCache && Date.now() - statusCache.at < STATUS_TTL_MS) return statusCache.value
  const key = await getCurseforgeKey()
  if (!key) {
    const value = { configured: false, valid: null as boolean | null }
    statusCache = { at: Date.now(), value }
    return value
  }
  const validation = await validateKey(key)
  const value = {
    configured: true,
    valid: validation.valid,
    ...(validation.message ? { message: validation.message } : {})
  }
  statusCache = { at: Date.now(), value }
  return value
}

export function invalidateStatus(): void {
  statusCache = null
}

async function loadGameClasses(gameId: number, key: string): Promise<{
  classes: CurseforgeRawCategory[]
  categories: CurseforgeRawCategory[]
}> {
  const cached = classesCache.get(gameId)
  if (cached && Date.now() - cached.at < CLASSES_TTL_MS) return cached
  const [classes, categories] = await Promise.all([
    cfFetch<CurseforgePage<CurseforgeRawCategory>>(
      `/categories?gameId=${gameId}&classesOnly=true`,
      key
    ).catch((): CurseforgePage<CurseforgeRawCategory> => ({ data: [] })),
    cfFetch<CurseforgePage<CurseforgeRawCategory>>(`/categories?gameId=${gameId}`, key).catch(
      (): CurseforgePage<CurseforgeRawCategory> => ({ data: [] })
    )
  ])
  const value = {
    at: Date.now(),
    classes: (classes.data ?? []).filter((entry) => entry?.isClass !== false),
    categories: categories.data ?? []
  }
  classesCache.set(gameId, value)
  return value
}

function bedrockKindForClass(classId: number | null | undefined, classes: CurseforgeRawCategory[]): ContentKind | null {
  if (!classId) return null
  const entry = classes.find((item) => item.id === classId || item.classId === classId)
  const name = entry?.name ?? entry?.slug ?? ''
  for (const matcher of BEDROCK_KIND_MATCHERS) {
    if (matcher.pattern.test(name)) return matcher.kind
  }
  return null
}

async function classIdForKind(gameId: number, kind: ContentKind, key: string): Promise<number | null> {
  if (gameId === CF_GAME_IDS.java) return CF_CLASS_IDS[kind] ?? null
  const { classes } = await loadGameClasses(gameId, key)
  for (const entry of classes) {
    for (const matcher of BEDROCK_KIND_MATCHERS) {
      if (matcher.kind === kind && matcher.pattern.test(entry.name) && !/add-?on/i.test(entry.name)) {
        return entry.id
      }
    }
  }
  // "Add-Ons" is the catch-all Bedrock class.
  const addonClass = classes.find((entry) => /add-?on|mod/i.test(entry.name))
  if (kind === 'addon' && addonClass) return addonClass.id
  return null
}

async function categoryIdsForKind(gameId: number, kind: ContentKind, key: string): Promise<number[]> {
  if (gameId === CF_GAME_IDS.java) return []
  const { categories } = await loadGameClasses(gameId, key)
  const matcher = BEDROCK_KIND_MATCHERS.find((entry) => entry.kind === kind)
  if (!matcher) return []
  return categories
    .filter((entry) => !entry.isClass)
    .filter((entry) => matcher.pattern.test(entry.name))
    .map((entry) => entry.id)
    .slice(0, 10)
}

export async function getGameVersions(gameId: number, force = false): Promise<string[]> {
  const cached = gameVersionsCache.get(gameId)
  if (!force && cached && Date.now() - cached.at < VERSIONS_TTL_MS) return cached.versions
  const key = await requireKey()
  const response = await cfFetch<CurseforgePage<{ id: number; name: string; slug?: string }>>(
    `/games/${gameId}/versions`,
    key
  )
  const versions = (response.data ?? [])
    .map((entry) => String(entry?.name ?? '').trim())
    .filter(Boolean)
  const unique = [...new Set(versions)]
  gameVersionsCache.set(gameId, { at: Date.now(), versions: unique })
  return unique
}

function kindForMod(mod: CurseforgeRawMod, classes: CurseforgeRawCategory[] = []): ContentKind {
  if (mod.gameId === CF_GAME_IDS.java) {
    return (mod.classId && KIND_BY_CLASS_JAVA[mod.classId]) || 'mod'
  }
  const direct = bedrockKindForClass(mod.classId, classes)
  if (direct) return direct
  for (const category of mod.categories ?? []) {
    for (const matcher of BEDROCK_KIND_MATCHERS) {
      if (matcher.pattern.test(category.name)) return matcher.kind
    }
  }
  return 'addon'
}

export function curseforgeProjectUrl(kind: ContentKind, slug: string, gameId: number): string {
  if (gameId === CF_GAME_IDS.bedrock) {
    return `https://www.curseforge.com/minecraft-bedrock/${kind === 'map' ? 'worlds' : kind === 'skin' ? 'skins' : 'addons'}/${slug}`
  }
  const section =
    kind === 'resourcepack'
      ? 'texture-packs'
      : kind === 'shader'
        ? 'shaders'
        : kind === 'map'
          ? 'worlds'
          : kind === 'modpack'
            ? 'modpacks'
            : kind === 'datapack'
              ? 'data-packs'
              : 'mc-mods'
  return `https://www.curseforge.com/minecraft/${section}/${slug}`
}

function loaderNamesFromIndexes(indexes: CurseforgeRawFileIndex[] | undefined): string[] {
  const loaders = new Set<string>()
  for (const entry of indexes ?? []) {
    if (entry.modLoader && LOADER_FROM_CF[entry.modLoader]) loaders.add(LOADER_FROM_CF[entry.modLoader])
  }
  if (loaders.size > 1) loaders.delete('forge')
  return [...loaders]
}

function classifyGameVersions(file: CurseforgeRawFile): { versions: string[]; loaders: string[] } {
  const versions = new Set<string>()
  const loaders = new Set<string>()
  for (const entry of file.sortableGameVersions ?? []) {
    const name = entry.gameVersionName ?? entry.gameVersion ?? ''
    if (!name) continue
    if (/^(forge|fabric|quilt|neoforge)$/i.test(name)) {
      loaders.add(name.toLowerCase())
    } else if (/^\d/.test(name)) {
      versions.add(name)
    }
  }
  for (const entry of file.gameVersions ?? []) {
    if (/^(forge|fabric|quilt|neoforge)$/i.test(entry)) loaders.add(entry.toLowerCase())
    else if (/^\d/.test(entry)) versions.add(entry)
  }
  return { versions: [...versions], loaders: [...loaders] }
}

function mapSearchHit(mod: CurseforgeRawMod, kind: ContentKind | null): ContentHit {
  const resolvedKind = kind ?? kindForMod(mod)
  const gameVersions = new Set<string>()
  for (const index of mod.latestFilesIndexes ?? []) {
    if (index.gameVersion && /^\d/.test(index.gameVersion)) gameVersions.add(index.gameVersion)
  }
  return {
    provider: 'curseforge',
    id: String(mod.id),
    slug: mod.slug,
    title: mod.name,
    author: mod.authors?.map((entry) => entry.name).filter(Boolean).join(', ') || 'CurseForge',
    description: mod.summary ?? '',
    iconUrl: mod.logo?.thumbnailUrl ?? mod.logo?.url ?? null,
    downloads: Number(mod.downloadCount ?? 0),
    categories: (mod.categories ?? []).map((entry) => entry.name).filter(Boolean),
    gameVersions: [...gameVersions],
    loaders: loaderNamesFromIndexes(mod.latestFilesIndexes),
    kind: resolvedKind,
    projectType: resolvedKind,
    dateModified: mod.dateModified ?? mod.dateReleased ?? new Date().toISOString(),
    url: mod.links?.websiteUrl ?? curseforgeProjectUrl(resolvedKind, mod.slug, mod.gameId)
  }
}

function mapDependencies(file: CurseforgeRawFile): ContentDependency[] {
  return (file.dependencies ?? [])
    .filter((dependency) => dependency?.modId)
    .map((dependency) => ({
      provider: 'curseforge',
      projectId: String(dependency.modId),
      type:
        dependency.relationType === 3
          ? 'required'
          : dependency.relationType === 2
            ? 'optional'
            : dependency.relationType === 5
              ? 'incompatible'
              : dependency.relationType === 1 || dependency.relationType === 6
                ? 'embedded'
                : 'unknown'
    }))
}

export async function mapFile(file: CurseforgeRawFile, kind: ContentKind, mod?: CurseforgeRawMod): Promise<ContentVersion> {
  const { versions, loaders } = classifyGameVersions(file)
  const sha1 = file.hashes?.find((hash) => hash.algo === 1)?.value
  const sha512 = file.hashes?.find((hash) => hash.algo === 2)?.value
  return {
    provider: 'curseforge',
    id: String(file.id),
    projectId: String(file.modId ?? mod?.id ?? ''),
    name: file.displayName || file.fileName,
    versionNumber: file.displayName || file.fileName,
    gameVersions: versions,
    loaders,
    datePublished: file.fileDate ?? new Date().toISOString(),
    channel: file.releaseType === 2 ? 'beta' : file.releaseType === 3 ? 'alpha' : 'release',
    fileName: file.fileName,
    fileSize: Number(file.fileLength ?? 0),
    downloadUrl: file.downloadUrl ?? null,
    websiteUrl: mod?.links?.websiteUrl
      ? `${mod.links.websiteUrl}/files/${file.id}`
      : `https://www.curseforge.com/minecraft/mc-mods/${mod?.slug ?? ''}/files/${file.id}`,
    sha1,
    sha512,
    dependencies: mapDependencies(file),
    kind,
    isPrimary: true
  }
}

function sortFieldFor(sort: ContentSearchQuery['sort']): number {
  switch (sort) {
    case 'downloads':
      return 6
    case 'newest':
      return 11
    case 'updated':
      return 3
    default:
      return 2
  }
}

export async function search(query: ContentSearchQuery): Promise<ContentSearchResult> {
  const key = await requireKey()
  const gameId = CF_GAME_IDS[query.edition]
  const cacheKey = JSON.stringify({ gameId, ...query })
  const cached = searchCache.get(cacheKey)
  if (cached && Date.now() - cached.at < SEARCH_TTL_MS) return structuredClone(cached.value)
  const limit = Math.min(50, Math.max(1, query.limit))
  const offset = Math.max(0, query.offset)
  const params = new URLSearchParams({
    gameId: String(gameId),
    index: String(offset),
    pageSize: String(limit),
    sortField: String(sortFieldFor(query.sort)),
    sortOrder: 'desc'
  })
  if (query.query.trim()) params.set('searchFilter', query.query.trim())
  if (query.gameVersion) params.set('gameVersion', query.gameVersion)
  if (query.loader && query.loader !== 'vanilla' && (query.kind === 'mod' || query.kind === 'modpack')) {
    const loaderId = CF_FROM_LOADER[query.loader]
    if (loaderId) params.set('modLoaderType', String(loaderId))
  }
  let kindFilter: ContentKind | null = query.kind === 'all' ? null : query.kind
  if (query.kind !== 'all') {
    const classId = await classIdForKind(gameId, query.kind, key)
    if (classId) {
      params.set('classId', String(classId))
    } else {
      const categoryIds = await categoryIdsForKind(gameId, query.kind, key)
      if (categoryIds.length > 0) params.set('categoryIds', JSON.stringify(categoryIds))
      else kindFilter = null
    }
  }
  const response = await cfFetch<CurseforgePage<CurseforgeRawMod>>(`/mods/search?${params.toString()}`, key)
  const result: ContentSearchResult = {
    hits: (response.data ?? []).map((mod) => mapSearchHit(mod, kindFilter)),
    total: Number(response.pagination?.totalCount ?? response.data?.length ?? 0),
    offset: Number(response.pagination?.index ?? offset),
    limit: Number(response.pagination?.pageSize ?? limit),
    provider: 'curseforge',
    edition: query.edition,
    suggestedVersions:
      query.edition === 'bedrock'
        ? (await getGameVersions(gameId).catch(() => [])).slice(0, 40)
        : undefined
  }
  searchCache.set(cacheKey, { at: Date.now(), value: result })
  return structuredClone(result)
}

export async function getRawMod(modId: number | string): Promise<CurseforgeRawMod> {
  const numeric = Number(modId)
  if (!Number.isFinite(numeric)) throw new AppError('PROJECT_NOT_FOUND', 'Invalid CurseForge project id.')
  const cached = modCache.get(numeric)
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.value
  const key = await requireKey()
  const response = await cfFetch<CurseforgeSingle<CurseforgeRawMod>>(`/mods/${numeric}`, key)
  if (!response?.data?.id) throw new AppError('PROJECT_NOT_FOUND', 'This CurseForge project could not be found.')
  modCache.set(numeric, { at: Date.now(), value: response.data })
  return response.data
}

export async function project(projectId: string): Promise<ContentProject> {
  const cached = projectCache.get(projectId)
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return structuredClone(cached.value)
  const mod = await getRawMod(projectId)
  const key = await requireKey()
  const description = await cfFetch<CurseforgeSingle<string>>(`/mods/${mod.id}/description`, key).catch(
    (): CurseforgeSingle<string> => ({ data: '' })
  )
  const { classes } = mod.gameId === CF_GAME_IDS.bedrock
    ? await loadGameClasses(mod.gameId, key)
    : { classes: [] as CurseforgeRawCategory[] }
  const kind = mod.gameId === CF_GAME_IDS.java
    ? ((mod.classId && KIND_BY_CLASS_JAVA[mod.classId]) || 'mod')
    : kindForMod(mod, classes)
  const gallery: ContentGalleryImage[] = (mod.screenshots ?? []).map((image) => ({
    url: image.url ?? image.thumbnailUrl ?? '',
    title: image.title,
    featured: image.description === 'featured'
  })).filter((image) => image.url)
  const body = description.data ?? ''
  const mapped: ContentProject = {
    provider: 'curseforge',
    id: String(mod.id),
    slug: mod.slug,
    title: mod.name,
    author: mod.authors?.map((entry) => entry.name).filter(Boolean).join(', ') || 'CurseForge',
    description: mod.summary ?? '',
    iconUrl: mod.logo?.thumbnailUrl ?? mod.logo?.url ?? null,
    downloads: Number(mod.downloadCount ?? 0),
    categories: (mod.categories ?? []).map((entry) => entry.name).filter(Boolean),
    gameVersions: [...new Set((mod.latestFilesIndexes ?? []).map((index) => index.gameVersion).filter((value): value is string => Boolean(value)))],
    loaders: loaderNamesFromIndexes(mod.latestFilesIndexes),
    kind,
    projectType: kind,
    dateModified: mod.dateModified ?? mod.dateReleased ?? new Date().toISOString(),
    url: mod.links?.websiteUrl ?? curseforgeProjectUrl(kind, mod.slug, mod.gameId),
    body,
    bodyFormat: 'html',
    gallery,
    published: mod.dateCreated ?? '',
    updated: mod.dateModified ?? '',
    license: 'CurseForge',
    sourceUrl: mod.links?.sourceUrl || undefined,
    issuesUrl: mod.links?.issuesUrl || undefined,
    wikiUrl: mod.links?.wikiUrl || undefined
  }
  projectCache.set(projectId, { at: Date.now(), value: mapped })
  projectCache.set(mapped.id, { at: Date.now(), value: mapped })
  projectCache.set(mapped.slug, { at: Date.now(), value: mapped })
  return structuredClone(mapped)
}

export async function getFileForMod(modId: number | string, fileId: number | string): Promise<CurseforgeRawFile> {
  const numericFile = Number(fileId)
  if (!Number.isFinite(numericFile)) throw new AppError('VERSION_NOT_FOUND', 'Invalid CurseForge file id.')
  const cached = fileCache.get(numericFile)
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.value
  const key = await requireKey()
  const response = await cfFetch<CurseforgeSingle<CurseforgeRawFile>>(`/mods/${modId}/files/${numericFile}`, key)
  if (!response?.data?.id) throw new AppError('VERSION_NOT_FOUND', 'This CurseForge file could not be found.')
  fileCache.set(numericFile, { at: Date.now(), value: response.data })
  return response.data
}

export async function filesByIds(fileIds: number[]): Promise<CurseforgeRawFile[]> {
  const unique = [...new Set(fileIds.filter((id) => Number.isFinite(id)))]
  if (unique.length === 0) return []
  const key = await requireKey()
  const results: CurseforgeRawFile[] = []
  for (let offset = 0; offset < unique.length; offset += 100) {
    const chunk = unique.slice(offset, offset + 100)
    const response = await cfFetch<CurseforgePage<CurseforgeRawFile>>('/mods/files', key, {
      method: 'POST',
      body: JSON.stringify({ fileIds: chunk })
    })
    for (const file of response.data ?? []) {
      if (file?.id) {
        fileCache.set(file.id, { at: Date.now(), value: file })
        results.push(file)
      }
    }
  }
  return results
}

export async function modsByIds(modIds: number[]): Promise<CurseforgeRawMod[]> {
  const unique = [...new Set(modIds.filter((id) => Number.isFinite(id)))]
  if (unique.length === 0) return []
  const key = await requireKey()
  const results: CurseforgeRawMod[] = []
  for (let offset = 0; offset < unique.length; offset += 100) {
    const chunk = unique.slice(offset, offset + 100)
    const response = await cfFetch<CurseforgePage<CurseforgeRawMod>>('/mods', key, {
      method: 'POST',
      body: JSON.stringify({ modIds: chunk })
    })
    for (const mod of response.data ?? []) {
      if (mod?.id) {
        modCache.set(mod.id, { at: Date.now(), value: mod })
        results.push(mod)
      }
    }
  }
  return results
}

export async function versions(query: ContentVersionsQuery): Promise<ContentVersion[]> {
  const projectInfo = await project(query.projectId)
  const mod = await getRawMod(projectInfo.id)
  const key = await requireKey()
  const cacheKey = JSON.stringify({
    project: mod.id,
    gameVersion: query.gameVersion,
    loader: query.loader,
    edition: query.edition
  })
  const cached = filesCache.get(cacheKey)
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return structuredClone(cached.value)
  const params = new URLSearchParams({ index: '0', pageSize: '50' })
  if (query.gameVersion) params.set('gameVersion', query.gameVersion)
  if (query.loader && query.loader !== 'vanilla' && (projectInfo.kind === 'mod' || projectInfo.kind === 'modpack')) {
    const loaderId = CF_FROM_LOADER[query.loader]
    if (loaderId) params.set('modLoaderType', String(loaderId))
  }
  const response = await cfFetch<CurseforgePage<CurseforgeRawFile>>(
    `/mods/${mod.id}/files?${params.toString()}`,
    key
  )
  const mapped = await Promise.all(
    (response.data ?? [])
      .filter((file) => file?.id)
      .map((file) => {
        fileCache.set(file.id, { at: Date.now(), value: file })
        return mapFile(file, projectInfo.kind, mod)
      })
  )
  filesCache.set(cacheKey, { at: Date.now(), value: mapped })
  return structuredClone(mapped)
}

export async function versionForMod(mod: CurseforgeRawMod, fileId: string | number): Promise<ContentVersion> {
  const key = await requireKey()
  const file = await getFileForMod(mod.id, fileId)
  const { classes } = mod.gameId === CF_GAME_IDS.bedrock
    ? await loadGameClasses(mod.gameId, key)
    : { classes: [] as CurseforgeRawCategory[] }
  return mapFile(file, kindForMod(mod, classes), mod)
}

export async function resolveDownload(modId: string | number, fileId: string | number, knownUrl?: string | null): Promise<string | null> {
  const key = await requireKey()
  try {
    const response = await cfFetch<CurseforgeSingle<string | null>>(
      `/mods/${modId}/files/${fileId}/download-url`,
      key
    )
    if (response?.data) return response.data
  } catch (error) {
    log.warn('CurseForge download URL lookup failed', {
      modId,
      fileId,
      error: errorMessage(error)
    })
  }
  return knownUrl ?? null
}

export async function latestCompatibleFile(
  modId: number,
  gameVersion: string | null,
  loader: LoaderKind | null
): Promise<ContentVersion | null> {
  const key = await requireKey()
  const mod = await getRawMod(modId)
  const params = new URLSearchParams({ index: '0', pageSize: '30' })
  if (gameVersion) params.set('gameVersion', gameVersion)
  if (loader && loader !== 'vanilla') {
    const loaderId = CF_FROM_LOADER[loader]
    if (loaderId) params.set('modLoaderType', String(loaderId))
  }
  const response = await cfFetch<CurseforgePage<CurseforgeRawFile>>(
    `/mods/${mod.id}/files?${params.toString()}`,
    key
  )
  const candidates = (response.data ?? [])
    .filter((file) => file?.id && file.isAvailable !== false)
    .sort((a, b) => new Date(b.fileDate ?? 0).getTime() - new Date(a.fileDate ?? 0).getTime())
  const file = candidates[0]
  if (!file) return null
  return mapFile(file, kindForMod(mod), mod)
}

export async function suggestionsBedrock(): Promise<string[]> {
  try {
    const key = await requireKey()
    const versions = await getGameVersions(CF_GAME_IDS.bedrock)
    return versions.slice(0, 40)
  } catch {
    return []
  }
}

export function clearCaches(): void {
  searchCache.clear()
  projectCache.clear()
  filesCache.clear()
  modCache.clear()
  fileCache.clear()
  classesCache.clear()
  gameVersionsCache.clear()
  statusCache = null
}

export type { Edition }
