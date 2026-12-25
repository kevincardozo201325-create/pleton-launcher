/* Installed Java mods: JAR metadata parsing, enable/disable, dependency checks. */
import { randomUUID } from 'crypto'
import { copyFile, readdir, rename, rm, stat } from 'fs/promises'
import { join } from 'path'
import { strFromU8, unzipSync } from 'fflate'
import type {
  InstalledMod,
  InstalledModMeta,
  LoaderKind,
  ModsOverview,
  ProviderId,
  Profile
} from '../../shared/types'
import { ensureDir, pathExists, readJson, safeFileName, slugify, writeJsonAtomic } from '../util/fs'
import { AppError, errorMessage } from '../util/errors'
import { log } from '../util/logger'
import { profileGameDir } from '../paths'
import { settingsService } from './settings'
import { profileService } from './profiles'
import { readModJarContents } from './modJarIcons'

const SIDECAR_FILE = '.pleton-index.json'

const BUILTIN_DEPENDENCIES = new Set([
  'minecraft',
  'java',
  'fabricloader',
  'fabric-loader',
  'fabric_loader',
  'quilt_loader',
  'quiltloader',
  'forge',
  'neoforge',
  'minecraftforge',
  'javafml',
  'lowcodefml'
])

export interface ParsedDependency {
  id: string
  mandatory: boolean
}

export interface ParsedJarMetadata {
  name: string
  modId: string | null
  version: string | null
  authors: string[]
  description: string
  loaderHint: InstalledMod['loaderHint']
  dependencies: ParsedDependency[]
  breaks: string[]
  iconPath?: string | null
  provides?: string[]
  nestedModIds?: string[]
}

interface SidecarEntry extends InstalledModMeta {
  fileName?: string
  recordedAt?: number
}

type SidecarFile = Record<string, SidecarEntry>

type JarDetails = { metadata: ParsedJarMetadata; iconDataUrl: string | null; nestedIds?: string[] }
const jarDetailsCache = new Map<string, { signature: string; details: JarDetails; bytes: number }>()
const MAX_JAR_CACHE_BYTES = 48 * 1024 * 1024
let jarCacheBytes = 0

async function cachedJarDetails(path: string, fileName: string, signature: string): Promise<JarDetails> {
  const cached = jarDetailsCache.get(path)
  if (cached) {
    jarDetailsCache.delete(path)
    jarCacheBytes -= cached.bytes
    if (cached.signature === signature) {
      jarDetailsCache.set(path, cached)
      jarCacheBytes += cached.bytes
      return cached.details
    }
  }
  const details: JarDetails = await readModJarContents(path, (files) => parseMetadataFiles(fileName, files))
  if (details.nestedIds?.length) details.metadata.nestedModIds = details.nestedIds
  const bytes = (details.iconDataUrl?.length ?? 0) * 2 + 2048
  const previous = jarDetailsCache.get(path)
  if (previous) jarCacheBytes -= previous.bytes
  jarDetailsCache.set(path, { signature, details, bytes })
  jarCacheBytes += bytes
  while (jarCacheBytes > MAX_JAR_CACHE_BYTES || jarDetailsCache.size > 1024) {
    const oldest = jarDetailsCache.entries().next().value
    if (!oldest) break
    jarDetailsCache.delete(oldest[0])
    jarCacheBytes -= oldest[1].bytes
  }
  return details
}

interface TomlTable {
  name: string
  values: Record<string, string>
}

function parseSimpleToml(text: string): TomlTable[] {
  const tables: TomlTable[] = []
  let current: TomlTable | null = null
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  for (let index = 0; index < lines.length; index++) {
    const raw = lines[index]
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const tableMatch = /^\[\[(.+)\]\]$/.exec(line)
    if (tableMatch) {
      current = { name: tableMatch[1].trim(), values: {} }
      tables.push(current)
      continue
    }
    if (/^\[.+\]$/.test(line)) {
      current = { name: line.slice(1, -1).trim(), values: {} }
      tables.push(current)
      continue
    }
    if (!current) continue
    const equals = line.indexOf('=')
    if (equals <= 0) continue
    const key = line.slice(0, equals).trim()
    let value = line.slice(equals + 1).trim()
    if (value.startsWith("'''") || value.startsWith('"""')) {
      const quote = value.slice(0, 3)
      let collected = value.slice(3)
      if (collected.endsWith(quote)) {
        collected = collected.slice(0, -3)
      } else {
        for (let cursor = index + 1; cursor < lines.length; cursor++) {
          const next = lines[cursor]
          if (next.trim().endsWith(quote)) {
            collected += `\n${next.trim().slice(0, -3)}`
            index = cursor
            break
          }
          collected += `\n${next}`
        }
      }
      value = collected
    } else if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1)
    } else {
      const comment = value.indexOf(' #')
      if (comment >= 0) value = value.slice(0, comment).trim()
    }
    current.values[key] = value.replace(/\\n/g, '\n')
  }
  return tables
}

function safeJson<T>(data: Uint8Array | undefined): T | null {
  if (!data) return null
  try {
    return JSON.parse(strFromU8(data)) as T
  } catch {
    return null
  }
}

function listAuthors(value: unknown): string[] {
  if (!value) return []
  if (Array.isArray(value)) {
    return value
      .map((entry) => {
        if (typeof entry === 'string') return entry
        if (entry && typeof entry === 'object' && 'name' in entry) return String((entry as { name?: unknown }).name ?? '')
        return ''
      })
      .filter(Boolean)
  }
  if (typeof value === 'string') return value.split(',').map((entry) => entry.trim()).filter(Boolean)
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(([name, role]) => (typeof role === 'string' && role && role !== 'author' ? `${name} (${role})` : name))
      .filter(Boolean)
  }
  return []
}

interface FabricModJson {
  id?: string
  provides?: unknown
  name?: string
  version?: string
  description?: string
  authors?: unknown
  contributors?: unknown
  depends?: Record<string, string>
  breaks?: Record<string, string>
  icon?: string | Record<string, string>
}

interface QuiltModJson {
  quilt_loader?: {
    id?: string
    version?: string
    metadata?: { name?: string; description?: string; contributors?: unknown; icon?: string | Record<string, string> }
    depends?: Array<{ id?: string; optional?: boolean }>
    breaks?: Array<{ id?: string }>
  }
}

interface ForgeMcModInfo {
  modid?: string
  name?: string
  version?: string
  description?: string
  authorList?: string[]
  authors?: string[]
  logoFile?: string
}

function declaredIcon(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() || null
  if (!value || typeof value !== 'object') return null
  const sizes = Object.entries(value as Record<string, unknown>)
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && !!entry[1].trim())
    .sort(([a], [b]) => (Number(b) || 0) - (Number(a) || 0))
  return sizes[0]?.[1]?.trim() ?? null
}

function parseFabric(entry: FabricModJson): ParsedJarMetadata {
  const depends = entry.depends ?? {}
  return {
    name: String(entry.name ?? entry.id ?? 'Mod'),
    modId: entry.id ? String(entry.id) : null,
    version: entry.version ? String(entry.version) : null,
    authors: listAuthors(entry.authors ?? entry.contributors),
    description: String(entry.description ?? ''),
    loaderHint: 'fabric',
    dependencies: Object.keys(depends)
      .filter((id) => id && !BUILTIN_DEPENDENCIES.has(id.toLowerCase()))
      .map((id) => ({ id, mandatory: true })),
    breaks: Object.keys(entry.breaks ?? {}).filter(Boolean),
    provides: Array.isArray(entry.provides) ? entry.provides.map(String).filter(Boolean) : []
  }
}

function parseQuilt(entry: QuiltModJson): ParsedJarMetadata {
  const loader = entry.quilt_loader ?? {}
  const metadata = loader.metadata ?? {}
  const depends = loader.depends ?? []
  return {
    name: String(metadata.name ?? loader.id ?? 'Mod'),
    modId: loader.id ? String(loader.id) : null,
    version: loader.version ? String(loader.version) : null,
    authors: listAuthors(metadata.contributors),
    description: String(metadata.description ?? ''),
    loaderHint: 'quilt',
    dependencies: depends
      .filter((dependency) => dependency?.id && !BUILTIN_DEPENDENCIES.has(String(dependency.id).toLowerCase()))
      .map((dependency) => ({ id: String(dependency.id), mandatory: dependency.optional !== true })),
    breaks: (loader.breaks ?? []).map((entry) => String(entry?.id ?? '')).filter(Boolean)
  }
}

function parseForgeToml(text: string, loaderHint: 'forge' | 'neoforge'): ParsedJarMetadata {
  const tables = parseSimpleToml(text)
  const modTables = tables.filter((table) => /^mods(\.|$)/i.test(table.name))
  const first = modTables[0]?.values ?? {}
  const dependencies: ParsedDependency[] = []
  const breaks: string[] = []
  for (const table of tables) {
    if (!/^dependencies\./i.test(table.name)) continue
    const id = String(table.values.modId ?? '').trim()
    if (!id) continue
    const mandatory = String(table.values.mandatory ?? 'true').toLowerCase() !== 'false'
    const type = String(table.values.type ?? '').toLowerCase()
    if (type === 'incompatible' || type === 'discouraged') {
      breaks.push(id)
      continue
    }
    if (!BUILTIN_DEPENDENCIES.has(id.toLowerCase())) {
      dependencies.push({ id, mandatory: mandatory && type !== 'optional' })
    }
  }
  return {
    name: String(first.displayName ?? first.modId ?? 'Mod'),
    modId: first.modId ? String(first.modId) : null,
    version: first.version ? String(first.version) : null,
    authors: listAuthors(first.authors ?? first.authorList),
    description: String(first.description ?? ''),
    loaderHint,
    dependencies,
    breaks
  }
}

function parseMcmodInfo(entries: ForgeMcModInfo[]): ParsedJarMetadata {
  const first = entries[0] ?? {}
  return {
    name: String(first.name ?? first.modid ?? 'Mod'),
    modId: first.modid ? String(first.modid) : null,
    version: first.version ? String(first.version) : null,
    authors: first.authorList ?? first.authors ?? [],
    description: String(first.description ?? ''),
    loaderHint: 'forge',
    dependencies: [],
    breaks: []
  }
}

export function fallbackFromFileName(fileName: string): { name: string; version: string | null } {
  const base = fileName.replace(/\.jar(\.disabled)?$/i, '')
  const withoutLoader = base.replace(/[-_](fabric|forge|neoforge|quilt)([-_]?\d.*)?$/i, '')
  const versionMatch = /[-_]v?(\d+(?:\.\d+)+[A-Za-z0-9+._-]*)$/.exec(withoutLoader)
  if (versionMatch && versionMatch.index > 1) {
    return {
      name: withoutLoader.slice(0, versionMatch.index).replace(/[-_]+$/g, '').replace(/[-_]/g, ' '),
      version: versionMatch[1]
    }
  }
  return { name: withoutLoader.replace(/[-_]/g, ' '), version: null }
}

export async function parseJarMetadata(fileName: string, data: Uint8Array): Promise<ParsedJarMetadata> {
  let files: Record<string, Uint8Array> = {}
  try {
    files = unzipSync(data, {
      filter: (file) =>
        file.name === 'fabric.mod.json' ||
        file.name === 'quilt.mod.json' ||
        file.name === 'META-INF/mods.toml' ||
        file.name === 'META-INF/neoforge.mods.toml' ||
        file.name === 'mcmod.info' ||
        file.name === 'META-INF/MANIFEST.MF'
    })
  } catch {
    const fallback = fallbackFromFileName(fileName)
    return {
      name: fallback.name,
      modId: null,
      version: fallback.version,
      authors: [],
      description: '',
      loaderHint: 'unknown',
      dependencies: [],
      breaks: []
    }
  }
  return parseMetadataFiles(fileName, files)
}

function parseMetadataFiles(fileName: string, files: Record<string, Uint8Array>): ParsedJarMetadata {
  if (files['fabric.mod.json']) {
    const parsed = safeJson<FabricModJson>(files['fabric.mod.json'])
    if (parsed) return { ...parseFabric(parsed), iconPath: declaredIcon(parsed.icon) }
  }
  if (files['quilt.mod.json']) {
    const parsed = safeJson<QuiltModJson>(files['quilt.mod.json'])
    if (parsed?.quilt_loader) return { ...parseQuilt(parsed), iconPath: declaredIcon(parsed.quilt_loader.metadata?.icon) }
  }
  if (files['META-INF/neoforge.mods.toml']) {
    const text = strFromU8(files['META-INF/neoforge.mods.toml'])
    return { ...parseForgeToml(text, 'neoforge'), iconPath: /^\s*logoFile\s*=\s*["']([^"']+)["']/im.exec(text)?.[1] ?? null }
  }
  if (files['META-INF/mods.toml']) {
    const text = strFromU8(files['META-INF/mods.toml'])
    return { ...parseForgeToml(text, 'forge'), iconPath: /^\s*logoFile\s*=\s*["']([^"']+)["']/im.exec(text)?.[1] ?? null }
  }
  if (files['mcmod.info']) {
    const parsed = safeJson<ForgeMcModInfo[] | { modList?: ForgeMcModInfo[] }>(files['mcmod.info'])
    if (Array.isArray(parsed)) return { ...parseMcmodInfo(parsed), iconPath: parsed[0]?.logoFile ?? null }
    if (parsed && Array.isArray(parsed.modList)) return { ...parseMcmodInfo(parsed.modList), iconPath: parsed.modList[0]?.logoFile ?? null }
  }
  const fallback = fallbackFromFileName(fileName)
  let manifestName = ''
  let manifestVersion = ''
  if (files['META-INF/MANIFEST.MF']) {
    const manifest = strFromU8(files['META-INF/MANIFEST.MF']).replace(/\r?\n /g, '')
    manifestName = /Implementation-Title:\s*(.+)/i.exec(manifest)?.[1]?.trim() ?? ''
    manifestVersion = /Implementation-Version:\s*(.+)/i.exec(manifest)?.[1]?.trim() ?? ''
  }
  return {
    name: manifestName || fallback.name,
    modId: null,
    version: manifestVersion || fallback.version,
    authors: [],
    description: '',
    loaderHint: 'unknown',
    dependencies: [],
    breaks: []
  }
}

function sidecarPath(modsPath: string): string {
  return join(modsPath, SIDECAR_FILE)
}

async function readSidecar(modsPath: string): Promise<SidecarFile> {
  const raw = await readJson<SidecarFile>(sidecarPath(modsPath), {})
  return raw && typeof raw === 'object' ? raw : {}
}

async function writeSidecar(modsPath: string, sidecar: SidecarFile): Promise<void> {
  await writeJsonAtomic(sidecarPath(modsPath), sidecar)
}

async function modsDirectory(profile: Profile): Promise<string> {
  const dir = join(profileGameDir(settingsService.getDataRoot(), profile.id), 'mods')
  await ensureDir(dir)
  return dir
}

function compatibilityProblem(loader: LoaderKind, hint: InstalledMod['loaderHint']): string | null {
  if (hint === 'unknown' || loader === 'vanilla') return null
  if (hint === loader) return null
  if (loader === 'quilt' && hint === 'fabric') return null
  if (loader === 'forge' && hint === 'neoforge') return 'Este mod es para NeoForge; este perfil usa Forge.'
  if (loader === 'neoforge' && hint === 'forge') return 'Este mod es para Forge; este perfil usa NeoForge.'
  return `Este mod es para ${hint}; este perfil usa ${loader}.`
}

function fabricApiSatisfied(dependencyId: string, installedIds: Set<string>): boolean {
  if (dependencyId === 'fabric-api') return installedIds.has('fabric-api')
  if (/^fabric-api-.+$/i.test(dependencyId)) return installedIds.has('fabric-api')
  return false
}

function dependencySatisfied(
  id: string,
  installedIds: Set<string>,
  installedProjectIds: Set<string>,
  installedTitleSlugs: Set<string>,
  projectId?: string,
  title?: string
): boolean {
  if (BUILTIN_DEPENDENCIES.has(id.toLowerCase())) return true
  if (installedIds.has(id)) return true
  if (fabricApiSatisfied(id, installedIds)) return true
  if (projectId && installedProjectIds.has(projectId)) return true
  if (title && installedTitleSlugs.has(slugify(title))) return true
  return false
}

export class ModsService {
  async overview(profileId: string): Promise<ModsOverview> {
    const profile = await profileService.get(profileId)
    if (profile.edition !== 'java' || !profile.java) {
      throw new AppError('NOT_JAVA_PROFILE', 'Los mods solo están disponibles para perfiles de Java Edition.')
    }
    const modsPath = await modsDirectory(profile)
    const sidecar = await readSidecar(modsPath)
    let fileNames: string[] = []
    try {
      fileNames = (await readdir(modsPath, { withFileTypes: true }))
        .filter((entry) => entry.isFile() && /\.jar(\.disabled)?$/i.test(entry.name) && !entry.name.startsWith('.'))
        .map((entry) => entry.name)
    } catch {
      fileNames = []
    }
    const mods: InstalledMod[] = []
    const breaksByFile = new Map<string, string[]>()
    const parsedById = new Map<string, { name: string; minecraftId: string | null }>()
    const installedIds = new Set<string>()
    const installedProjectIds = new Set<string>()
    const installedTitleSlugs = new Set<string>()

    for (const fileName of fileNames) {
      const fullPath = join(modsPath, fileName)
      const info = await stat(fullPath).catch(() => null)
      if (!info?.isFile()) continue
      let parsed: ParsedJarMetadata = {
        ...fallbackFromFileName(fileName),
        modId: null,
        authors: [],
        description: '',
        loaderHint: 'unknown',
        dependencies: [],
        breaks: []
      }
      let iconDataUrl: string | null = null
      try {
        const details = await cachedJarDetails(fullPath, fileName, `${info.size}:${info.mtimeMs}`)
        parsed = details.metadata
        iconDataUrl = details.iconDataUrl
      } catch (error) {
        log.warn('Could not read mod metadata', { fileName, error: errorMessage(error) })
      }
      const entry = sidecar[fileName]
      breaksByFile.set(fileName, parsed.breaks)
      const enabled = !/\.disabled$/i.test(fileName)
      const meta = entry
        ? {
            provider: entry.provider,
            projectId: entry.projectId,
            versionId: entry.versionId,
            title: entry.title,
            versionNumber: entry.versionNumber,
            iconUrl: entry.iconUrl,
            requiredDependencies: entry.requiredDependencies,
            incompatible: entry.incompatible
          }
        : null
      const mod: InstalledMod = {
        fileName,
        enabled,
        sizeBytes: info.size,
        modifiedAt: info.mtimeMs,
        name: entry?.title ?? parsed.name,
        iconDataUrl,
        modId: parsed.modId,
        version: entry?.versionNumber ?? parsed.version,
        authors: parsed.authors,
        description: parsed.description,
        loaderHint: parsed.loaderHint,
        incompatibility: enabled ? compatibilityProblem(profile.java.loader, parsed.loaderHint) : null,
        dependencies: parsed.dependencies.map((dependency) => ({
          id: dependency.id,
          mandatory: dependency.mandatory,
          installed: dependencySatisfied(
            dependency.id,
            installedIds,
            installedProjectIds,
            installedTitleSlugs
          )
        })),
        meta
      }
      mods.push(mod)
      if (enabled) {
        if (parsed.modId) {
          installedIds.add(parsed.modId)
          parsedById.set(parsed.modId, { name: mod.name, minecraftId: parsed.modId })
        }
        for (const provided of parsed.provides ?? []) installedIds.add(provided)
        for (const nested of parsed.nestedModIds ?? []) installedIds.add(nested)
        if (entry?.projectId) installedProjectIds.add(entry.projectId)
        installedTitleSlugs.add(slugify(mod.name))
      }
    }

    // Re-evaluate dependencies now that every installed mod is known.
    const missingDependencies: ModsOverview['missingDependencies'] = []
    const seenMissing = new Set<string>()
    for (const mod of mods) {
      if (!mod.enabled) continue
      for (const dependency of mod.dependencies) {
        const satisfied = dependencySatisfied(
          dependency.id,
          installedIds,
          installedProjectIds,
          installedTitleSlugs
        )
        dependency.installed = satisfied
        if (!satisfied && dependency.mandatory) {
          const key = `${mod.fileName}:${dependency.id}`
          if (seenMissing.has(key)) continue
          seenMissing.add(key)
          missingDependencies.push({ modName: mod.name, dependencyId: dependency.id, mandatory: true })
        }
      }
      const entry = sidecar[mod.fileName]
      for (const requirement of entry?.requiredDependencies ?? []) {
        if (!requirement.projectId && !requirement.title) continue
        const dependencyId = requirement.title ?? `curseforge:${requirement.projectId}`
        const satisfied = dependencySatisfied(
          slugify(requirement.title ?? ''),
          installedIds,
          installedProjectIds,
          installedTitleSlugs,
          requirement.projectId,
          requirement.title
        )
        if (!satisfied) {
          const key = `${mod.fileName}:project:${requirement.projectId ?? requirement.title}`
          if (seenMissing.has(key)) continue
          seenMissing.add(key)
          missingDependencies.push({ modName: mod.name, dependencyId, mandatory: true })
        }
      }
    }

    const incompatibilities: ModsOverview['incompatibilities'] = []
    const seenPairs = new Set<string>()
    const addIncompatibility = (a: string, b: string, reason: string): void => {
      if (a === b) return
      const key = [a, b].sort().join('|')
      if (seenPairs.has(key)) return
      seenPairs.add(key)
      incompatibilities.push({ a, b, reason })
    }
    for (const mod of mods) {
      if (!mod.enabled) continue
      for (const target of breaksByFile.get(mod.fileName) ?? []) {
        const installed = parsedById.get(target)
        if (installed) addIncompatibility(mod.name, installed.name, 'Declarado incompatible por el autor del mod.')
      }
      for (const target of sidecar[mod.fileName]?.incompatible ?? []) {
        const installed = mods.find(
          (candidate) =>
            candidate.enabled &&
            ((target.projectId && sidecar[candidate.fileName]?.projectId === target.projectId) ||
              (target.title && slugify(candidate.name) === slugify(target.title)))
        )
        if (installed) addIncompatibility(mod.name, installed.name, 'Declarado incompatible por el autor del mod.')
      }
    }

    return {
      mods,
      missingDependencies,
      incompatibilities,
      modsPath,
      loader: profile.java.loader
    }
  }

  async toggle(profileId: string, fileName: string, enabled: boolean): Promise<ModsOverview> {
    const profile = await profileService.get(profileId)
    if (profile.edition !== 'java') throw new AppError('NOT_JAVA_PROFILE', 'Perfil no compatible.')
    const modsPath = await modsDirectory(profile)
    const safeName = safeFileName(fileName)
    if (safeName !== fileName) throw new AppError('INVALID_MOD', 'Nombre de mod inválido.')
    const currentPath = join(modsPath, fileName)
    if (!(await pathExists(currentPath))) throw new AppError('MOD_NOT_FOUND', 'El mod ya no existe en la carpeta mods.')
    const isDisabled = /\.disabled$/i.test(fileName)
    if (enabled === !isDisabled) return this.overview(profileId)
    const targetName = enabled ? fileName.replace(/\.disabled$/i, '') : `${fileName}.disabled`
    const targetPath = join(modsPath, targetName)
    if (await pathExists(targetPath)) {
      throw new AppError('MOD_CONFLICT', 'Ya existe un archivo con ese nombre.')
    }
    await rename(currentPath, targetPath)
    const sidecar = await readSidecar(modsPath)
    if (sidecar[fileName]) {
      sidecar[targetName] = sidecar[fileName]
      delete sidecar[fileName]
      await writeSidecar(modsPath, sidecar)
    }
    await profileService.queueAutomaticIconForProfile(profileId)
    return this.overview(profileId)
  }

  async delete(profileId: string, fileName: string): Promise<ModsOverview> {
    const profile = await profileService.get(profileId)
    if (profile.edition !== 'java') throw new AppError('NOT_JAVA_PROFILE', 'Perfil no compatible.')
    const modsPath = await modsDirectory(profile)
    const safeName = safeFileName(fileName)
    if (safeName !== fileName) throw new AppError('INVALID_MOD', 'Nombre de mod inválido.')
    await rm(join(modsPath, fileName), { force: true })
    const sidecar = await readSidecar(modsPath)
    if (sidecar[fileName]) {
      delete sidecar[fileName]
      await writeSidecar(modsPath, sidecar)
    }
    await profileService.queueAutomaticIconForProfile(profileId)
    return this.overview(profileId)
  }

  async importFiles(profileId: string, paths: string[]): Promise<ModsOverview> {
    const profile = await profileService.get(profileId)
    if (profile.edition !== 'java') throw new AppError('NOT_JAVA_PROFILE', 'Los mods solo están disponibles para perfiles de Java Edition.')
    const modsPath = await modsDirectory(profile)
    for (const path of paths) {
      if (!/\.jar$/i.test(path)) continue
      const name = safeFileName(path)
      const destination = join(modsPath, name)
      if (await pathExists(destination)) {
        const stem = name.replace(/\.jar$/i, '')
        const unique = `${stem}-${randomUUID().slice(0, 6)}.jar`
        await copyFile(path, join(modsPath, unique))
      } else {
        await copyFile(path, destination)
      }
    }
    await profileService.queueAutomaticIconForProfile(profileId)
    return this.overview(profileId)
  }

  async recordInstalled(profileId: string, fileName: string, meta: InstalledModMeta): Promise<void> {
    const profile = await profileService.get(profileId)
    if (profile.edition !== 'java') return
    const modsPath = await modsDirectory(profile)
    const sidecar = await readSidecar(modsPath)
    sidecar[fileName] = {
      ...sidecar[fileName],
      ...meta,
      fileName,
      recordedAt: Date.now()
    }
    await writeSidecar(modsPath, sidecar)
    await profileService.queueAutomaticIconForProfile(profileId)
  }

  async removeRecord(profileId: string, fileName: string): Promise<void> {
    const profile = await profileService.get(profileId)
    if (profile.edition !== 'java') return
    const modsPath = await modsDirectory(profile)
    const sidecar = await readSidecar(modsPath)
    if (!sidecar[fileName]) return
    delete sidecar[fileName]
    await writeSidecar(modsPath, sidecar)
    await profileService.queueAutomaticIconForProfile(profileId)
  }

  async dependencySource(
    profileId: string,
    dependencyId: string
  ): Promise<{ provider: ProviderId; projectId?: string; versionId?: string; title?: string } | null> {
    const profile = await profileService.get(profileId)
    if (profile.edition !== 'java') return null
    const modsPath = await modsDirectory(profile)
    const sidecar = await readSidecar(modsPath)
    for (const entry of Object.values(sidecar)) {
      for (const requirement of entry.requiredDependencies ?? []) {
        if (
          (requirement.title && requirement.title.toLowerCase() === dependencyId.toLowerCase()) ||
          (requirement.projectId &&
            [`curseforge:${requirement.projectId}`, `${requirement.provider}:${requirement.projectId}`].includes(
              dependencyId
            ))
        ) {
          return {
            provider: requirement.provider,
            projectId: requirement.projectId,
            versionId: requirement.versionId,
            title: requirement.title
          }
        }
      }
    }
    return null
  }

  async installedProjectIds(profileId: string): Promise<Set<string>> {
    const overview = await this.overview(profileId)
    const ids = new Set<string>()
    for (const mod of overview.mods) {
      if (mod.enabled && mod.meta?.projectId) ids.add(`${mod.meta.provider}:${mod.meta.projectId}`)
    }
    return ids
  }

  async findInstalledModName(profileId: string, dependencyId: string): Promise<string | null> {
    const overview = await this.overview(profileId)
    const found = overview.mods.find(
      (mod) =>
        mod.enabled &&
        (mod.modId === dependencyId || slugify(mod.name) === slugify(dependencyId))
    )
    return found?.name ?? null
  }

  async profileModsPath(profileId: string): Promise<string> {
    const profile = await profileService.get(profileId)
    if (profile.edition !== 'java') throw new AppError('NOT_JAVA_PROFILE', 'Perfil no compatible.')
    return modsDirectory(profile)
  }
}

export const modsService = new ModsService()
