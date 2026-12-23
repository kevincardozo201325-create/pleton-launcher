import { randomUUID } from 'crypto'
import { cp, readFile, readdir, rm, stat } from 'fs/promises'
import { basename, join } from 'path'
import type {
  BedrockProfileData,
  DownloadItem,
  Edition,
  ImportedInstanceResult,
  InstalledContentEntry,
  InstanceContentOverview,
  JavaProfileData,
  Profile,
  ProfileCreateInput,
  ProfileInstallState,
  ProfileUpdateInput,
  Resolution
} from '../../shared/types'
import { DEFAULT_JVM_ARGS, MAX_MEMORY_MB, MIN_MEMORY_MB } from '../../shared/catalog'
import { downloadHistoryFilePath, instancesRoot, javaRoot, profileDir, profileFilePath, profileGameDir } from '../paths'
import { ensureDir, pathExists, readJson, safeJoin, writeFileAtomic, writeJsonAtomic } from '../util/fs'
import { AppError } from '../util/errors'
import { log } from '../util/logger'
import { settingsService } from './settings'
import { getJavaEnvironment } from './javaRuntime'
import { readJavaVersionJson } from './minecraftMeta'
import { queueAutomaticIcon, readAutomaticIcon } from './automaticInstanceIcon'
import { readPackInfo } from './packIcon'
import { lookupModrinthFileMetadata } from './packMetadata'
import { broadcast } from '../broadcast'
import { EVT } from '../../shared/ipc'

const MAX_ICON_BYTES = 2 * 1024 * 1024

function clampMemory(value: number | undefined, fallback: number): number {
  return Math.min(MAX_MEMORY_MB, Math.max(MIN_MEMORY_MB, Math.round(value ?? fallback)))
}

function sanitizeResolution(value: Partial<Resolution> | undefined, fallback: Resolution): Resolution {
  return {
    width: Math.min(7680, Math.max(320, Math.round(value?.width ?? fallback.width))),
    height: Math.min(4320, Math.max(240, Math.round(value?.height ?? fallback.height))),
    fullscreen: Boolean(value?.fullscreen ?? fallback.fullscreen)
  }
}

function sanitizeName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, ' ')
  if (trimmed.length < 1 || trimmed.length > 48) {
    throw new AppError('INVALID_PROFILE_NAME', 'Profile name must be between 1 and 48 characters.')
  }
  return trimmed
}

async function iconToDataUrl(profileDirPath: string, icon: string | null): Promise<string | null> {
  if (!icon) return null
  try {
    const file = join(profileDirPath, 'icon.png')
    const info = await stat(file)
    if (info.size > MAX_ICON_BYTES) return null
    const buffer = await readFile(file)
    return `data:image/png;base64,${buffer.toString('base64')}`
  } catch {
    return null
  }
}

export class ProfileService {
  private async readRaw(dataRoot: string, id: string): Promise<Profile | null> {
    const profile = await readJson<Profile | null>(profileFilePath(dataRoot, id), null)
    if (!profile || !profile.id || !profile.name) return null
    if (profile.edition !== 'java' && profile.edition !== 'bedrock') return null
    return profile
  }

  private async decorate(dataRoot: string, profile: Profile): Promise<Profile> {
    const customIcon = await iconToDataUrl(profileDir(dataRoot, profile.id), profile.icon)
    const automaticIcon = !customIcon && profile.edition === 'java'
      ? await readAutomaticIcon(dataRoot, profile.id)
      : null
    if (!customIcon && profile.edition === 'java') this.queueIcon(dataRoot, profile.id)
    return {
      ...profile,
      icon: customIcon ?? automaticIcon,
      iconSource: customIcon ? 'custom' : automaticIcon ? 'mod' : undefined,
      playCount: Number(profile.playCount ?? 0),
      playTimeMs: Number(profile.playTimeMs ?? 0),
      lastPlayedAt: profile.lastPlayedAt ?? null,
      updatedAt: profile.updatedAt ?? profile.createdAt
    }
  }

  private queueIcon(dataRoot: string, id: string): void {
    queueAutomaticIcon({
      root: dataRoot,
      id,
      allowCurseForge: settingsService.get().curseforge.enabled,
      onChanged: () => { void this.list().then((profiles) => broadcast(EVT.profiles, profiles)).catch(() => undefined) }
    })
  }

  async queueAutomaticIconForProfile(id: string): Promise<void> {
    const dataRoot = settingsService.getDataRoot()
    const profile = await this.readRaw(dataRoot, id)
    if (profile?.edition === 'java' && !profile.icon) this.queueIcon(dataRoot, id)
  }

  async list(): Promise<Profile[]> {
    const dataRoot = settingsService.getDataRoot()
    const root = instancesRoot(dataRoot)
    await ensureDir(root)
    let dirs: string[] = []
    try {
      dirs = (await readdir(root, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
    } catch {
      return []
    }
    const profiles: Profile[] = []
    for (const id of dirs) {
      const raw = await this.readRaw(dataRoot, id)
      if (raw) profiles.push(await this.decorate(dataRoot, raw))
    }
    return profiles.sort((a, b) => {
      if (a.edition !== b.edition) return a.edition === 'java' ? -1 : 1
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    })
  }

  async get(id: string): Promise<Profile> {
    const dataRoot = settingsService.getDataRoot()
    const profile = await this.readRaw(dataRoot, id)
    if (!profile) throw new AppError('PROFILE_NOT_FOUND', 'Profile not found.')
    return this.decorate(dataRoot, profile)
  }

  private async saveIcon(id: string, iconDataUrl?: string | null): Promise<string | null> {
    const dataRoot = settingsService.getDataRoot()
    const dir = profileDir(dataRoot, id)
    await ensureDir(dir)
    if (iconDataUrl === undefined) {
      const existing = await pathExists(join(dir, 'icon.png'))
      return existing ? 'icon.png' : null
    }
    if (iconDataUrl === null || iconDataUrl === '') {
      await rm(join(dir, 'icon.png'), { force: true })
      return null
    }
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(iconDataUrl)
    if (!match) throw new AppError('INVALID_ICON', 'Profile icon must be a PNG, JPEG or WebP image.')
    const buffer = Buffer.from(match[2], 'base64')
    if (buffer.length > MAX_ICON_BYTES) throw new AppError('ICON_TOO_LARGE', 'Profile icon must be smaller than 2 MB.')
    // Normalise to a .png filename; Electron's image decoder handles jpeg/webp content.
    await writeFileAtomic(join(dir, 'icon.png'), buffer)
    return 'icon.png'
  }

  async create(input: ProfileCreateInput): Promise<Profile> {
    const dataRoot = settingsService.getDataRoot()
    const settings = settingsService.get()
    const name = sanitizeName(input.name)
    if (input.edition === 'bedrock' && !settings.editions.bedrock) {
      throw new AppError('EDITION_DISABLED', 'Bedrock Edition is disabled in settings.')
    }
    if (input.edition === 'java' && !settings.editions.java) {
      throw new AppError('EDITION_DISABLED', 'Java Edition is disabled in settings.')
    }
    const id = randomUUID()
    const dir = profileDir(dataRoot, id)
    await ensureDir(profileGameDir(dataRoot, id))
    const now = new Date().toISOString()
    let java: JavaProfileData | undefined
    if (input.edition === 'java') {
      if (!input.java?.versionId) throw new AppError('VERSION_REQUIRED', 'Choose a Minecraft version for this profile.')
      if (!/^[A-Za-z0-9._+-]{1,64}$/.test(input.java.versionId)) {
        throw new AppError('INVALID_VERSION', 'Invalid Minecraft version id.')
      }
      java = {
        versionId: input.java.versionId,
        loader: input.java.loader ?? 'vanilla',
        loaderVersion: input.java.loaderVersion,
        memoryMb: clampMemory(input.java.memoryMb, settings.java.defaultMemoryMb),
        jvmArgs: input.java.jvmArgs ?? settings.java.defaultJvmArgs ?? DEFAULT_JVM_ARGS,
        resolution: sanitizeResolution(input.java.resolution, settings.java.resolution),
        javaPath: input.java.javaPath || undefined
      }
      if (java.loader === 'vanilla') delete java.loaderVersion
      if (!java.loaderVersion) delete java.resolvedVersionId
    }
    const icon = await this.saveIcon(id, input.iconDataUrl ?? null)
    const profile: Profile = {
      id,
      name,
      edition: input.edition,
      icon,
      createdAt: now,
      updatedAt: now,
      lastPlayedAt: null,
      playCount: 0,
      playTimeMs: 0,
      ...(java ? { java } : { bedrock: {} })
    }
    await writeJsonAtomic(profileFilePath(dataRoot, id), profile)
    if (!settings.defaultProfileId) await settingsService.setDefaultProfile(profile.id)
    log.info('Profile created', { id, edition: profile.edition })
    return this.decorate(dataRoot, profile)
  }

  async update(id: string, patch: ProfileUpdateInput): Promise<Profile> {
    const dataRoot = settingsService.getDataRoot()
    const profile = await this.readRaw(dataRoot, id)
    if (!profile) throw new AppError('PROFILE_NOT_FOUND', 'Profile not found.')
    if (patch.name !== undefined) profile.name = sanitizeName(patch.name)
    if (patch.iconDataUrl !== undefined) profile.icon = await this.saveIcon(id, patch.iconDataUrl)
    if (profile.edition === 'java' && patch.java) {
      const current = profile.java ?? {
        versionId: '',
        loader: 'vanilla',
        memoryMb: 4096,
        jvmArgs: DEFAULT_JVM_ARGS,
        resolution: settingsService.get().java.resolution
      }
      const next: JavaProfileData = {
        ...current,
        ...patch.java,
        memoryMb: clampMemory(patch.java.memoryMb ?? current.memoryMb, settingsService.get().java.defaultMemoryMb),
        resolution: sanitizeResolution(patch.java.resolution ?? current.resolution, settingsService.get().java.resolution),
        jvmArgs: patch.java.jvmArgs ?? current.jvmArgs
      }
      if (patch.java.versionId && patch.java.versionId !== current.versionId) {
        next.resolvedVersionId = undefined
        if (!patch.java.loaderVersion) next.loaderVersion = undefined
      }
      if (next.loader === 'vanilla') {
        next.loaderVersion = undefined
        next.resolvedVersionId = undefined
      }
      profile.java = next
    }
    if (profile.edition === 'bedrock' && patch.bedrock) {
      profile.bedrock = { ...(profile.bedrock ?? {}), ...patch.bedrock }
    }
    profile.updatedAt = new Date().toISOString()
    await writeJsonAtomic(profileFilePath(dataRoot, id), profile)
    return this.decorate(dataRoot, profile)
  }

  async remove(id: string): Promise<void> {
    const dataRoot = settingsService.getDataRoot()
    const profile = await this.readRaw(dataRoot, id)
    if (!profile) throw new AppError('PROFILE_NOT_FOUND', 'Profile not found.')
    await rm(profileDir(dataRoot, id), { recursive: true, force: true })
    if (settingsService.get().defaultProfileId === id) {
      const remaining = await this.list()
      await settingsService.setDefaultProfile(remaining[0]?.id ?? null)
    }
    log.info('Profile removed', { id })
  }

  async duplicate(id: string): Promise<Profile> {
    const dataRoot = settingsService.getDataRoot()
    const source = await this.readRaw(dataRoot, id)
    if (!source) throw new AppError('PROFILE_NOT_FOUND', 'Profile not found.')
    const newId = randomUUID()
    const targetDir = profileDir(dataRoot, newId)
    await ensureDir(targetDir)
    await cp(profileDir(dataRoot, id), targetDir, { recursive: true, force: true }).catch((error) => {
      throw new AppError('PROFILE_COPY_FAILED', `Could not copy profile data: ${String(error)}`)
    })
    const copy: Profile = {
      ...source,
      id: newId,
      name: `${source.name} (copia)`.slice(0, 48),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      lastPlayedAt: null,
      playCount: 0,
      playTimeMs: 0
    }
    await writeJsonAtomic(profileFilePath(dataRoot, newId), copy)
    return this.decorate(dataRoot, copy)
  }

  async importFolder(sourcePath: string): Promise<ImportedInstanceResult> {
    const sourceStat = await stat(sourcePath).catch(() => null)
    if (!sourceStat?.isDirectory()) {
      throw new AppError('IMPORT_FOLDER_INVALID', 'Selecciona una carpeta de una instalación de Minecraft.')
    }
    let gamePath = sourcePath
    const nested = join(sourcePath, '.minecraft')
    const nestedStat = await stat(nested).catch(() => null)
    if (nestedStat?.isDirectory()) gamePath = nested
    else {
      const kindyrGame = join(sourcePath, 'minecraft')
      if ((await stat(kindyrGame).catch(() => null))?.isDirectory()) gamePath = kindyrGame
    }

    const readManifest = async <T>(file: string): Promise<T | null> => {
      try {
        return JSON.parse(await readFile(join(gamePath, file), 'utf8')) as T
      } catch {
        if (gamePath === sourcePath) return null
        try {
          return JSON.parse(await readFile(join(sourcePath, file), 'utf8')) as T
        } catch {
          return null
        }
      }
    }
    const modrinth = await readManifest<{ name?: string; dependencies?: Record<string, string> }>('modrinth.index.json')
    const modrinthInstance = await readManifest<{ name?: string; versionId?: string; dependencies?: Record<string, string> }>('minecraftinstance.json')
    const kindyr = await readManifest<{ name?: string; mcVersion?: string; loader?: string; loaderVersion?: string }>('instance.json')
    const curseforge = await readManifest<{
      name?: string
      minecraft?: { version?: string; modLoaders?: Array<{ id?: string; primary?: boolean }> }
    }>('manifest.json')
    const mmc = await readManifest<{
      components?: Array<{ uid?: string; version?: string }>
    }>('mmc-pack.json')
    let versionId = modrinth?.dependencies?.minecraft ?? modrinthInstance?.dependencies?.minecraft ?? modrinthInstance?.versionId ?? curseforge?.minecraft?.version ?? kindyr?.mcVersion
    const supportedLoaders = ['vanilla', 'fabric', 'forge', 'neoforge', 'quilt'] as const
    const kindyrLoader = supportedLoaders.find((value) => value === kindyr?.loader?.toLowerCase())
    let loader: JavaProfileData['loader'] = kindyrLoader ?? 'vanilla'
    let loaderVersion: string | undefined = kindyrLoader && kindyrLoader !== 'vanilla' ? kindyr?.loaderVersion : undefined
    const dependencies = modrinth?.dependencies ?? modrinthInstance?.dependencies ?? {}
    for (const [key, kind] of [
      ['fabric-loader', 'fabric'], ['quilt-loader', 'quilt'], ['forge', 'forge'], ['neoforge', 'neoforge']
    ] as const) {
      if (dependencies[key]) {
        loader = kind
        loaderVersion = dependencies[key]
        break
      }
    }
    if (!loaderVersion) {
      const entry = curseforge?.minecraft?.modLoaders?.find((item) => item.primary) ?? curseforge?.minecraft?.modLoaders?.[0]
      const id = entry?.id ?? ''
      const match = /^(fabric|quilt|neoforge|forge)-(.*)$/i.exec(id)
      if (match) {
        loader = match[1].toLowerCase() as JavaProfileData['loader']
        loaderVersion = match[2]
      }
    }
    if (!loaderVersion) {
      const component = mmc?.components?.find((entry) => entry.uid === 'net.minecraft')
      versionId ??= component?.version
      const loaderComponent = mmc?.components?.find((entry) =>
        /fabric|quilt|forge|neoforge/i.test(entry.uid ?? '')
      )
      if (loaderComponent) {
        const uid = loaderComponent.uid?.toLowerCase() ?? ''
        loader = uid.includes('neoforge') ? 'neoforge' : uid.includes('quilt') ? 'quilt' : uid.includes('fabric') ? 'fabric' : 'forge'
        loaderVersion = loaderComponent.version
      }
    }
    if (!versionId) {
      const versionsPath = join(gamePath, 'versions')
      const installed = await readdir(versionsPath, { withFileTypes: true }).catch(() => [])
      const candidate = installed.find((entry) => entry.isDirectory() && /\d+\.\d+(?:\.\d+)?/.test(entry.name))
      versionId = candidate?.name.match(/\d+\.\d+(?:\.\d+)?(?:[-+][A-Za-z0-9._-]+)?/)?.[0]
    }
    if (!versionId) {
      throw new AppError('IMPORT_VERSION_UNKNOWN', 'No pude detectar la versión de Minecraft en esa carpeta. Importa un modpack o elige una instalación con manifest.json o modrinth.index.json.')
    }
    const sourceEntries = await readdir(gamePath, { withFileTypes: true })
    const hasGameContent = sourceEntries.some((entry) =>
      ['mods', 'saves', 'resourcepacks', 'shaderpacks', 'versions'].includes(entry.name.toLowerCase())
    ) || Boolean(modrinth || modrinthInstance || curseforge || mmc || kindyr)
    if (!hasGameContent) {
      throw new AppError('IMPORT_NOT_MINECRAFT', 'La carpeta no parece contener una instalación de Minecraft.')
    }
    const profile = await this.create({
      name: (modrinth?.name || modrinthInstance?.name || curseforge?.name || kindyr?.name || basename(sourcePath)).slice(0, 48),
      edition: 'java',
      java: { versionId, loader, loaderVersion }
    })
    const destination = profileGameDir(settingsService.getDataRoot(), profile.id)
    await ensureDir(destination)
    const copyable = new Set([
      'mods', 'config', 'defaultconfigs', 'resourcepacks', 'shaderpacks', 'saves',
      'datapacks', 'screenshots', 'options.txt', 'servers.dat', 'resourcepacks.txt'
    ])
    for (const entry of sourceEntries) {
      if (!copyable.has(entry.name.toLowerCase())) continue
      await cp(join(gamePath, entry.name), join(destination, entry.name), { recursive: true, force: true })
    }
    await this.queueAutomaticIconForProfile(profile.id)
    log.info('Instance imported', { id: profile.id, source: gamePath, versionId, loader })
    return { profileId: profile.id, profileName: profile.name, source: gamePath }
  }

  async content(id: string): Promise<InstanceContentOverview> {
    const profile = await this.get(id)
    if (profile.edition !== 'java') {
      return { mods: [], datapacks: [], resourcepacks: [], shaders: [] }
    }
    const root = profileGameDir(settingsService.getDataRoot(), profile.id)
    const files = async (path: string, extensions?: string[]): Promise<string[]> => {
      const entries = await readdir(path, { withFileTypes: true }).catch(() => [])
      return entries
        .filter((entry) => entry.isFile() || entry.isDirectory())
        .filter((entry) => !extensions || entry.isDirectory() || extensions.some((ext) => entry.name.toLowerCase().endsWith(ext)))
        .map((entry) => entry.name)
        .sort((a, b) => a.localeCompare(b))
    }
    const worlds = await readdir(join(root, 'saves'), { withFileTypes: true }).catch(() => [])
    const metadata = await readJson<
      Record<
        string,
        { title?: string; description?: string; author?: string; iconUrl?: string; versionNumber?: string }
      >
    >(join(root, '.pleton-content.json'), {})
    const history = await readJson<DownloadItem[]>(downloadHistoryFilePath(), []).catch(() => [])
    const normalize = (value: string): string => value.replace(/\\/g, '/').toLowerCase()
    const historyByDestination = new Map<string, DownloadItem>()
    const historyByBase = new Map<string, DownloadItem[]>()
    for (const item of Array.isArray(history) ? history : []) {
      if (!item || item.kind === 'game' || item.kind === 'runtime' || item.kind === 'loader') continue
      if (item.destination) {
        const destination = normalize(item.destination)
        historyByDestination.set(destination, item)
        const base = destination.split('/').pop()
        if (base) {
          const list = historyByBase.get(base) ?? []
          list.push(item)
          historyByBase.set(base, list)
        }
      }
    }
    let metadataChanged = false
    const buildEntries = async (
      pairs: Array<{ relativePath: string; fileName: string }>
    ): Promise<InstalledContentEntry[]> => {
      const entries = await Promise.all(
        pairs.map(async ({ relativePath, fileName }) => {
          const absPath = join(root, relativePath)
          const meta = metadata[relativePath]
          const archive = await readPackInfo(absPath)
          const base = normalize(relativePath.split('/').pop() ?? fileName)
          const byBase = historyByBase.get(base)
          const tracked =
            historyByDestination.get(normalize(absPath)) ??
            (byBase && byBase.length === 1 ? byBase[0] : undefined)
          let title = typeof meta?.title === 'string' && meta.title ? meta.title : tracked?.title
          let description =
            (typeof meta?.description === 'string' && meta.description) || archive.description
          let iconUrl =
            typeof meta?.iconUrl === 'string' && meta.iconUrl
              ? meta.iconUrl
              : tracked?.iconUrl ?? null
          let versionNumber =
            (typeof meta?.versionNumber === 'string' && meta.versionNumber) ||
            tracked?.subtitle ||
            undefined
          let author = typeof meta?.author === 'string' && meta.author ? meta.author : undefined
          if (!title || !description || !iconUrl || !versionNumber) {
            const resolved = await lookupModrinthFileMetadata(absPath)
            if (resolved) {
              title = title || resolved.title
              description = description || resolved.description
              iconUrl = iconUrl || resolved.iconUrl || null
              versionNumber = versionNumber || resolved.versionNumber
              metadata[relativePath] = {
                ...(meta ?? {}),
                ...(title ? { title } : {}),
                ...(description ? { description } : {}),
                ...(author ? { author } : {}),
                ...(iconUrl ? { iconUrl } : {}),
                ...(versionNumber ? { versionNumber } : {})
              }
              metadataChanged = true
            }
          }
          return {
            fileName,
            relativePath,
            title: title || undefined,
            description: description || undefined,
            author,
            iconUrl,
            iconDataUrl: archive.iconDataUrl,
            versionNumber
          }
        })
      )
      return entries
    }
    const datapacks: Array<{ relativePath: string; fileName: string }> = (
      await files(join(root, 'datapacks'), ['.zip'])
    ).map((name) => ({ relativePath: `datapacks/${name}`, fileName: name }))
    for (const world of worlds.filter((entry) => entry.isDirectory())) {
      for (const pack of await files(join(root, 'saves', world.name, 'datapacks'), ['.zip'])) {
        datapacks.push({
          relativePath: `saves/${world.name}/datapacks/${pack}`,
          fileName: `${world.name}/${pack}`
        })
      }
    }
    const resourcepacks = (await files(join(root, 'resourcepacks'))).map((name) => ({
      relativePath: `resourcepacks/${name}`,
      fileName: name
    }))
    const shaders = (await files(join(root, 'shaderpacks'))).map((name) => ({
      relativePath: `shaderpacks/${name}`,
      fileName: name
    }))
    const [datapackEntries, resourcepackEntries, shaderEntries] = await Promise.all([
      buildEntries(datapacks),
      buildEntries(resourcepacks),
      buildEntries(shaders)
    ])
    if (metadataChanged) {
      await writeJsonAtomic(join(root, '.pleton-content.json'), metadata).catch(() => undefined)
    }
    return {
      mods: await files(join(root, 'mods'), ['.jar']),
      datapacks: datapackEntries.sort((a, b) => a.fileName.localeCompare(b.fileName)),
      resourcepacks: resourcepackEntries.sort((a, b) => a.fileName.localeCompare(b.fileName)),
      shaders: shaderEntries.sort((a, b) => a.fileName.localeCompare(b.fileName))
    }
  }

  async removeContent(id: string, relativePath: string): Promise<InstanceContentOverview> {
    const profile = await this.get(id)
    if (profile.edition !== 'java') {
      throw new AppError('NOT_JAVA_PROFILE', 'El contenido solo está disponible para instancias Java Edition.')
    }
    const normalized = relativePath.replace(/\\/g, '/')
    if (
      !/^(datapacks\/[^/]+\.zip|saves\/[^/]+\/datapacks\/[^/]+\.zip|resourcepacks\/[^/]+|shaderpacks\/[^/]+)$/i.test(
        normalized
      )
    ) {
      throw new AppError('INVALID_CONTENT_PATH', 'Ruta de contenido no válida.')
    }
    const root = profileGameDir(settingsService.getDataRoot(), profile.id)
    const target = safeJoin(root, normalized)
    await rm(target, { recursive: true, force: true })
    const metaPath = join(root, '.pleton-content.json')
    const metadata = await readJson<Record<string, unknown>>(metaPath, {})
    if (metadata[normalized]) {
      delete metadata[normalized]
      await writeJsonAtomic(metaPath, metadata)
    }
    return this.content(id)
  }

  async setDefault(id: string): Promise<void> {
    await this.get(id)
    await settingsService.setDefaultProfile(id)
  }

  async status(id: string): Promise<ProfileInstallState> {
    const dataRoot = settingsService.getDataRoot()
    const profile = await this.get(id)
    if (profile.edition === 'bedrock') {
      return {
        edition: 'bedrock',
        baseVersionInstalled: false,
        loaderInstalled: false,
        assetsReady: false,
        javaReady: false,
        ready: false,
        missing: ['bedrock_not_checked'],
        runtimePath: null,
        resolvedVersionId: null
      }
    }
    const java = profile.java
    if (!java) {
      return {
        edition: 'java',
        baseVersionInstalled: false,
        loaderInstalled: false,
        assetsReady: false,
        javaReady: false,
        ready: false,
        missing: ['missing_profile_config'],
        runtimePath: null,
        resolvedVersionId: null
      }
    }
    const root = javaRoot(dataRoot)
    const baseJson = join(root, 'versions', java.versionId, `${java.versionId}.json`)
    const baseJar = join(root, 'versions', java.versionId, `${java.versionId}.jar`)
    const baseVersionInstalled = (await pathExists(baseJson)) && (await pathExists(baseJar))
    const resolved = java.resolvedVersionId ?? (java.loader === 'vanilla' ? java.versionId : null)
    const resolvedJson = resolved ? join(root, 'versions', resolved, `${resolved}.json`) : null
    const loaderInstalled = Boolean(resolved && resolvedJson && (await pathExists(resolvedJson)))
    let assetsReady = false
    let javaReady = false
    let runtimePath: string | null = null
    try {
      const versionJson = await readJavaVersionJson(java.versionId)
      const assetId = versionJson.assetIndex?.id
      assetsReady = Boolean(assetId && (await pathExists(join(root, 'assets', 'indexes', `${assetId}.json`))))
      const env = await getJavaEnvironment()
      const required = versionJson.javaVersion?.majorVersion ?? 8
      const runtime =
        env.runtimes.find((entry) => entry.major === required) ??
        env.runtimes
          .filter((entry) => entry.major >= required && entry.major <= required + 6)
          .sort((a, b) => a.major - b.major)[0]
      javaReady = Boolean(runtime)
      runtimePath = runtime?.path ?? null
    } catch {
      /* offline or version not resolvable */
    }
    const missing: string[] = []
    if (!baseVersionInstalled) missing.push('base_version')
    if (java.loader !== 'vanilla' && !loaderInstalled) missing.push('loader')
    if (!assetsReady) missing.push('assets')
    if (!javaReady) missing.push('java')
    return {
      edition: 'java',
      baseVersionInstalled,
      loaderInstalled: java.loader === 'vanilla' ? true : loaderInstalled,
      assetsReady,
      javaReady,
      ready: baseVersionInstalled && assetsReady && javaReady && (java.loader === 'vanilla' || loaderInstalled),
      missing,
      runtimePath,
      resolvedVersionId: resolved
    }
  }

  async recordPlayStart(id: string): Promise<void> {
    const dataRoot = settingsService.getDataRoot()
    const profile = await this.readRaw(dataRoot, id)
    if (!profile) return
    profile.lastPlayedAt = new Date().toISOString()
    profile.playCount = Number(profile.playCount ?? 0) + 1
    profile.updatedAt = profile.lastPlayedAt
    await writeJsonAtomic(profileFilePath(dataRoot, id), profile)
  }

  async recordPlayEnd(id: string, durationMs: number): Promise<void> {
    const dataRoot = settingsService.getDataRoot()
    const profile = await this.readRaw(dataRoot, id)
    if (!profile) return
    profile.playTimeMs = Number(profile.playTimeMs ?? 0) + Math.max(0, durationMs)
    await writeJsonAtomic(profileFilePath(dataRoot, id), profile)
  }

  async gameDir(id: string): Promise<string> {
    const profile = await this.get(id)
    const dir = profileGameDir(settingsService.getDataRoot(), profile.id)
    await ensureDir(dir)
    return dir
  }

  async editionCounts(): Promise<Record<Edition, number>> {
    const profiles = await this.list()
    return {
      java: profiles.filter((profile) => profile.edition === 'java').length,
      bedrock: profiles.filter((profile) => profile.edition === 'bedrock').length
    }
  }
}

export const profileService = new ProfileService()
