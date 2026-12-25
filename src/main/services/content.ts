/* Content orchestration: provider dispatch, favorites, Java/Bedrock installation, modpacks. */
import { randomUUID } from 'crypto'
import { basename, join, relative, sep } from 'path'
import { cp, readdir, readFile, rm, stat } from 'fs/promises'
import type {
  ContentDependency,
  ContentHit,
  ContentKind,
  ContentProject,
  ContentProviderStatus,
  ContentSearchQuery,
  ContentSearchResult,
  ContentVersion,
  ContentVersionsQuery,
  Edition,
  FavoriteEntry,
  InstallContentRequest,
  InstallContentResult,
  ModpackInstallRequest,
  ModpackInstallResult,
  ProviderId,
  SearchSuggestions,
  WorldEntry
} from '../../shared/types'
import {
  CF_GAME_IDS,
  availableProviders,
  isCategoryForEdition,
  kindMatchesFileName,
  providersFor
} from '../../shared/catalog'
import { downloadManager } from './downloads'
import { settingsService } from './settings'
import { profileService } from './profiles'
import { modsService } from './mods'
import { installModpackArchive } from './modpack'
import {
  getBedrockStatus,
  getBedrockWorldRoots,
  importBedrockFiles
} from './bedrock'
import * as modrinth from './providers/modrinth'
import * as curseforge from './providers/curseforge'
import {
  cacheRoot,
  favoritesFilePath,
  modpacksCacheRoot,
  profileGameDir
} from '../paths'
import { extractZip } from '../util/archive'
import {
  ensureDir,
  pathExists,
  readJson,
  safeFileName,
  safeJoin,
  slugify,
  writeJsonAtomic
} from '../util/fs'
import { AppError, errorMessage } from '../util/errors'
import { log } from '../util/logger'
import { getVersionManifest } from './minecraftMeta'
import { readJavaLevelName } from '../util/nbt'

const BEDROCK_ARCHIVE_RE = /\.(mcpack|mcaddon|mcworld|zip)$/i
const JAVA_DEPTH_LIMIT = 4

interface FavoriteFile {
  version: number
  entries: FavoriteEntry[]
}

function assertProviderSupported(edition: Edition, kind: ContentKind | 'all', provider: ProviderId): void {
  if (!availableProviders(edition).includes(provider)) {
    throw new AppError(
      'PROVIDER_EDITION_MISMATCH',
      provider === 'modrinth'
        ? 'Modrinth does not host Minecraft: Bedrock Edition content.'
        : 'CurseForge is not available for this edition.'
    )
  }
  if (kind !== 'all' && !isCategoryForEdition(edition, kind)) {
    throw new AppError('CONTENT_KIND_INVALID', `This content type is not available for ${edition}.`)
  }
  if (kind !== 'all' && !providersFor(edition, kind).includes(provider)) {
    throw new AppError('PROVIDER_EDITION_MISMATCH', 'This provider does not host this content type.')
  }
}

async function assertCurseforgeEnabled(): Promise<void> {
  if (!settingsService.get().curseforge.enabled) {
    throw new AppError('CF_DISABLED', 'CurseForge está desactivado en Ajustes → Fuentes de contenido.')
  }
}

export async function searchContent(query: ContentSearchQuery): Promise<ContentSearchResult> {
  const kind = query.kind ?? 'all'
  assertProviderSupported(query.edition, kind, query.provider)
  if (query.provider === 'curseforge') {
    await assertCurseforgeEnabled()
    return curseforge.search(query)
  }
  return modrinth.search(query)
}

export async function getContentProject(provider: ProviderId, id: string): Promise<ContentProject> {
  if (provider === 'curseforge') {
    await assertCurseforgeEnabled()
    return curseforge.project(id)
  }
  return modrinth.project(id)
}

export async function getContentVersions(query: ContentVersionsQuery): Promise<ContentVersion[]> {
  assertProviderSupported(query.edition, 'all', query.provider)
  if (query.provider === 'curseforge') {
    await assertCurseforgeEnabled()
    return curseforge.versions(query)
  }
  return modrinth.versions(query)
}

export async function getContentSuggestions(
  edition: Edition,
  provider: ProviderId
): Promise<SearchSuggestions> {
  if (edition === 'bedrock') {
    const versions =
      provider === 'curseforge' && settingsService.get().curseforge.enabled
        ? await curseforge.suggestionsBedrock()
        : []
    return { javaVersions: [], bedrockVersions: versions }
  }
  try {
    const manifest = await getVersionManifest()
    const releases = manifest.versions
      .filter((entry) => entry.type === 'release')
      .slice(0, 60)
      .map((entry) => entry.id)
    return { javaVersions: releases, bedrockVersions: [] }
  } catch {
    return { javaVersions: [], bedrockVersions: [] }
  }
}

export async function getContentProviderStatus(): Promise<ContentProviderStatus> {
  const status = await curseforge.getStatus()
  return {
    modrinth: { available: true },
    curseforge: {
      configured: status.configured,
      valid: status.valid,
      ...(status.message ? { message: status.message } : {})
    }
  }
}

export async function saveCurseforgeKey(
  key: string
): Promise<{ configured: boolean; valid: boolean; message?: string }> {
  const trimmed = key.trim()
  if (!trimmed) {
    return { configured: false, valid: false, message: 'Introduce una API key de CurseForge.' }
  }
  const result = await curseforge.saveKey(trimmed)
  if (!result.valid) {
    const status = await curseforge.getStatus(true)
    return {
      configured: status.configured,
      valid: false,
      message: result.message ?? 'La API key no es válida.'
    }
  }
  log.info('CurseForge API key configured')
  return { configured: true, valid: true }
}

export async function clearCurseforgeKey(): Promise<void> {
  await curseforge.clearKey()
  log.info('CurseForge API key removed')
}

async function readFavorites(): Promise<FavoriteEntry[]> {
  const data = await readJson<FavoriteFile>(favoritesFilePath(), { version: 1, entries: [] })
  return Array.isArray(data.entries) ? data.entries.filter((entry) => entry?.provider && entry?.id) : []
}

export async function listFavorites(edition?: Edition): Promise<FavoriteEntry[]> {
  const entries = await readFavorites()
  return entries
    .filter((entry) => !edition || entry.edition === edition)
    .sort((a, b) => b.addedAt - a.addedAt)
}

export async function toggleFavorite(entry: FavoriteEntry, favorite: boolean): Promise<FavoriteEntry[]> {
  if (!entry?.provider || !entry?.id || !entry?.title) {
    throw new AppError('INVALID_FAVORITE', 'The favorite entry is incomplete.')
  }
  const entries = await readFavorites()
  const predicate = (candidate: FavoriteEntry): boolean =>
    candidate.provider === entry.provider && candidate.id === entry.id
  if (favorite) {
    const existing = entries.find(predicate)
    if (existing) {
      existing.title = entry.title
      existing.description = entry.description
      existing.iconUrl = entry.iconUrl
    } else {
      entries.unshift({ ...entry, addedAt: Date.now() })
    }
  } else {
    const index = entries.findIndex(predicate)
    if (index >= 0) entries.splice(index, 1)
  }
  await writeJsonAtomic(favoritesFilePath(), { version: 1, entries })
  return entries.sort((a, b) => b.addedAt - a.addedAt)
}

function favoriteFromHit(hit: ContentHit, edition: Edition): FavoriteEntry {
  return {
    provider: hit.provider,
    id: hit.id,
    title: hit.title,
    description: hit.description,
    iconUrl: hit.iconUrl,
    kind: hit.kind,
    edition,
    addedAt: Date.now()
  }
}

function contentExtension(fileName: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(fileName)
  return match ? match[1].toLowerCase() : ''
}

function assertJavaFile(kind: ContentKind, fileName: string): void {
  const extension = contentExtension(fileName)
  if (kind === 'mod' || kind === 'modpack') {
    if (kind === 'mod' && extension !== 'jar') {
      throw new AppError('CONTENT_FILE_INVALID', `${fileName} is not a valid Minecraft mod (.jar).`)
    }
    return
  }
  if (kind === 'resourcepack' || kind === 'shader' || kind === 'datapack' || kind === 'map') {
    if (extension !== 'zip') {
      throw new AppError('CONTENT_FILE_INVALID', `${fileName} is not a valid .zip archive for this content type.`)
    }
  }
}

async function resolveVersion(
  provider: ProviderId,
  projectId: string,
  versionId: string | undefined,
  edition: Edition,
  profileJava?: { versionId: string; loader: import('../../shared/types').LoaderKind } | null,
  kind?: ContentKind
): Promise<{ project: ContentProject; version: ContentVersion }> {
  const matchesKind = (version: ContentVersion): boolean =>
    !kind || kind === 'modpack' || kindMatchesFileName(kind, version.fileName)
  if (provider === 'modrinth') {
    const project = await modrinth.project(projectId)
    let version: ContentVersion | undefined

    if (versionId) {
      version = await modrinth.versionById(versionId, project.id)
    } else {
      const versions = await modrinth.versions({
        provider: 'modrinth',
        projectId: project.id,
        edition,
        gameVersion: profileJava?.versionId ?? null,
        loader: profileJava?.loader ?? null,
        kind
      })
      version = versions.find(matchesKind)
    }
    if (!version) {
      throw new AppError(
        'NO_COMPATIBLE_VERSION',
        profileJava
          ? `No hay una versión de ${project.title} compatible con Minecraft ${profileJava.versionId} y ${profileJava.loader}.`
          : `No hay una versión descargable de ${project.title}.`
      )
    }
    return { project, version }
  }
  await assertCurseforgeEnabled()
  const raw = await curseforge.getRawMod(projectId)
  const project = await curseforge.project(String(raw.id))
  let version: ContentVersion | undefined
  if (versionId) {
    version = await curseforge.versionForMod(raw, versionId)
  } else {
    const versions = await curseforge.versions({
      provider: 'curseforge',
      projectId: project.id,
      edition,
      gameVersion: profileJava?.versionId ?? null,
      loader: profileJava?.loader ?? null
    })
    version = versions.find(matchesKind)
  }
  if (!version) {
    throw new AppError(
      'NO_COMPATIBLE_VERSION',
      profileJava
        ? `No hay una versión de ${project.title} compatible con Minecraft ${profileJava.versionId} y ${profileJava.loader}.`
        : `No hay una versión descargable de ${project.title}.`
    )
  }
  return { project, version }
}

async function resolveDownloadUrl(provider: ProviderId, version: ContentVersion): Promise<string | null> {
  if (provider === 'modrinth') return version.downloadUrl
  return curseforge.resolveDownload(version.projectId, version.id, version.downloadUrl)
}

async function downloadBedrockContent(
  project: ContentProject,
  version: ContentVersion
): Promise<InstallContentResult> {
  if (!BEDROCK_ARCHIVE_RE.test(version.fileName)) {
    throw new AppError(
      'BEDROCK_FILE_UNSUPPORTED',
      `El archivo ${version.fileName} no es un paquete de Bedrock compatible (.mcpack, .mcaddon o .mcworld).`
    )
  }
  const url = await resolveDownloadUrl('curseforge', version)
  if (!url) {
    throw new AppError(
      'DOWNLOAD_UNAVAILABLE',
      'El autor desactivó la descarga mediante API. Descarga el archivo manualmente desde CurseForge e impórtalo.'
    )
  }
  const fileName = safeFileName(version.fileName)
  const destination = join(cacheRoot(settingsService.getDataRoot()), 'downloads', 'bedrock', fileName)
  const batchId = `content-${randomUUID()}`
  const downloadId = await downloadManager.enqueue({
    title: project.title,
    subtitle: version.versionNumber,
    provider: 'curseforge',
    kind: 'content',
    url,
    destination,
    sha1: version.sha1,
    sha512: version.sha512,
    size: version.fileSize,
    iconUrl: project.iconUrl ?? undefined,
    batchId,
    batchTitle: project.title
  })
  await downloadManager.waitFor(downloadId)

  const operationId = downloadManager.createOperation({
    title: `Importando ${project.title}`,
    subtitle: version.versionNumber,
    kind: 'content',
    iconUrl: project.iconUrl ?? undefined,
    indeterminate: true
  })
  downloadManager.updateOperation(operationId, { progress: 30, stage: 'importing' })
  try {
    const result = await importBedrockFiles([destination])
    if (result.imported <= 0) {
      throw new AppError('BEDROCK_IMPORT_EMPTY', result.message)
    }
    downloadManager.updateOperation(operationId, { progress: 100, stage: 'completed' })
    downloadManager.completeOperation(operationId)
    return {
      installed: [
        {
          title: project.title,
          fileName,
          path: (await getBedrockStatus()).contentPath ?? destination,
          versionNumber: version.versionNumber
        }
      ],
      skipped: [],
      needsRestart: true,
      profileId: 'bedrock'
    }
  } catch (error) {
    downloadManager.failOperation(operationId, errorMessage(error))
    throw error
  }
}

interface PlannedJavaFile {
  provider: ProviderId
  project: ContentProject
  version: ContentVersion
  destination: string
  fileName: string
  kind: ContentKind
  primary: boolean
}

function javaDestination(
  kind: ContentKind,
  gameDir: string,
  fileName: string,
  worldFolder: string | null | undefined
): { path: string } | { error: string } {
  const safe = safeFileName(fileName)
  if (kind === 'mod') {
    if (contentExtension(safe) !== 'jar') return { error: 'no es un archivo .jar' }
    return { path: join(gameDir, 'mods', safe) }
  }
  if (kind === 'resourcepack') {
    if (contentExtension(safe) !== 'zip') return { error: 'no es un paquete .zip' }
    return { path: join(gameDir, 'resourcepacks', safe) }
  }
  if (kind === 'shader') {
    if (contentExtension(safe) !== 'zip') return { error: 'no es un shader .zip' }
    return { path: join(gameDir, 'shaderpacks', safe) }
  }
  if (kind === 'datapack') {
    if (contentExtension(safe) !== 'zip') return { error: 'no es un datapack .zip' }
    if (!worldFolder) return { error: 'requiere seleccionar un mundo' }
    const savesRoot = join(gameDir, 'saves')
    let worldPath: string
    try {
      worldPath = safeJoin(savesRoot, worldFolder)
    } catch {
      return { error: 'el mundo seleccionado no es válido' }
    }
    return { path: join(worldPath, 'datapacks', safe) }
  }
  return { error: 'este tipo de contenido no se instala como archivo' }
}

async function collectJavaPlan(
  primaryProvider: ProviderId,
  primaryProject: ContentProject,
  primaryVersion: ContentVersion,
  profile: { id: string; java: { versionId: string; loader: import('../../shared/types').LoaderKind } },
  installDependencies: boolean,
  worldFolder: string | null | undefined
): Promise<{ plan: PlannedJavaFile[]; skipped: Array<{ title: string; reason: string }> }> {
  const gameDir = profileGameDir(settingsService.getDataRoot(), profile.id)
  await ensureDir(gameDir)
  const plan: PlannedJavaFile[] = []
  const skipped: Array<{ title: string; reason: string }> = []
  const visited = new Set<string>()

  const addEntry = async (
    provider: ProviderId,
    project: ContentProject,
    version: ContentVersion,
    primary: boolean,
    depth: number
  ): Promise<void> => {
    const key = `${provider}:${project.id}`
    if (visited.has(key)) return
    visited.add(key)
    const destination = javaDestination(project.kind, gameDir, version.fileName, worldFolder)
    if ('error' in destination) {
      skipped.push({ title: project.title, reason: destination.error })
      return
    }
    plan.push({
      provider,
      project,
      version,
      destination: destination.path,
      fileName: safeFileName(version.fileName),
      kind: project.kind,
      primary
    })
    if (!installDependencies || depth >= JAVA_DEPTH_LIMIT) return
    for (const dependency of version.dependencies.filter((entry) => entry.type === 'required')) {
      try {
        if (provider === 'modrinth') {
          let dependencyVersion: ContentVersion | null = dependency.versionId
            ? await modrinth.versionById(dependency.versionId, dependency.projectId)
            : null
          const dependencyProjectId = dependencyVersion?.projectId ?? dependency.projectId
          if (!dependencyProjectId) continue
          const dependencyProject = await modrinth.project(dependencyProjectId)
          if (!dependencyVersion) {
            const candidates = await modrinth.versions({
              provider: 'modrinth',
              projectId: dependencyProject.id,
              edition: 'java',
              gameVersion: profile.java.versionId,
              loader: profile.java.loader
            })
            dependencyVersion = candidates[0] ?? null
          }
          if (!dependencyVersion) {
            skipped.push({
              title: dependencyProject.title,
              reason: `sin versión para Minecraft ${profile.java.versionId} / ${profile.java.loader}`
            })
            continue
          }
          await addEntry('modrinth', dependencyProject, dependencyVersion, false, depth + 1)
        } else {
          const modId = Number(dependency.projectId)
          if (!Number.isFinite(modId)) continue
          const dependencyVersion = await curseforge.latestCompatibleFile(
            modId,
            profile.java.versionId,
            profile.java.loader
          )
          if (!dependencyVersion) {
            skipped.push({ title: `CurseForge #${modId}`, reason: 'sin archivo compatible' })
            continue
          }
          const dependencyProject = await curseforge.project(String(modId))
          if (dependencyProject.kind === 'modpack') continue
          await addEntry('curseforge', dependencyProject, dependencyVersion, false, depth + 1)
        }
      } catch (error) {
        skipped.push({
          title: dependency.title ?? dependency.projectId ?? 'Dependencia',
          reason: errorMessage(error)
        })
      }
    }
  }

  await addEntry(primaryProvider, primaryProject, primaryVersion, true, 0)
  return { plan, skipped }
}

interface InstalledContentMeta {
  title?: string
  description?: string
  author?: string
  iconUrl?: string
  versionNumber?: string
  provider?: ProviderId
  projectId?: string
  versionId?: string
  kind?: ContentKind
}

const INSTALLED_CONTENT_FILE = '.pleton-content.json'

async function recordInstalledContent(profileId: string, entry: PlannedJavaFile): Promise<void> {
  if (entry.kind === 'mod') return
  const gameDir = profileGameDir(settingsService.getDataRoot(), profileId)
  const relativePath = relative(gameDir, entry.destination).split(sep).join('/')
  if (!relativePath || relativePath.startsWith('..')) return
  const filePath = join(gameDir, INSTALLED_CONTENT_FILE)
  const current = await readJson<Record<string, InstalledContentMeta>>(filePath, {})
  current[relativePath] = {
    title: entry.project.title,
    description: entry.project.description || undefined,
    author: entry.project.author || undefined,
    iconUrl: entry.project.iconUrl ?? undefined,
    versionNumber: entry.version.versionNumber,
    provider: entry.provider,
    projectId: entry.project.id,
    versionId: entry.version.id,
    kind: entry.kind
  }
  await writeJsonAtomic(filePath, current)
}

async function recordInstalledMod(
  profileId: string,
  entry: PlannedJavaFile,
  titleByProject: Map<string, string>
): Promise<void> {
  if (entry.kind !== 'mod') return
  const requiredDependencies = entry.version.dependencies
    .filter((dependency) => dependency.type === 'required')
    .map((dependency) => ({
      provider: dependency.provider,
      projectId: dependency.projectId,
      versionId: dependency.versionId,
      title: dependency.projectId
        ? titleByProject.get(`${dependency.provider}:${dependency.projectId}`)
        : undefined
    }))
  const incompatible = entry.version.dependencies
    .filter((dependency) => dependency.type === 'incompatible')
    .map((dependency) => ({
      provider: dependency.provider,
      projectId: dependency.projectId,
      title: dependency.projectId
        ? titleByProject.get(`${dependency.provider}:${dependency.projectId}`)
        : undefined
    }))
  await modsService.recordInstalled(profileId, entry.fileName, {
    provider: entry.provider,
    projectId: entry.project.id,
    versionId: entry.version.id,
    title: entry.project.title,
    versionNumber: entry.version.versionNumber,
    iconUrl: entry.project.iconUrl ?? undefined,
    downloads: entry.project.downloads,
    requiredDependencies,
    incompatible
  })
}

async function enqueueJavaPlan(
  profileId: string,
  plan: PlannedJavaFile[],
  batchTitle: string,
  iconUrl: string | null,
  initialSkipped: Array<{ title: string; reason: string }>
): Promise<InstallContentResult> {
  const batchId = `content-${randomUUID()}`
  const installed: InstallContentResult['installed'] = []
  const skipped = [...initialSkipped]
  const primaryEntry = plan.find((entry) => entry.primary)
  const titleByProject = new Map<string, string>()
  for (const entry of plan) titleByProject.set(`${entry.provider}:${entry.project.id}`, entry.project.title)
  const results = await Promise.all(
    plan.map(async (entry) => {
      try {
        const url = await resolveDownloadUrl(entry.provider, entry.version)
        if (!url) {
          return {
            entry,
            error: new AppError(
              'DOWNLOAD_UNAVAILABLE',
              'El autor desactivó la descarga mediante API. Descarga el archivo manualmente desde la web.'
            )
          }
        }
        const id = await downloadManager.enqueue({
          title: entry.project.title,
          subtitle: entry.version.versionNumber,
          provider: entry.provider,
          kind: 'content',
          url,
          destination: entry.destination,
          sha1: entry.version.sha1,
          sha512: entry.version.sha512,
          size: entry.version.fileSize,
          iconUrl: entry.project.iconUrl ?? undefined,
          batchId,
          batchTitle
        })
        await downloadManager.waitFor(id)
        return { entry, error: null as Error | null }
      } catch (error) {
        return { entry, error: error instanceof Error ? error : new Error(errorMessage(error)) }
      }
    })
  )
  for (const result of results) {
    if (result.error) {
      const message = errorMessage(result.error)
      if (result.entry.primary) {
        throw new AppError('CONTENT_INSTALL_FAILED', `No se pudo instalar ${result.entry.project.title}: ${message}`)
      }
      skipped.push({ title: result.entry.project.title, reason: message })
      continue
    }
    await recordInstalledMod(profileId, result.entry, titleByProject).catch((error) => {
      log.warn('Could not record installed mod metadata', error)
    })
    await recordInstalledContent(profileId, result.entry).catch((error) => {
      log.warn('Could not record installed content metadata', error)
    })
    installed.push({
      title: result.entry.project.title,
      fileName: result.entry.fileName,
      path: result.entry.destination,
      versionNumber: result.entry.version.versionNumber
    })
  }
  if (!primaryEntry) {
    throw new AppError('CONTENT_INSTALL_FAILED', 'No hay nada que instalar.')
  }
  return {
    installed,
    skipped,
    needsRestart: installed.some((entry) => /\.jar$/i.test(entry.fileName)),
    profileId
  }
}

async function downloadMapArchive(
  project: ContentProject,
  version: ContentVersion,
  profileId: string,
  url: string
): Promise<string> {
  const dataRoot = settingsService.getDataRoot()
  const fileName = safeFileName(version.fileName)
  const archivePath = join(cacheRoot(dataRoot), 'downloads', 'maps', fileName)
  const downloadId = await downloadManager.enqueue({
    title: project.title,
    subtitle: version.versionNumber,
    provider: project.provider,
    kind: 'content',
    url,
    destination: archivePath,
    sha1: version.sha1,
    sha512: version.sha512,
    size: version.fileSize,
    iconUrl: project.iconUrl ?? undefined,
    batchId: `content-${randomUUID()}`,
    batchTitle: project.title
  })
  await downloadManager.waitFor(downloadId)
  return archivePath
}

async function findWorldRoot(directory: string, depth = 0): Promise<string | null> {
  if (await pathExists(join(directory, 'level.dat'))) return directory
  if (depth >= 2) return null
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return null
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const found = await findWorldRoot(join(directory, entry.name), depth + 1)
    if (found) return found
  }
  return null
}

export async function importJavaWorld(
  profileId: string,
  sourcePath: string,
  archive: boolean
): Promise<WorldEntry> {
  const profile = await profileService.get(profileId)
  if (profile.edition !== 'java') {
    throw new AppError('NOT_JAVA_PROFILE', 'Los mundos Java solo se pueden importar a una instancia Java.')
  }
  const sourceStat = await stat(sourcePath).catch(() => null)
  if (!sourceStat || (archive ? !sourceStat.isFile() : !sourceStat.isDirectory())) {
    throw new AppError('WORLD_SOURCE_INVALID', 'No se encontró el archivo o carpeta del mundo seleccionado.')
  }
  if (archive && !/\.zip$/i.test(sourcePath)) {
    throw new AppError('WORLD_ARCHIVE_INVALID', 'Selecciona un mundo Java en formato .zip.')
  }

  const dataRoot = settingsService.getDataRoot()
  const temp = join(modpacksCacheRoot(dataRoot), `world-import-${randomUUID()}`)
  let worldRoot: string | null = null
  try {
    if (archive) {
      await ensureDir(temp)
      await extractZip(sourcePath, temp)
      worldRoot = await findWorldRoot(temp)
    } else {
      worldRoot = await findWorldRoot(sourcePath)
    }
    if (!worldRoot) {
      throw new AppError('WORLD_INVALID', 'No encontré level.dat. El archivo o carpeta no contiene un mundo Java válido.')
    }
    const name = (await readJavaLevelName(join(worldRoot, 'level.dat'))) ?? basename(worldRoot)
    const savesRoot = join(profileGameDir(dataRoot, profile.id), 'saves')
    await ensureDir(savesRoot)
    const base = slugify(name) || slugify(basename(worldRoot)) || 'world'
    let folder = base
    for (let suffix = 2; await pathExists(join(savesRoot, folder)); suffix++) {
      folder = `${base}-${suffix}`
    }
    const destination = join(savesRoot, folder)
    await cp(worldRoot, destination, { recursive: true, force: false, errorOnExist: true })
    const info = await stat(join(destination, 'level.dat'))
    return { folder, name, path: destination, lastModified: info.mtimeMs }
  } finally {
    if (archive) await rm(temp, { recursive: true, force: true }).catch(() => undefined)
  }
}

async function installJavaMap(
  project: ContentProject,
  version: ContentVersion,
  profileId: string,
  url: string
): Promise<InstallContentResult> {
  const archive = await downloadMapArchive(project, version, profileId, url)
  const dataRoot = settingsService.getDataRoot()
  const temp = join(modpacksCacheRoot(dataRoot), `map-${randomUUID()}`)
  const savesRoot = join(profileGameDir(dataRoot, profileId), 'saves')
  await ensureDir(savesRoot)
  try {
    await ensureDir(temp)
    await extractZip(archive, temp)
    const worldRoot = await findWorldRoot(temp)
    if (!worldRoot) {
      throw new AppError('MAP_INVALID', 'El archivo del mapa no contiene una carpeta de mundo de Minecraft (level.dat).')
    }
    const base = slugify(project.title) || 'world'
    let target = join(savesRoot, base)
    for (let index = 2; await pathExists(target); index++) target = join(savesRoot, `${base}-${index}`)
    await cp(worldRoot, target, { recursive: true, force: false, errorOnExist: false })
    return {
      installed: [
        {
          title: project.title,
          fileName: safeFileName(version.fileName),
          path: target,
          versionNumber: version.versionNumber
        }
      ],
      skipped: [],
      needsRestart: false,
      profileId
    }
  } finally {
    await rm(temp, { recursive: true, force: true }).catch(() => undefined)
  }
}

export async function installContent(request: InstallContentRequest): Promise<InstallContentResult> {
  if (!request?.provider || !request?.projectId || !request?.kind) {
    throw new AppError('INVALID_REQUEST', 'The content request is incomplete.')
  }
  let profile: Awaited<ReturnType<typeof profileService.get>> | null = null
  let edition: Edition = 'java'
  if (request.profileId && request.profileId !== 'bedrock') {
    profile = await profileService.get(request.profileId)
    edition = profile.edition
  } else if (request.kind === 'addon' || request.kind === 'behaviorpack' || request.kind === 'skin') {
    edition = 'bedrock'
  } else {
    edition = 'java'
  }
  assertProviderSupported(edition, request.kind, request.provider)
  if (edition === 'bedrock' && request.provider !== 'curseforge') {
    throw new AppError('PROVIDER_EDITION_MISMATCH', 'Bedrock content is only available from CurseForge.')
  }
  const profileJava =
    profile?.edition === 'java' && profile.java
      ? { versionId: profile.java.versionId, loader: profile.java.loader }
      : null
  const { project, version } = await resolveVersion(
    request.provider,
    request.projectId,
    request.versionId,
    edition,
    profileJava,
    request.kind
  )
  if (version.kind === 'modpack' || project.kind === 'modpack' || request.kind === 'modpack') {
    return installModpackVersion({
      provider: request.provider,
      project,
      version,
      memoryMb: undefined
    }).then((result) => ({
      installed: [
        {
          title: project.title,
          fileName: safeFileName(version.fileName),
          path: result.profileId,
          versionNumber: version.versionNumber
        }
      ],
      skipped: [],
      needsRestart: false,
      profileId: result.profileId
    }))
  }

  if (edition === 'bedrock') {
    return downloadBedrockContent(project, version)
  }

  if (!profile || profile.edition !== 'java' || !profile.java) {
    throw new AppError('PROFILE_REQUIRED', 'Selecciona un perfil de Java Edition para instalar este contenido.')
  }
  const javaProfile = { id: profile.id, java: profile.java }
  if (request.kind === 'datapack' && !request.worldFolder) {
    throw new AppError('WORLD_REQUIRED', 'Selecciona el mundo donde instalar el datapack.')
  }
  const url = await resolveDownloadUrl(request.provider, version)
  if (!url) {
    throw new AppError(
      'DOWNLOAD_UNAVAILABLE',
      'El autor desactivó la descarga mediante API. Descarga el archivo manualmente desde la web e impórtalo.'
    )
  }
  const installProject: ContentProject = { ...project, kind: request.kind }
  if (installProject.kind === 'map') {
    return installJavaMap(installProject, version, profile.id, url)
  }
  assertJavaFile(installProject.kind, version.fileName)
  const { plan, skipped } = await collectJavaPlan(
    request.provider,
    installProject,
    version,
    javaProfile,
    request.installDependencies !== false,
    request.worldFolder
  )
  return enqueueJavaPlan(profile.id, plan, installProject.title, installProject.iconUrl, skipped)
}

interface InstallModpackVersionOptions {
  provider: ProviderId
  project: ContentProject
  version: ContentVersion
  memoryMb?: number
}

async function installModpackVersion(options: InstallModpackVersionOptions): Promise<ModpackInstallResult> {
  const { provider, project, version } = options
  if (project.kind !== 'modpack') {
    throw new AppError('NOT_A_MODPACK', 'This project is not a modpack.')
  }
  const expected = provider === 'modrinth' ? 'mrpack' : 'zip'
  if (contentExtension(version.fileName) !== expected) {
    throw new AppError(
      'MODPACK_FILE_INVALID',
      `El archivo ${version.fileName} no es un modpack válido (${expected}).`
    )
  }
  const url = await resolveDownloadUrl(provider, version)
  if (!url) {
    throw new AppError(
      'DOWNLOAD_UNAVAILABLE',
      'El autor desactivó la descarga del modpack mediante API. Descárgalo desde la web e impórtalo.'
    )
  }
  const operationId = downloadManager.createOperation({
    title: `Instalando ${project.title}`,
    subtitle: version.versionNumber,
    kind: 'modpack',
    iconUrl: project.iconUrl ?? undefined,
    indeterminate: false
  })
  downloadManager.updateOperation(operationId, { progress: 1, stage: 'preparing' })
  const dataRoot = settingsService.getDataRoot()
  const archivePath = join(modpacksCacheRoot(dataRoot), safeFileName(version.fileName))
  try {
    const downloadId = await downloadManager.enqueue({
      title: project.title,
      subtitle: version.versionNumber,
      provider,
      kind: 'modpack',
      url,
      destination: archivePath,
      sha1: version.sha1,
      sha512: version.sha512,
      size: version.fileSize,
      iconUrl: project.iconUrl ?? undefined,
      batchId: `modpack-${project.id}`,
      batchTitle: `Modpack: ${project.title}`
    })
    await downloadManager.waitFor(downloadId)
    downloadManager.updateOperation(operationId, { progress: 8, stage: 'extracting' })
    const result = await installModpackArchive({
      archivePath,
      provider,
      name: project.title,
      memoryMb: options.memoryMb,
      iconUrl: project.iconUrl ?? undefined,
      onProgress: (progress) => {
        downloadManager.updateOperation(operationId, {
          progress: 8 + progress.ratio * 92,
          stage: progress.detail ? `${progress.stage} ${progress.detail}` : progress.stage,
          indeterminate: progress.indeterminate
        })
      }
    })
    downloadManager.completeOperation(operationId, 'completed')
    return result
  } catch (error) {
    downloadManager.failOperation(operationId, errorMessage(error))
    throw error instanceof AppError
      ? error
      : new AppError('MODPACK_INSTALL_FAILED', errorMessage(error))
  }
}

export async function installModpack(request: ModpackInstallRequest): Promise<ModpackInstallResult> {
  if (!request?.provider || !request?.projectId) {
    throw new AppError('INVALID_REQUEST', 'The modpack request is incomplete.')
  }
  assertProviderSupported('java', 'modpack', request.provider)
  const { project, version } = await resolveVersion(
    request.provider,
    request.projectId,
    request.versionId,
    'java',
    null
  )
  return installModpackVersion({
    provider: request.provider,
    project,
    version,
    memoryMb: request.memoryMb
  })
}

export async function installLocalModpack(archivePath: string): Promise<ModpackInstallResult> {
  const info = await stat(archivePath).catch(() => null)
  if (!info?.isFile()) throw new AppError('MODPACK_INVALID', 'El archivo seleccionado no existe.')
  if (!/\.(mrpack|zip)$/i.test(archivePath)) {
    throw new AppError('MODPACK_INVALID', 'Selecciona un archivo .mrpack o un .zip de CurseForge.')
  }
  const operationId = downloadManager.createOperation({
    title: `Instalando ${basename(archivePath).replace(/\.(mrpack|zip)$/i, '')}`,
    kind: 'modpack',
    indeterminate: false
  })
  try {
    const result = await installModpackArchive({
      archivePath,
      provider: 'modrinth',
      name: basename(archivePath).replace(/\.(mrpack|zip)$/i, ''),
      onProgress: (progress) => {
        downloadManager.updateOperation(operationId, {
          progress: progress.ratio * 100,
          stage: progress.detail ? `${progress.stage} ${progress.detail}` : progress.stage,
          indeterminate: progress.indeterminate
        })
      }
    })
    downloadManager.completeOperation(operationId, 'completed')
    return result
  } catch (error) {
    downloadManager.failOperation(operationId, errorMessage(error))
    throw error instanceof AppError ? error : new AppError('MODPACK_INSTALL_FAILED', errorMessage(error))
  }
}

export async function listWorlds(profileId: string): Promise<WorldEntry[]> {
  const profile = await profileService.get(profileId)
  const dataRoot = settingsService.getDataRoot()
  if (profile.edition === 'bedrock') {
    const worlds: WorldEntry[] = []
    for (const root of await getBedrockWorldRoots()) {
      const entries = await readdir(root, { withFileTypes: true }).catch(() => [])
      for (const entry of entries) {
        if (!entry.isDirectory()) continue
        const path = join(root, entry.name)
        const levelDat = join(path, 'level.dat')
        const levelNameFile = join(path, 'levelname.txt')
        if (!(await pathExists(levelDat)) && !(await pathExists(levelNameFile))) continue
        let name = entry.name
        try {
          const text = await readFile(levelNameFile, 'utf8')
          if (text.trim()) name = text.trim()
        } catch {
          /* fall back to folder name */
        }
        const info = await stat(levelDat).catch(() => stat(levelNameFile).catch(() => null))
        worlds.push({
          folder: entry.name,
          name,
          path,
          lastModified: info?.mtimeMs ?? 0
        })
      }
    }
    return worlds.sort((a, b) => b.lastModified - a.lastModified)
  }
  const root = join(profileGameDir(dataRoot, profile.id), 'saves')
  let entries
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch {
    return []
  }
  const worlds: WorldEntry[] = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const levelDat = join(root, entry.name, 'level.dat')
    const info = await stat(levelDat).catch(() => null)
    if (!info?.isFile()) continue
    const name = (await readJavaLevelName(levelDat)) ?? entry.name
    worlds.push({
      folder: entry.name,
      name,
      path: join(root, entry.name),
      lastModified: info.mtimeMs
    })
  }
  return worlds.sort((a, b) => b.lastModified - a.lastModified)
}

export async function installMissingMods(profileId: string): Promise<import('../../shared/types').ModsOverview> {
  const profile = await profileService.get(profileId)
  if (profile.edition !== 'java' || !profile.java) {
    throw new AppError('NOT_JAVA_PROFILE', 'Los mods solo están disponibles para perfiles de Java Edition.')
  }
  const overview = await modsService.overview(profileId)
  const installedProjects = await modsService.installedProjectIds(profileId)
  const attempts: string[] = []
  const seen = new Set<string>()
  for (const missing of overview.missingDependencies) {
    if (!missing.mandatory) continue
    const key = missing.dependencyId.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    try {
      const source = await modsService.dependencySource(profileId, missing.dependencyId)
      if (source?.projectId && source.provider) {
        if (installedProjects.has(`${source.provider}:${source.projectId}`)) continue
        await installContent({
          provider: source.provider,
          projectId: source.projectId,
          versionId: source.versionId,
          profileId,
          kind: 'mod',
          installDependencies: true
        })
        installedProjects.add(`${source.provider}:${source.projectId}`)
        attempts.push(missing.dependencyId)
        continue
      }
      const search = await modrinth.search({
        provider: 'modrinth',
        edition: 'java',
        kind: 'mod',
        query: missing.dependencyId,
        gameVersion: profile.java.versionId,
        loader: profile.java.loader,
        sort: 'relevance',
        offset: 0,
        limit: 8
      })
      const target = search.hits.find((hit) => {
        const slugs = [slugify(hit.slug), slugify(hit.title)]
        return slugs.includes(slugify(missing.dependencyId))
      })
      if (!target || installedProjects.has(`modrinth:${target.id}`)) continue
      await installContent({
        provider: 'modrinth',
        projectId: target.id,
        profileId,
        kind: 'mod',
        installDependencies: true
      })
      installedProjects.add(`modrinth:${target.id}`)
      attempts.push(missing.dependencyId)
    } catch (error) {
      log.warn('Could not install missing dependency', {
        profile: profileId,
        dependency: missing.dependencyId,
        error: errorMessage(error)
      })
    }
  }
  if (attempts.length > 0) {
    log.info('Missing mod dependencies installed', { profile: profileId, installed: attempts })
  } else if (overview.missingDependencies.some((missing) => missing.mandatory)) {
    throw new AppError(
      'DEPENDENCIES_UNAVAILABLE',
      'No se encontró una versión compatible de las dependencias que faltan.'
    )
  }
  return modsService.overview(profileId)
}

export { favoriteFromHit }
