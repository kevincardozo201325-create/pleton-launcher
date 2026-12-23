/* Modpack installation for Modrinth .mrpack and CurseForge .zip packs.
 * Both formats are installed into a dedicated PLETON profile.
 */
import { randomUUID } from 'crypto'
import { cp, rm } from 'fs/promises'
import { basename, join } from 'path'
import type {
  ContentKind,
  InstalledModMeta,
  LoaderKind,
  ModpackInstallResult,
  ProviderId
} from '../../shared/types'
import { CF_CLASS_IDS } from '../../shared/catalog'
import { extractZip } from '../util/archive'
import { ensureDir, pathExists, readJson, safeFileName, safeJoin, writeJsonAtomic } from '../util/fs'
import { AppError, errorMessage } from '../util/errors'
import { log } from '../util/logger'
import { modpacksCacheRoot, profileGameDir } from '../paths'
import { settingsService } from './settings'
import { profileService } from './profiles'
import { downloadManager } from './downloads'
import {
  filesByIds,
  modsByIds,
  resolveDownload,
  type CurseforgeRawMod
} from './providers/curseforge'

export interface ModpackProgress {
  stage: string
  ratio: number
  detail?: string
  indeterminate?: boolean
}

export interface InstallModpackOptions {
  archivePath: string
  provider: ProviderId
  /** Fallback name when the archive does not declare one. */
  name: string
  memoryMb?: number
  iconUrl?: string
  onProgress?: (progress: ModpackProgress) => void
}

export interface ModpackInfo {
  format: 'mrpack' | 'curseforge'
  name: string
  version: string
  minecraftVersion: string
  loader: LoaderKind
  loaderVersion?: string
  summary?: string
}

interface MrpackFile {
  path: string
  hashes?: { sha1?: string; sha512?: string }
  env?: { client?: string; server?: string }
  downloads?: string[]
  fileSize?: number
}

interface MrpackIndex {
  formatVersion: number
  game: string
  versionId: string
  name: string
  summary?: string
  files: MrpackFile[]
  dependencies: Record<string, string>
}

interface CurseforgeManifest {
  minecraft: {
    version: string
    modLoaders?: Array<{ id: string; primary?: boolean }>
  }
  manifestType: string
  manifestVersion: number
  name: string
  version: string
  author?: string
  files?: Array<{ projectID: number; fileID: number; required?: boolean }>
  overrides?: string
}

function normaliseLoader(value: string): LoaderKind {
  const lower = value.toLowerCase()
  if (lower.includes('neoforge')) return 'neoforge'
  if (lower.includes('forge')) return 'forge'
  if (lower.includes('quilt')) return 'quilt'
  if (lower === 'fabric' || lower.includes('fabric')) return 'fabric'
  return 'vanilla'
}

function parseCurseforgeLoader(
  modLoaders: Array<{ id: string; primary?: boolean }> | undefined
): { loader: LoaderKind; loaderVersion?: string } {
  if (!modLoaders || modLoaders.length === 0) return { loader: 'vanilla' }
  const primary = modLoaders.find((entry) => entry.primary) ?? modLoaders[0]
  const raw = String(primary?.id ?? '')
  const dash = raw.indexOf('-')
  if (dash < 0) return { loader: normaliseLoader(raw || 'vanilla') }
  return {
    loader: normaliseLoader(raw.slice(0, dash)),
    loaderVersion: raw.slice(dash + 1).trim() || undefined
  }
}

function parseMrpackDependencies(dependencies: Record<string, string> | undefined): {
  minecraftVersion: string
  loader: LoaderKind
  loaderVersion?: string
} {
  const deps = dependencies ?? {}
  const minecraftVersion = String(deps.minecraft ?? '').trim()
  if (!minecraftVersion) {
    throw new AppError('MODPACK_INVALID', 'The modpack does not declare a Minecraft version.')
  }
  if (deps['fabric-loader']) return { minecraftVersion, loader: 'fabric', loaderVersion: deps['fabric-loader'] }
  if (deps['quilt-loader']) return { minecraftVersion, loader: 'quilt', loaderVersion: deps['quilt-loader'] }
  if (deps.neoforge) return { minecraftVersion, loader: 'neoforge', loaderVersion: deps.neoforge }
  if (deps.forge) return { minecraftVersion, loader: 'forge', loaderVersion: deps.forge }
  return { minecraftVersion, loader: 'vanilla' }
}

async function uniqueProfileName(desired: string): Promise<string> {
  const base = desired.trim().slice(0, 40) || 'Modpack'
  const existing = new Set((await profileService.list()).map((profile) => profile.name.toLowerCase()))
  if (!existing.has(base.toLowerCase())) return base
  for (let index = 2; index < 100; index++) {
    const candidate = `${base.slice(0, 45)} ${index}`.slice(0, 48)
    if (!existing.has(candidate.toLowerCase())) return candidate
  }
  return `${base.slice(0, 40)} ${Date.now().toString(36)}`.slice(0, 48)
}

async function copyOverrides(source: string, gameDir: string): Promise<void> {
  if (!(await pathExists(source))) return
  await cp(source, gameDir, { recursive: true, force: true, errorOnExist: false })
}

async function extractArchive(archivePath: string, target: string): Promise<void> {
  await ensureDir(target)
  await extractZip(archivePath, target)
}

function mrpackDownloadUrl(file: MrpackFile): string | null {
  const urls = file.downloads ?? []
  return urls.find((url) => /^https:\/\//i.test(url)) ?? null
}

interface PendingDownload {
  title: string
  url: string | null
  destination: string
  sha1?: string
  sha512?: string
  size?: number
  required: boolean
  modMeta?: InstalledModMeta
}

async function enqueueAll(
  files: PendingDownload[],
  batchId: string,
  batchTitle: string,
  iconUrl: string | undefined,
  onProgress: (progress: ModpackProgress) => void,
  warnings: string[],
  skipped: { count: number }
): Promise<number> {
  const downloads = files.filter((file) => file.url)
  for (const file of files) {
    if (!file.url) {
      skipped.count++
      warnings.push(`${file.title}: el autor desactivó la descarga desde terceros.`)
    }
  }
  const total = downloads.length
  let completed = 0
  const report = (): void => {
    onProgress({
      stage: 'downloading',
      ratio: total > 0 ? completed / total : 0,
      detail: `${completed}/${total}`
    })
  }
  report()
  const results = await Promise.all(
    downloads.map(async (file) => {
      try {
        const id = await downloadManager.enqueue({
          title: file.title,
          provider: undefined,
          kind: 'modpack',
          url: file.url as string,
          destination: file.destination,
          sha1: file.sha1,
          sha512: file.sha512,
          size: file.size,
          iconUrl,
          batchId,
          batchTitle
        })
        await downloadManager.waitFor(id)
        return { file, error: null as Error | null }
      } catch (error) {
        return { file, error: error instanceof Error ? error : new Error(errorMessage(error)) }
      } finally {
        completed++
        report()
      }
    })
  )
  const failures = results.filter((result) => result.error)
  if (failures.length > 0) {
    for (const failure of failures.slice(0, 3)) {
      warnings.push(`${failure.file.title}: ${errorMessage(failure.error)}`)
    }
    const fatal = failures.filter((failure) => failure.file.required)
    if (fatal.length > 0) {
      throw new AppError(
        'MODPACK_DOWNLOAD_FAILED',
        `No se pudieron descargar ${fatal.length} archivo(s) obligatorios del modpack: ${errorMessage(fatal[0].error)}`
      )
    }
  }
  return completed
}

function destinationForCurseforgeKind(kind: ContentKind | null, gameDir: string, fileName: string): string | null {
  const safe = safeFileName(fileName)
  if (kind === 'resourcepack') return join(gameDir, 'resourcepacks', safe)
  if (kind === 'shader') return join(gameDir, 'shaderpacks', safe)
  if (kind === 'mod' || kind === 'modpack') return join(gameDir, 'mods', safe)
  if (kind === 'datapack') return join(gameDir, 'datapacks', safe)
  if (/\.jar$/i.test(safe)) return join(gameDir, 'mods', safe)
  return null
}

async function resolveCurseforgeEntries(
  manifest: CurseforgeManifest,
  gameDir: string,
  warnings: string[],
  skipped: { count: number }
): Promise<PendingDownload[]> {
  const requested = (manifest.files ?? []).filter((file) => file?.projectID && file?.fileID)
  if (requested.length === 0) return []
  const resolved = await filesByIds(requested.map((file) => file.fileID))
  const files = new Map(resolved.map((file) => [file.id, file]))
  const modIds = [...new Set(resolved.map((file) => file.modId).filter(Boolean))]
  let mods: CurseforgeRawMod[] = []
  try {
    mods = await modsByIds(modIds)
  } catch (error) {
    warnings.push(`No se pudo clasificar el contenido CurseForge: ${errorMessage(error)}`)
  }
  const modsById = new Map(mods.map((mod) => [mod.id, mod]))
  const pending: PendingDownload[] = []
  for (const requestedFile of requested) {
    const file = files.get(requestedFile.fileID)
    if (!file) {
      skipped.count++
      warnings.push(`Proyecto ${requestedFile.projectID}: el archivo ${requestedFile.fileID} ya no está disponible.`)
      continue
    }
    const mod = modsById.get(file.modId)
    const classKind = mod?.classId
      ? Object.entries(CF_CLASS_IDS).find(([, value]) => value === mod.classId)?.[0]
      : undefined
    const kind: ContentKind | null = (classKind as ContentKind | undefined) ?? null
    const destination = destinationForCurseforgeKind(kind, gameDir, file.fileName)
    if (!destination) {
      skipped.count++
      warnings.push(`${file.fileName}: tipo de contenido no instalable desde un modpack.`)
      continue
    }
    let url: string | null = null
    try {
      url = await resolveDownload(file.modId, file.id, file.downloadUrl)
    } catch (error) {
      warnings.push(`${file.fileName}: ${errorMessage(error)}`)
    }
    pending.push({
      title: file.displayName || file.fileName,
      url,
      destination,
      sha1: file.hashes?.find((hash) => hash.algo === 1)?.value,
      sha512: file.hashes?.find((hash) => hash.algo === 2)?.value,
      size: file.fileLength,
      required: requestedFile.required !== false,
      modMeta: mod && (kind === 'mod' || (!kind && /\.jar$/i.test(file.fileName))) ? {
        provider: 'curseforge',
        projectId: String(mod.id),
        versionId: String(file.id),
        title: mod.name,
        iconUrl: mod.logo?.thumbnailUrl ?? mod.logo?.url ?? undefined,
        downloads: Number(mod.downloadCount ?? 0)
      } : undefined
    })
  }
  return pending
}

export async function readModpackInfo(archivePath: string): Promise<ModpackInfo> {
  const work = join(
    modpacksCacheRoot(settingsService.getDataRoot()),
    `inspect-${randomUUID()}`
  )
  try {
    await extractArchive(archivePath, work)
    const info = await detectPackInfo(work)
    return info
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => undefined)
  }
}

async function detectPackInfo(workDir: string): Promise<ModpackInfo> {
  const mrIndexPath = join(workDir, 'modrinth.index.json')
  if (await pathExists(mrIndexPath)) {
    const index = await readJson<MrpackIndex | null>(mrIndexPath, null)
    if (!index || index.game !== 'minecraft') {
      throw new AppError('MODPACK_INVALID', 'El archivo .mrpack no contiene un índice válido de Modrinth.')
    }
    const deps = parseMrpackDependencies(index.dependencies)
    return {
      format: 'mrpack',
      name: index.name || 'Modpack',
      version: index.versionId || '1.0.0',
      minecraftVersion: deps.minecraftVersion,
      loader: deps.loader,
      loaderVersion: deps.loaderVersion,
      summary: index.summary
    }
  }
  const cfPath = join(workDir, 'manifest.json')
  if (await pathExists(cfPath)) {
    const manifest = await readJson<CurseforgeManifest | null>(cfPath, null)
    if (!manifest || !/minecraftModpack/i.test(manifest.manifestType ?? '')) {
      throw new AppError('MODPACK_INVALID', 'El ZIP no contiene un manifiesto de modpack de CurseForge válido.')
    }
    if (!manifest.minecraft?.version) {
      throw new AppError('MODPACK_INVALID', 'El modpack de CurseForge no indica la versión de Minecraft.')
    }
    const loader = parseCurseforgeLoader(manifest.minecraft.modLoaders)
    return {
      format: 'curseforge',
      name: manifest.name || 'Modpack',
      version: manifest.version || '1.0.0',
      minecraftVersion: manifest.minecraft.version,
      loader: loader.loader,
      loaderVersion: loader.loaderVersion
    }
  }
  throw new AppError(
    'MODPACK_UNSUPPORTED',
    'El archivo no es un modpack de Modrinth (.mrpack) ni de CurseForge (.zip con manifest.json).'
  )
}

export async function installModpackArchive(options: InstallModpackOptions): Promise<ModpackInstallResult> {
  const report = (progress: ModpackProgress): void => options.onProgress?.(progress)
  const dataRoot = settingsService.getDataRoot()
  const workDir = join(modpacksCacheRoot(dataRoot), `install-${Date.now()}-${randomUUID().slice(0, 8)}`)
  let profileId: string | null = null
  const warnings: string[] = []
  const skipped = { count: 0 }
  try {
    report({ stage: 'extracting', ratio: 0, indeterminate: true })
    await extractArchive(options.archivePath, workDir)
    const info = await detectPackInfo(workDir)
    report({ stage: 'creating', ratio: 0.05 })

    const name = await uniqueProfileName(options.name.trim() || info.name)
    const profile = await profileService.create({
      name,
      edition: 'java',
      java: {
        versionId: info.minecraftVersion,
        loader: info.loader,
        loaderVersion: info.loaderVersion,
        memoryMb: options.memoryMb,
        jvmArgs: settingsService.get().java.defaultJvmArgs
      }
    })
    profileId = profile.id
    const gameDir = profileGameDir(dataRoot, profile.id)
    await ensureDir(gameDir)
    const batchId = `modpack-${profile.id}`
    const batchTitle = `Modpack: ${name}`
    let downloaded = 0

    if (info.format === 'mrpack') {
      const index = await readJson<MrpackIndex | null>(join(workDir, 'modrinth.index.json'), null)
      if (!index?.files) throw new AppError('MODPACK_INVALID', 'El índice del modpack está vacío.')
      const pending: PendingDownload[] = []
      for (const file of index.files) {
        const client = file.env?.client ?? 'required'
        if (client === 'unsupported') {
          skipped.count++
          continue
        }
        let destination: string
        try {
          destination = safeJoin(gameDir, file.path)
        } catch {
          skipped.count++
          warnings.push(`Ruta insegura ignorada: ${file.path}`)
          continue
        }
        pending.push({
          title: file.path.split('/').pop() ?? file.path,
          url: mrpackDownloadUrl(file),
          destination,
          sha1: file.hashes?.sha1,
          sha512: file.hashes?.sha512,
          size: file.fileSize,
          required: client === 'required'
        })
      }
      report({ stage: 'downloading', ratio: 0.08, detail: `0/${pending.length}` })
      downloaded = await enqueueAll(
        pending,
        batchId,
        batchTitle,
        options.iconUrl,
        (progress) =>
          report({
            ...progress,
            ratio: 0.08 + Math.min(0.82, progress.ratio * 0.82)
          }),
        warnings,
        skipped
      )
      report({ stage: 'overrides', ratio: 0.92 })
      await copyOverrides(join(workDir, 'overrides'), gameDir)
      await copyOverrides(join(workDir, 'client-overrides'), gameDir)
    } else {
      const manifest = await readJson<CurseforgeManifest | null>(join(workDir, 'manifest.json'), null)
      if (!manifest) throw new AppError('MODPACK_INVALID', 'No se pudo leer el manifiesto de CurseForge.')
      report({ stage: 'resolving', ratio: 0.08, indeterminate: true })
      const pending = await resolveCurseforgeEntries(manifest, gameDir, warnings, skipped)
      report({ stage: 'downloading', ratio: 0.12, detail: `0/${pending.length}` })
      downloaded = await enqueueAll(
        pending,
        batchId,
        batchTitle,
        options.iconUrl,
        (progress) =>
          report({
            ...progress,
            ratio: 0.12 + Math.min(0.78, progress.ratio * 0.78)
          }),
        warnings,
        skipped
      )
      report({ stage: 'overrides', ratio: 0.92 })
      const overridesFolder = manifest.overrides || 'overrides'
      await copyOverrides(join(workDir, overridesFolder), gameDir)
      const indexPath = join(gameDir, 'mods', '.pleton-index.json')
      const index = await readJson<Record<string, InstalledModMeta>>(indexPath, {})
      let hasModMetadata = false
      for (const file of pending) {
        if (!file.modMeta || !(await pathExists(file.destination))) continue
        index[basename(file.destination)] = file.modMeta
        hasModMetadata = true
      }
      if (hasModMetadata) await writeJsonAtomic(indexPath, index)
    }

    const fileCount = downloaded
    await profileService.queueAutomaticIconForProfile(profile.id)
    report({ stage: 'done', ratio: 1 })
    log.info('Modpack installed', {
      profile: profileId,
      name,
      format: info.format,
      version: info.minecraftVersion,
      loader: info.loader,
      downloaded,
      skipped: skipped.count,
      warnings: warnings.length
    })
    return {
      profileId: profile.id,
      profileName: profile.name,
      fileCount,
      skipped: skipped.count,
      warnings
    }
  } catch (error) {
    if (profileId) {
      await profileService.remove(profileId).catch(() => undefined)
    }
    if (error instanceof AppError) throw error
    throw new AppError('MODPACK_INSTALL_FAILED', `No se pudo instalar el modpack: ${errorMessage(error)}`)
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined)
  }
}


