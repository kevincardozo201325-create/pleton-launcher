/* Modrinth v2 provider (Java Edition only — Modrinth has no Bedrock content). */
import type {
  ContentDependency,
  ContentGalleryImage,
  ContentHit,
  ContentKind,
  ContentProject,
  ContentSearchQuery,
  ContentSearchResult,
  ContentVersion,
  ContentVersionsQuery
} from '../../../shared/types'
import { MODRINTH_API, kindForProjectType, kindMatchesFileName } from '../../../shared/catalog'
import { fetchJson } from '../../util/http'
import { AppError } from '../../util/errors'

const CACHE_TTL_MS = 5 * 60 * 1000
const SEARCH_TTL_MS = 60 * 1000
const LOADER_NAMES = new Set(['fabric', 'forge', 'neoforge', 'quilt'])

interface ModrinthSearchHit {
  project_id: string
  project_type: string
  all_project_types?: string[]
  slug: string
  author?: string
  title: string
  description: string
  categories?: string[]
  display_categories?: string[]
  versions?: string[]
  downloads?: number
  follows?: number
  icon_url?: string | null
  date_modified?: string
  license?: string
}

interface ModrinthSearchResponse {
  hits: ModrinthSearchHit[]
  offset: number
  limit: number
  total_hits: number
}

interface ModrinthProject {
  id: string
  slug: string
  title: string
  description: string
  project_type: string
  body?: string
  categories?: string[]
  client_side?: string
  server_side?: string
  downloads?: number
  followers?: number
  icon_url?: string | null
  published?: string
  updated?: string
  game_versions?: string[]
  loaders?: string[]
  gallery?: Array<{ url: string; raw_url?: string; title?: string; featured?: boolean }>
  license?: { id?: string; name?: string; url?: string }
  team?: string
  source_url?: string | null
  issues_url?: string | null
  wiki_url?: string | null
  discord_url?: string | null
}

interface ModrinthTeamMember {
  role?: string
  accepted?: boolean
  user?: { username?: string }
}

interface ModrinthFile {
  url: string
  filename: string
  primary?: boolean
  size?: number
  hashes?: { sha1?: string; sha512?: string }
}

interface ModrinthDependency {
  version_id?: string | null
  project_id?: string | null
  dependency_type?: string
}

interface ModrinthVersion {
  id: string
  project_id: string
  name: string
  version_number: string
  game_versions?: string[]
  loaders?: string[]
  date_published?: string
  version_type?: string
  files?: ModrinthFile[]
  dependencies?: ModrinthDependency[]
}

const searchCache = new Map<string, { at: number; value: ContentSearchResult }>()
const projectCache = new Map<string, { at: number; value: ContentProject }>()
const versionsCache = new Map<string, { at: number; value: ContentVersion[] }>()
const versionCache = new Map<string, { at: number; value: ContentVersion }>()

function modrinthUrl(type: string, slug: string): string {
  return `https://modrinth.com/${type}/${slug}`
}

function mapKind(projectType: string): ContentKind {
  return kindForProjectType(projectType)
}

function mapSearchHit(hit: ModrinthSearchHit, kindOverride?: ContentKind): ContentHit {
  const categories = hit.display_categories ?? hit.categories ?? []
  const supportedKinds = new Set([hit.project_type, ...(hit.all_project_types ?? [])])
  const resolvedKind =
    kindOverride && (supportedKinds.has(kindOverride) || categories.includes(kindOverride))
      ? kindOverride
      : hit.project_type === 'mod' && (hit.all_project_types ?? []).includes('datapack')
        ? 'datapack'
        : mapKind(hit.project_type)
  return {
    provider: 'modrinth',
    id: hit.project_id,
    slug: hit.slug,
    title: hit.title,
    author: hit.author ?? 'Modrinth',
    description: hit.description ?? '',
    iconUrl: hit.icon_url ?? null,
    downloads: Number(hit.downloads ?? 0),
    follows: Number(hit.follows ?? 0),
    categories,
    gameVersions: (hit.versions ?? []).slice(-80),
    loaders: categories.filter((category) => LOADER_NAMES.has(category)),
    kind: resolvedKind,
    projectType: hit.project_type,
    dateModified: hit.date_modified ?? new Date().toISOString(),
    url: modrinthUrl(hit.project_type, hit.slug)
  }
}

function licenseLabel(license: ModrinthProject['license']): string {
  const raw = license?.name?.trim() || license?.id?.trim() || ''
  if (!raw) return 'Unknown'
  return raw.replace(/^LicenseRef-/, '').replace(/-/g, ' ')
}

function mapProject(project: ModrinthProject, author: string): ContentProject {
  const gallery: ContentGalleryImage[] = (project.gallery ?? []).map((image) => ({
    url: image.raw_url ?? image.url,
    title: image.title,
    featured: image.featured
  }))
  return {
    provider: 'modrinth',
    id: project.id,
    slug: project.slug,
    title: project.title,
    author,
    description: project.description ?? '',
    iconUrl: project.icon_url ?? null,
    downloads: Number(project.downloads ?? 0),
    follows: Number(project.followers ?? 0),
    categories: project.categories ?? [],
    gameVersions: project.game_versions ?? [],
    loaders: project.loaders ?? [],
    kind:
      project.project_type === 'mod' && (project.loaders ?? []).includes('datapack')
        ? 'datapack'
        : mapKind(project.project_type),
    projectType: project.project_type,
    dateModified: project.updated ?? new Date().toISOString(),
    url: modrinthUrl(project.project_type, project.slug),
    body: project.body ?? '',
    bodyFormat: 'markdown',
    gallery,
    published: project.published ?? '',
    updated: project.updated ?? '',
    license: licenseLabel(project.license),
    sourceUrl: project.source_url ?? undefined,
    issuesUrl: project.issues_url ?? undefined,
    wikiUrl: project.wiki_url ?? undefined,
    discordUrl: project.discord_url ?? undefined,
    clientSide: project.client_side,
    serverSide: project.server_side
  }
}

function mapDependencies(dependencies: ModrinthDependency[] | undefined): ContentDependency[] {
  return (dependencies ?? []).map((dependency) => ({
    provider: 'modrinth',
    projectId: dependency.project_id ?? undefined,
    versionId: dependency.version_id ?? undefined,
    type:
      dependency.dependency_type === 'required' ||
      dependency.dependency_type === 'optional' ||
      dependency.dependency_type === 'incompatible' ||
      dependency.dependency_type === 'embedded'
        ? dependency.dependency_type
        : 'unknown'
  }))
}

function mapVersion(version: ModrinthVersion, project: ContentProject): ContentVersion {
  const file = version.files?.find((entry) => entry.primary) ?? version.files?.[0]
  return {
    provider: 'modrinth',
    id: version.id,
    projectId: version.project_id,
    name: version.name,
    versionNumber: version.version_number,
    gameVersions: version.game_versions ?? [],
    loaders: version.loaders ?? [],
    datePublished: version.date_published ?? new Date().toISOString(),
    channel: version.version_type ?? 'release',
    fileName: file?.filename ?? `${version.version_number}.jar`,
    fileSize: Number(file?.size ?? 0),
    downloadUrl: file?.url ?? null,
    websiteUrl: `${project.url}/version/${version.id}`,
    sha1: file?.hashes?.sha1,
    sha512: file?.hashes?.sha512,
    dependencies: mapDependencies(version.dependencies),
    kind: project.kind,
    isPrimary: file?.primary
  }
}

export async function search(query: ContentSearchQuery): Promise<ContentSearchResult> {
  if (query.edition !== 'java') {
    throw new AppError('PROVIDER_EDITION_MISMATCH', 'Modrinth does not host Minecraft: Bedrock Edition content.')
  }
  const key = JSON.stringify(query)
  const cached = searchCache.get(key)
  if (cached && Date.now() - cached.at < SEARCH_TTL_MS) return structuredClone(cached.value)
  const limit = Math.min(50, Math.max(1, query.limit))
  const offset = Math.max(0, query.offset)
  const types =
    query.kind === 'all' ? ['mod', 'modpack', 'resourcepack', 'shader', 'datapack'] : [query.kind]
  const facets: string[][] = [types.map((type) => `project_type:${type}`)]
  if (query.gameVersion) facets.push([`versions:${query.gameVersion}`])
  if (
    query.loader &&
    query.loader !== 'vanilla' &&
    (query.kind === 'mod' || query.kind === 'modpack')
  ) {
    facets.push([`categories:${query.loader}`])
  }
  const index =
    query.sort === 'downloads'
      ? 'downloads'
      : query.sort === 'newest'
        ? 'newest'
        : query.sort === 'updated'
          ? 'updated'
          : 'relevance'
  const params = new URLSearchParams({
    query: query.query ?? '',
    limit: String(limit),
    offset: String(offset),
    index,
    facets: JSON.stringify(facets)
  })
  const response = await fetchJson<ModrinthSearchResponse>(`${MODRINTH_API}/search?${params.toString()}`, {
    timeoutMs: 25000
  })
  const result: ContentSearchResult = {
    hits: (response.hits ?? []).map((hit) =>
      mapSearchHit(hit, query.kind === 'all' ? undefined : query.kind)
    ),
    total: Number(response.total_hits ?? 0),
    offset: Number(response.offset ?? offset),
    limit: Number(response.limit ?? limit),
    provider: 'modrinth',
    edition: 'java'
  }
  searchCache.set(key, { at: Date.now(), value: result })
  return structuredClone(result)
}

async function resolveTeamAuthor(project: ModrinthProject): Promise<string> {
  if (!project.team) return 'Modrinth'
  const members = await fetchJson<ModrinthTeamMember[]>(
    `${MODRINTH_API}/team/${encodeURIComponent(project.team)}/members`,
    { timeoutMs: 15000 }
  )
  if (!Array.isArray(members)) return 'Modrinth'
  const named = members.filter((member) => member.user?.username)
  const lead =
    named.find((member) => member.role?.toLowerCase() === 'project lead') ??
    named.find((member) => member.accepted !== false) ??
    named[0]
  return lead?.user?.username?.trim() || 'Modrinth'
}

export async function project(projectId: string): Promise<ContentProject> {
  const cached = projectCache.get(projectId)
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return structuredClone(cached.value)
  const raw = await fetchJson<ModrinthProject>(`${MODRINTH_API}/project/${encodeURIComponent(projectId)}`, {
    timeoutMs: 25000
  })
  if (!raw?.id) throw new AppError('PROJECT_NOT_FOUND', 'This Modrinth project could not be found.')
  const author = await resolveTeamAuthor(raw).catch(() => 'Modrinth')
  const mapped = mapProject(raw, author)
  projectCache.set(projectId, { at: Date.now(), value: mapped })
  projectCache.set(mapped.id, { at: Date.now(), value: mapped })
  projectCache.set(mapped.slug, { at: Date.now(), value: mapped })
  return structuredClone(mapped)
}

export async function versions(query: ContentVersionsQuery): Promise<ContentVersion[]> {
  const projectInfo = await project(query.projectId)
  const key = JSON.stringify({
    project: projectInfo.id,
    edition: query.edition,
    gameVersion: query.gameVersion,
    loader: query.loader,
    kind: query.kind
  })
  const cached = versionsCache.get(key)
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return structuredClone(cached.value)
  const params = new URLSearchParams()
  if (query.gameVersion) params.set('game_versions', JSON.stringify([query.gameVersion]))
  if (
    query.loader &&
    query.loader !== 'vanilla' &&
    (projectInfo.kind === 'mod' || projectInfo.kind === 'modpack')
  ) {
    params.set('loaders', JSON.stringify([query.loader]))
  }
  const url = `${MODRINTH_API}/project/${encodeURIComponent(projectInfo.id)}/version${
    params.size ? `?${params.toString()}` : ''
  }`
  const response = await fetchJson<ModrinthVersion[]>(url, { timeoutMs: 25000 })
  const mapped = (Array.isArray(response) ? response : [])
    .filter((version) => version?.id)
    .map((version) => mapVersion(version, projectInfo))
    .filter((version) =>
      !query.kind || query.kind === 'modpack' || kindMatchesFileName(query.kind, version.fileName)
    )
  versionsCache.set(key, { at: Date.now(), value: mapped })
  return structuredClone(mapped)
}

export async function versionById(versionId: string, projectId?: string): Promise<ContentVersion> {
  const cached = versionCache.get(versionId)
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return structuredClone(cached.value)
  const raw = await fetchJson<ModrinthVersion>(`${MODRINTH_API}/version/${encodeURIComponent(versionId)}`, {
    timeoutMs: 25000
  })
  if (!raw?.id) throw new AppError('VERSION_NOT_FOUND', 'This Modrinth version could not be found.')
  const projectInfo = await project(projectId ?? raw.project_id)
  const mapped = mapVersion(raw, projectInfo)
  versionCache.set(versionId, { at: Date.now(), value: mapped })
  return structuredClone(mapped)
}

export async function resolveDownload(version: ContentVersion): Promise<string> {
  if (!version.downloadUrl) {
    throw new AppError('DOWNLOAD_UNAVAILABLE', 'This Modrinth version has no downloadable file.')
  }
  return version.downloadUrl
}

export async function suggestions(): Promise<string[]> {
  return []
}
