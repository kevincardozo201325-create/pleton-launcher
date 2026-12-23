/* Minecraft: Bedrock Edition (Microsoft Store) detection, launch and content management.
 * PLETON never modifies the protected UWP package: only the user's com.mojang data folders.
 */
import { execFile, spawn } from 'child_process'
import { shell } from 'electron'
import { cp, readdir, readFile, rm, stat } from 'fs/promises'
import type { Dirent } from 'fs'
import { join, relative } from 'path'
import { promisify } from 'util'
import type { BedrockPack, BedrockStatus, GameExitEvent, GameState } from '../../shared/types'
import { BEDROCK_STORE_PRODUCT_ID, BEDROCK_STORE_URL } from '../../shared/catalog'
import { EVT } from '../../shared/ipc'
import { broadcast, toastKey } from '../broadcast'
import { bedrockStagingRoot } from '../paths'
import { extractZip } from '../util/archive'
import { applicationIdsScript, pickApplicationId } from '../util/bedrock-app'
import { locateBedrockData, writeWorldArchive } from '../util/bedrock-data'
import type { BedrockDataLocation } from '../util/bedrock-data'
import { ensureDir, directorySize, isInside, pathExists, safeJoin, slugify } from '../util/fs'
import { AppError, errorMessage } from '../util/errors'
import { log } from '../util/logger'
import { settingsService } from './settings'

const execFileAsync = promisify(execFile)
const STORE_PACKAGE_NAME = 'Microsoft.MinecraftUWP'
const BEDROCK_PROCESS_NAME = 'Minecraft.Windows'
const STATUS_TTL_MS = 20 * 1000
const WORLD_FILE_TTL_MS = 24 * 60 * 60 * 1000

interface PackageInfo {
  Name?: string
  PackageFamilyName?: string
  PackageFullName?: string
  Version?: string
  InstallLocation?: string
  Status?: unknown
}

interface DetectionResult {
  app: PackageInfo | null
  running: boolean
  pid?: number | null
}

interface BedrockSession {
  startedAt: number
  sawProcess: boolean
  stopped: boolean
  pid: number | null
  pollTimer: NodeJS.Timeout | null
}

interface PackManifest {
  format_version?: number
  header?: {
    name?: string
    description?: string
    uuid?: string
    version?: number[] | string
    min_engine_version?: number[]
  }
  modules?: Array<{ type?: string; uuid?: string; version?: number[] | string }>
}

let cachedStatus: { at: number; status: BedrockStatus } | null = null
let lastKnownStatus: BedrockStatus | null = null
let session: BedrockSession | null = null

function emptyStatus(checkedAt: number, error?: string): BedrockStatus {
  return {
    installed: false,
    running: false,
    contentReady: false,
    contentPath: null,
    storeProductId: BEDROCK_STORE_PRODUCT_ID,
    packs: [],
    checkedAt,
    ...(error ? { error } : {})
  }
}

async function runPowerShell(script: string): Promise<string> {
  const command = `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; ${script}`
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command],
    { windowsHide: true, timeout: 25000, maxBuffer: 4 * 1024 * 1024 }
  )
  return stdout.replace(/^\uFEFF/, '').trim()
}

async function detectBedrock(): Promise<DetectionResult> {
  const script = [
    `$app = Get-AppxPackage -Name ${STORE_PACKAGE_NAME} | Select-Object -First 1`,
    `$proc = Get-Process -Name ${BEDROCK_PROCESS_NAME} -ErrorAction SilentlyContinue | Select-Object -First 1`,
    `[pscustomobject]@{ app = $app; running = [bool]$proc; pid = $(if ($null -ne $proc) { $proc.Id } else { $null }) } | ConvertTo-Json -Compress -Depth 4`
  ].join('; ')
  const output = await runPowerShell(script)
  if (!output) return { app: null, running: false, pid: null }
  const parsed = JSON.parse(output) as { app?: PackageInfo | null; running?: boolean; pid?: number | null }
  return {
    app: parsed.app ?? null,
    running: Boolean(parsed.running),
    pid: parsed.pid ?? null
  }
}

function locateData(app: { packageFamilyName: string; installLocation?: string }): Promise<BedrockDataLocation> {
  return locateBedrockData({
    ...app,
    appData: process.env.APPDATA ?? '',
    localAppData: process.env.LOCALAPPDATA ?? ''
  })
}

function formatVersion(value: number[] | string | undefined): string {
  if (Array.isArray(value)) return value.join('.')
  return value ? String(value) : '1.0.0'
}

function packTypeFromFolder(folder: string): 'resource' | 'behavior' {
  return folder.toLowerCase().includes('behavior') ? 'behavior' : 'resource'
}

async function readPackManifest(packRoot: string): Promise<PackManifest | null> {
  try {
    const raw = await readFile(join(packRoot, 'manifest.json'), 'utf8')
    return JSON.parse(raw) as PackManifest
  } catch {
    return null
  }
}

async function packIcon(packRoot: string): Promise<string | null> {
  for (const name of ['pack_icon.png', 'pack_icon.jpg', 'pack_icon.jpeg']) {
    const path = join(packRoot, name)
    try {
      const info = await stat(path)
      if (!info.isFile() || info.size > 512 * 1024) continue
      const buffer = await readFile(path)
      const mime = name.endsWith('.png') ? 'image/png' : 'image/jpeg'
      return `data:${mime};base64,${buffer.toString('base64')}`
    } catch {
      /* try next */
    }
  }
  return null
}

async function scanPackDirectory(baseDir: string, type: 'resource' | 'behavior'): Promise<BedrockPack[]> {
  const packs: BedrockPack[] = []
  let entries: Dirent[]
  try {
    entries = await readdir(baseDir, { withFileTypes: true })
  } catch {
    return []
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const direct = join(baseDir, entry.name)
    const candidates = [direct]
    try {
      const nested = await readdir(direct, { withFileTypes: true })
      for (const child of nested) {
        if (child.isDirectory() && (await pathExists(join(direct, child.name, 'manifest.json')))) {
          candidates.push(join(direct, child.name))
        }
      }
    } catch {
      /* unreadable folder */
    }
    for (const packRoot of candidates) {
      if (!(await pathExists(join(packRoot, 'manifest.json')))) continue
      const manifest = await readPackManifest(packRoot)
      if (!manifest) continue
      const header = manifest.header ?? {}
      const folder = relative(baseDir, packRoot).replace(/\\/g, '/')
      packs.push({
        id: header.uuid ?? folder,
        name: String(header.name ?? entry.name),
        description: String(header.description ?? ''),
        version: formatVersion(header.version),
        uuid: String(header.uuid ?? ''),
        folder,
        type,
        iconDataUrl: await packIcon(packRoot),
        sizeBytes: await directorySize(packRoot),
        installedAt: (await stat(join(packRoot, 'manifest.json')).catch(() => null))?.mtime.toISOString()
      })
    }
  }
  return packs
}

export async function scanBedrockPacks(contentPath: string): Promise<BedrockPack[]> {
  const [resources, behaviors] = await Promise.all([
    scanPackDirectory(join(contentPath, 'resource_packs'), 'resource'),
    scanPackDirectory(join(contentPath, 'behavior_packs'), 'behavior')
  ])
  return [...resources, ...behaviors].sort((a, b) => a.name.localeCompare(b.name))
}

export async function getBedrockStatus(force = false): Promise<BedrockStatus> {
  if (!force && cachedStatus && Date.now() - cachedStatus.at < STATUS_TTL_MS) {
    return structuredClone(cachedStatus.status)
  }
  const checkedAt = Date.now()
  try {
    const detection = await detectBedrock()
    if (!detection.app || !detection.app.PackageFamilyName) {
      const status = emptyStatus(checkedAt)
      cachedStatus = { at: checkedAt, status }
      lastKnownStatus = status
      broadcast(EVT.bedrock, status)
      return structuredClone(status)
    }
    const packageFamilyName = detection.app.PackageFamilyName
    const { contentPath } = await locateData({ packageFamilyName, installLocation: detection.app.InstallLocation })
    const contentReady = await pathExists(contentPath)
    const packs = contentReady ? await scanBedrockPacks(contentPath) : []
    const status: BedrockStatus = {
      installed: true,
      running: detection.running,
      packageName: detection.app.PackageFullName ?? detection.app.Name,
      version: detection.app.Version,
      packageFamilyName,
      installLocation: detection.app.InstallLocation,
      contentPath,
      contentReady,
      storeProductId: BEDROCK_STORE_PRODUCT_ID,
      packs,
      checkedAt
    }
    cachedStatus = { at: checkedAt, status }
    lastKnownStatus = status
    return structuredClone(status)
  } catch (error) {
    const status = lastKnownStatus
      ? { ...structuredClone(lastKnownStatus), checkedAt, running: false, error: errorMessage(error) }
      : emptyStatus(checkedAt, errorMessage(error))
    cachedStatus = { at: checkedAt, status }
    return structuredClone(status)
  }
}

export async function listBedrockPacks(): Promise<BedrockPack[]> {
  const status = await getBedrockStatus()
  return status.packs
}

async function requireBedrockData(): Promise<BedrockDataLocation> {
  const status = await getBedrockStatus(true)
  if (!status.installed || !status.packageFamilyName) {
    throw new AppError('BEDROCK_NOT_INSTALLED', 'Minecraft: Bedrock Edition is not installed from the Microsoft Store.')
  }
  const data = await locateData({
    packageFamilyName: status.packageFamilyName,
    installLocation: status.installLocation
  })
  await ensureDir(join(data.contentPath, 'resource_packs'))
  await ensureDir(join(data.contentPath, 'behavior_packs'))
  if (!data.perPlayerWorlds) await ensureDir(join(data.contentPath, 'minecraftWorlds'))
  return data
}

/** Folders that hold worlds: one per player in current versions of the game. */
export async function getBedrockWorldRoots(): Promise<string[]> {
  const status = await getBedrockStatus()
  if (!status.installed || !status.packageFamilyName) return []
  const data = await locateData({
    packageFamilyName: status.packageFamilyName,
    installLocation: status.installLocation
  })
  return data.worldRoots
}

export function openBedrockStore(): void {
  void shell.openExternal(BEDROCK_STORE_URL)
}

export async function openBedrockContent(): Promise<void> {
  const { contentPath } = await requireBedrockData()
  const result = await shell.openPath(contentPath)
  if (result) throw new AppError('OPEN_FOLDER_FAILED', result)
}

export function isBedrockRunning(): boolean {
  return Boolean(session)
}

export function getBedrockGameState(): GameState {
  if (!session) {
    return { running: false, edition: null, profileId: null, startedAt: null, pid: null }
  }
  return {
    running: true,
    edition: 'bedrock',
    profileId: 'bedrock',
    profileName: 'Minecraft: Bedrock Edition',
    startedAt: session.startedAt,
    pid: session.pid
  }
}

function clearSession(): void {
  if (!session) return
  if (session.pollTimer) clearInterval(session.pollTimer)
  session = null
}

function finalizeBedrock(stopped: boolean, crashed: boolean): void {
  const current = session
  if (!current) return
  clearSession()
  broadcast(EVT.gameState, getBedrockGameState())
  const payload: GameExitEvent = {
    profileId: 'bedrock',
    edition: 'bedrock',
    code: null,
    crashed,
    logPath: null
  }
  broadcast(EVT.gameExit, payload)
  if (stopped) toastKey('info', 'toast.bedrockClosed')
  else if (crashed) toastKey('error', 'toast.bedrockCrashed')
  log.info('Bedrock session ended', { stopped, crashed, duration: Date.now() - current.startedAt })
}

function startPolling(): void {
  if (!session) return
  const current = session
  const check = async (): Promise<void> => {
    if (session !== current) return
    try {
      const detection = await detectBedrock()
      if (session !== current) return
      if (detection.running) {
        current.sawProcess = true
        if (current.pid !== detection.pid) {
          current.pid = detection.pid ?? null
          broadcast(EVT.gameState, getBedrockGameState())
        }
        return
      }
      if (current.sawProcess) {
        finalizeBedrock(current.stopped, false)
        return
      }
      if (Date.now() - current.startedAt > 120000) {
        finalizeBedrock(current.stopped, false)
        if (!current.stopped) {
          toastKey('warning', 'toast.bedrockNotStarted', 'toast.bedrockNotStartedBody')
        }
      }
    } catch {
      /* transient PowerShell failure: keep polling */
    }
  }
  session.pollTimer = setInterval(() => {
    void check()
  }, 4000)
  setTimeout(() => {
    void check()
  }, 2500)
}

async function findApplicationId(): Promise<string | null> {
  try {
    return pickApplicationId(await runPowerShell(applicationIdsScript(STORE_PACKAGE_NAME)))
  } catch (error) {
    log.warn('Could not read the Bedrock application id', { error: errorMessage(error) })
    return null
  }
}

export async function launchBedrock(): Promise<void> {
  if (session) throw new AppError('GAME_RUNNING', 'Minecraft is already running.')
  const status = await getBedrockStatus(true)
  if (!status.installed || !status.packageFamilyName) {
    throw new AppError(
      'BEDROCK_NOT_INSTALLED',
      'Minecraft: Bedrock Edition was not found. Install it from the Microsoft Store first.'
    )
  }
  if (status.running) throw new AppError('GAME_RUNNING', 'Minecraft: Bedrock Edition is already running.')
  const family = status.packageFamilyName
  const appId = await findApplicationId()
  if (!appId) {
    log.warn('Bedrock application id not found', { family, version: status.version })
    throw new AppError('BEDROCK_LAUNCH_FAILED', 'Windows does not list an application to start for Minecraft Bedrock.')
  }
  const target = `shell:appsFolder\\${family}!${appId}`
  try {
    const child = spawn('explorer.exe', [target], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    })
    child.unref()
  } catch (error) {
    throw new AppError('BEDROCK_LAUNCH_FAILED', `Could not start Minecraft Bedrock: ${errorMessage(error)}`)
  }
  session = {
    startedAt: Date.now(),
    sawProcess: false,
    stopped: false,
    pid: null,
    pollTimer: null
  }
  broadcast(EVT.gameState, getBedrockGameState())
  toastKey('success', 'toast.bedrockStarting', 'toast.bedrockLicense')
  log.info('Bedrock launch requested', { family, appId })
  startPolling()
}

export async function stopBedrock(): Promise<void> {
  if (!session) return
  session.stopped = true
  try {
    await execFileAsync('taskkill', ['/IM', `${BEDROCK_PROCESS_NAME}.exe`, '/F'], {
      windowsHide: true,
      timeout: 10000
    })
  } catch {
    /* process may already be closed */
  }
  finalizeBedrock(true, false)
}

async function uniqueTarget(parent: string, desired: string): Promise<string> {
  let candidate = safeJoin(parent, desired)
  let index = 1
  while (await pathExists(candidate)) {
    candidate = safeJoin(parent, `${desired}-${index}`)
    index++
  }
  return candidate
}

async function installPackFolder(
  source: string,
  contentPath: string,
  manifest: PackManifest,
  imported: string[]
): Promise<void> {
  const header = manifest.header ?? {}
  const modules = manifest.modules ?? []
  const types = new Set<'resource' | 'behavior'>()
  for (const module of modules) {
    const type = String(module.type ?? '')
    if (/data|script/i.test(type)) types.add('behavior')
    if (/resources|resource/i.test(type)) types.add('resource')
  }
  if (types.size === 0) types.add('resource')
  const baseName = slugify(String(header.name ?? 'pack')) || 'pack'
  const suffix = String(header.uuid ?? '').slice(0, 8) || String(Date.now()).slice(-8)
  for (const type of types) {
    const parent = join(contentPath, type === 'resource' ? 'resource_packs' : 'behavior_packs')
    await ensureDir(parent)
    const target = await uniqueTarget(parent, `${baseName}_${suffix}`)
    await cp(source, target, { recursive: true, force: false, errorOnExist: true })
    imported.push(String(header.name ?? baseName))
  }
}

async function installWorldFolder(source: string, data: BedrockDataLocation, imported: string[]): Promise<void> {
  if (data.perPlayerWorlds) {
    const name = await worldName(source)
    await handWorldToGame(source, name)
    imported.push(`${name} (termina de importarse en Minecraft)`)
    return
  }
  const worldsRoot = join(data.contentPath, 'minecraftWorlds')
  await ensureDir(worldsRoot)
  const baseName = `PLETON_${slugify(decodeURIComponent(source.split(/[/\\]/).pop() ?? 'world')) || 'world'}`
  const target = await uniqueTarget(worldsRoot, `${baseName}_${Date.now().toString(36)}`)
  await cp(source, target, { recursive: true, force: false, errorOnExist: true })
  imported.push(baseName)
}

async function worldName(source: string): Promise<string> {
  const name = await readFile(join(source, 'levelname.txt'), 'utf8').catch(() => '')
  return name.trim() || 'world'
}

/** Only the game knows which player is signed in, so it imports the world itself. */
async function handWorldToGame(source: string, name: string): Promise<void> {
  const root = join(bedrockStagingRoot(settingsService.getDataRoot()), 'worlds')
  await ensureDir(root)
  // The game reads the file after this function returns: remove only old ones.
  for (const old of await readdir(root)) {
    const path = join(root, old)
    const info = await stat(path).catch(() => null)
    if (info && Date.now() - info.mtimeMs > WORLD_FILE_TTL_MS) await rm(path, { force: true }).catch(() => undefined)
  }
  const target = await uniqueTarget(root, `${slugify(name) || 'world'}-${Date.now().toString(36)}.mcworld`)
  await writeWorldArchive(source, target)
  const result = await shell.openPath(target)
  if (result) throw new AppError('BEDROCK_WORLD_IMPORT_FAILED', result)
}

async function isWorldFolder(dir: string): Promise<boolean> {
  return (
    (await pathExists(join(dir, 'level.dat'))) ||
    (await pathExists(join(dir, 'levelname.txt'))) ||
    ((await pathExists(join(dir, 'db'))) && (await pathExists(join(dir, 'world_icon.jpeg'))))
  )
}

async function importExtracted(
  root: string,
  data: BedrockDataLocation,
  imported: string[],
  depth = 0
): Promise<void> {
  if (depth > 4) return
  const manifest = await readPackManifest(root)
  if (manifest) {
    await installPackFolder(root, data.contentPath, manifest, imported)
    return
  }
  if (await isWorldFolder(root)) {
    await installWorldFolder(root, data, imported)
    return
  }
  const entries = await readdir(root, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    const full = join(root, entry.name)
    if (entry.isFile() && /\.(mcpack|mcaddon|mcworld|zip)$/i.test(entry.name)) {
      const nested = `${full}.extract-${Date.now()}`
      await ensureDir(nested)
      try {
        await extractZip(full, nested)
        await importExtracted(nested, data, imported, depth + 1)
      } catch (error) {
        log.warn('Could not extract nested Bedrock pack', { file: entry.name, error: errorMessage(error) })
      } finally {
        await rm(nested, { recursive: true, force: true }).catch(() => undefined)
      }
      continue
    }
    if (entry.isDirectory()) {
      if ((await pathExists(join(full, 'manifest.json'))) || (await isWorldFolder(full))) {
        await importExtracted(full, data, imported, depth + 1)
      } else {
        const nestedEntries = await readdir(full, { withFileTypes: true }).catch(() => [])
        for (const nested of nestedEntries) {
          const nestedPath = join(full, nested.name)
          if (nested.isDirectory() && ((await pathExists(join(nestedPath, 'manifest.json'))) || (await isWorldFolder(nestedPath)))) {
            await importExtracted(nestedPath, data, imported, depth + 1)
          }
        }
      }
    }
  }
}

export async function importBedrockFiles(paths: string[]): Promise<{ imported: number; message: string }> {
  if (!paths.length) return { imported: 0, message: 'No se seleccionaron archivos.' }
  const data = await requireBedrockData()
  const dataRoot = settingsService.getDataRoot()
  const stagingRoot = join(bedrockStagingRoot(dataRoot), `import-${Date.now()}`)
  await ensureDir(stagingRoot)
  const imported: string[] = []
  try {
    for (const path of paths) {
      if (!/\.(mcpack|mcaddon|mcworld|zip)$/i.test(path)) {
        log.warn('Skipping unsupported Bedrock file', { path })
        continue
      }
      const info = await stat(path).catch(() => null)
      if (!info?.isFile()) continue
      const target = join(stagingRoot, `${slugify(path.split(/[/\\]/).pop() ?? 'pack')}-${Math.random().toString(36).slice(2, 8)}`)
      await ensureDir(target)
      try {
        await extractZip(path, target)
        await importExtracted(target, data, imported)
      } catch (error) {
        log.warn('Bedrock import failed', { path, error: errorMessage(error) })
      } finally {
        await rm(target, { recursive: true, force: true }).catch(() => undefined)
      }
    }
  } finally {
    await rm(stagingRoot, { recursive: true, force: true }).catch(() => undefined)
  }
  cachedStatus = null
  if (imported.length === 0) {
    return {
      imported: 0,
      message: 'No se encontraron packs o mundos válidos para Minecraft Bedrock (.mcpack, .mcaddon o .mcworld).'
    }
  }
  log.info('Bedrock content imported', { count: imported.length, names: imported.slice(0, 10) })
  return {
    imported: imported.length,
    message: `${imported.length} contenido(s) instalado(s): ${imported.slice(0, 3).join(', ')}${imported.length > 3 ? '…' : ''}`
  }
}

export async function deleteBedrockPack(folder: string, type: BedrockPack['type']): Promise<void> {
  if (type !== 'resource' && type !== 'behavior') {
    throw new AppError('INVALID_PACK', 'Only resource and behavior packs can be removed.')
  }
  const { contentPath } = await requireBedrockData()
  const parent = join(contentPath, type === 'resource' ? 'resource_packs' : 'behavior_packs')
  const target = safeJoin(parent, folder)
  if (!isInside(parent, target) || target === parent) {
    throw new AppError('UNSAFE_PATH', 'Refusing to delete outside the Bedrock content folder.')
  }
  await rm(target, { recursive: true, force: true })
  cachedStatus = null
  log.info('Bedrock pack removed', { folder, type })
}
