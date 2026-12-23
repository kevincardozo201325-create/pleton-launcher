import { execFile } from 'child_process'
import { existsSync } from 'fs'
import { readdir, readFile, rm, stat, rename } from 'fs/promises'
import { totalmem } from 'os'
import { dirname, join } from 'path'
import { promisify } from 'util'
import type { JavaEnvironment, JavaRuntimeInfo } from '../../shared/types'
import { cacheRoot, runtimesRoot } from '../paths'
import { extractZip } from '../util/archive'
import { ensureDir, pathExists, readJson, writeJsonAtomic } from '../util/fs'
import { downloadToFile, fetchJson } from '../util/http'
import { AppError, errorMessage } from '../util/errors'
import { log } from '../util/logger'
import { settingsService } from './settings'

const execFileAsync = promisify(execFile)
const JAVA_ENV_TTL_MS = 60_000
let javaEnvironmentCache: { at: number; value: JavaEnvironment } | null = null

interface AdoptiumAsset {
  binary: {
    architecture: string
    image_type: string
    os: string
    package: {
      checksum: string
      link: string
      name: string
      size: number
    }
    version: {
      semver: string
      openjdk_version?: string
      major: number
    }
  }
  release_name: string
  version: { semver: string }
}

interface ManagedRuntimeManifest {
  version: number
  runtimes: Record<string, { path: string; version: string; major: number }>
}

interface JavaVersionProbe {
  version: string
  major: number
}

async function probeJava(javaPath: string): Promise<JavaVersionProbe | null> {
  try {
    const testPath = javaPath.replace(/javaw\.exe$/i, 'java.exe')
    const target = existsSync(testPath) ? testPath : javaPath
    const { stderr, stdout } = await execFileAsync(target, ['-version'], {
      timeout: 8000,
      windowsHide: true,
      maxBuffer: 1024 * 1024
    })
    const text = `${stderr}\n${stdout}`
    const match = /version\s+"([^"]+)"/i.exec(text)
    if (!match) return null
    const version = match[1]
    const major = version.startsWith('1.') ? Number(version.split('.')[1]) : Number(version.split('.')[0])
    if (!Number.isFinite(major)) return null
    return { version, major }
  } catch {
    return null
  }
}

async function findJavaIn(directory: string, depth = 1): Promise<string[]> {
  const results: string[] = []
  const javaW = join(directory, 'bin', 'javaw.exe')
  const java = join(directory, 'bin', 'java.exe')
  if (existsSync(javaW)) results.push(javaW)
  else if (existsSync(java)) results.push(java)
  if (depth <= 0) return results
  try {
    const entries = await readdir(directory, { withFileTypes: true })
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      if (!/jdk|jre|runtime|temurin|zulu|corretto|java/i.test(entry.name)) continue
      results.push(...(await findJavaIn(join(directory, entry.name), depth - 1)))
    }
  } catch {
    /* ignore */
  }
  return results
}

async function detectSystemJavas(): Promise<JavaRuntimeInfo[]> {
  const candidates = new Set<string>()
  const add = (path: string): void => {
    if (path && existsSync(path)) candidates.add(path)
  }

  if (process.env.JAVA_HOME) add(join(process.env.JAVA_HOME, 'bin', 'javaw.exe'))
  try {
    const { stdout } = await execFileAsync('where.exe', ['java'], { timeout: 5000, windowsHide: true })
    for (const line of stdout.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (trimmed.endsWith('java.exe')) add(trimmed.replace(/java\.exe$/i, 'javaw.exe'))
    }
  } catch {
    /* java not on PATH */
  }

  const bases = [
    'C:\\Program Files\\Java',
    'C:\\Program Files\\Eclipse Adoptium',
    'C:\\Program Files\\Microsoft',
    'C:\\Program Files\\Zulu',
    'C:\\Program Files\\BellSoft',
    'C:\\Program Files\\Amazon Corretto',
    join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Eclipse Adoptium'),
    join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Microsoft')
  ]
  for (const base of bases) {
    if (!base || !existsSync(base)) continue
    try {
      const dirs = await readdir(base, { withFileTypes: true })
      for (const dir of dirs) {
        if (!dir.isDirectory()) continue
        if (!/jdk|jre|java|temurin|zulu|corretto/i.test(dir.name)) continue
        for (const found of await findJavaIn(join(base, dir.name), 1)) add(found)
      }
    } catch {
      /* ignore */
    }
  }

  const launcherRuntimeBases = [
    join(
      process.env.LOCALAPPDATA ?? '',
      'Packages',
      'Microsoft.4297127D64EC6_8wekyb3d8bbwe',
      'LocalCache',
      'Local',
      'runtime'
    ),
    join(process.env.LOCALAPPDATA ?? '', 'Packages', 'Microsoft.4297127D64EC6_8wekyb3d8bbwe', 'LocalCache', 'Local', 'java')
  ]
  for (const base of launcherRuntimeBases) {
    if (!base || !existsSync(base)) continue
    try {
      const dirs = await readdir(base, { withFileTypes: true })
      for (const dir of dirs) {
        if (!dir.isDirectory()) continue
        for (const found of await findJavaIn(join(base, dir.name), 4)) add(found)
      }
    } catch {
      /* ignore */
    }
  }

  const results: JavaRuntimeInfo[] = []
  const seen = new Set<string>()
  for (const path of candidates) {
    const normalized = path.toLowerCase()
    if (seen.has(normalized)) continue
    seen.add(normalized)
    const probe = await probeJava(path)
    if (!probe) continue
    results.push({
      major: probe.major,
      path,
      version: probe.version,
      vendor: detectVendor(path),
      source: 'system'
    })
  }
  return results.sort((a, b) => b.major - a.major)
}

function detectVendor(path: string): string {
  const lower = path.toLowerCase()
  if (lower.includes('adoptium') || lower.includes('temurin')) return 'Eclipse Temurin'
  if (lower.includes('microsoft')) return 'Microsoft'
  if (lower.includes('zulu')) return 'Azul Zulu'
  if (lower.includes('corretto') || lower.includes('amazon')) return 'Amazon Corretto'
  if (lower.includes('bellsoft') || lower.includes('liberica')) return 'BellSoft Liberica'
  if (lower.includes('java')) return 'Oracle / OpenJDK'
  return 'Java'
}

function managedManifestPath(): string {
  return join(runtimesRoot(settingsService.getDataRoot()), 'managed.json')
}

export async function loadManagedRuntimes(): Promise<Array<{ major: number; path: string; version: string }>> {
  const root = runtimesRoot(settingsService.getDataRoot())
  const manifest = await readJson<ManagedRuntimeManifest>(managedManifestPath(), { version: 1, runtimes: {} })
  const result: Array<{ major: number; path: string; version: string }> = []
  for (const entry of Object.values(manifest.runtimes ?? {})) {
    if (entry?.path && existsSync(entry.path)) {
      result.push({ major: entry.major, path: entry.path, version: entry.version })
    }
  }
  try {
    const dirs = await readdir(root, { withFileTypes: true })
    for (const dir of dirs) {
      if (!dir.isDirectory() || !dir.name.startsWith('temurin-')) continue
      const major = Number(dir.name.replace('temurin-', ''))
      if (!Number.isFinite(major)) continue
      const base = join(root, dir.name)
      const paths = await findJavaIn(base, 3)
      for (const path of paths) {
        if (!result.some((entry) => entry.path.toLowerCase() === path.toLowerCase())) {
          result.push({ major, path, version: `Java ${major}` })
        }
      }
    }
  } catch {
    /* no managed runtimes */
  }
  return result
}

export async function getJavaEnvironment(): Promise<JavaEnvironment> {
  if (javaEnvironmentCache && Date.now() - javaEnvironmentCache.at < JAVA_ENV_TTL_MS) {
    return structuredClone(javaEnvironmentCache.value)
  }
  const managed = await loadManagedRuntimes()
  const system = await detectSystemJavas()
  const customPath = settingsService.get().java.defaultJavaPath
  const runtimes: JavaRuntimeInfo[] = []
  for (const entry of managed) {
    const probe = await probeJava(entry.path)
    runtimes.push({
      major: probe?.major ?? entry.major,
      path: entry.path,
      version: probe?.version ?? entry.version,
      vendor: 'Eclipse Temurin',
      source: 'managed'
    })
  }
  if (customPath && existsSync(customPath)) {
    const probe = await probeJava(customPath)
    if (probe) {
      runtimes.unshift({
        major: probe.major,
        path: customPath,
        version: probe.version,
        vendor: 'Custom',
        source: 'custom'
      })
    }
  }
  for (const runtime of system) {
    if (!runtimes.some((entry) => entry.path.toLowerCase() === runtime.path.toLowerCase())) {
      runtimes.push(runtime)
    }
  }
  const totalMemoryMb = Math.floor(totalmem() / (1024 * 1024))
  const recommended = Math.min(8192, Math.max(2048, Math.floor((totalMemoryMb * 0.5) / 512) * 512))
  const result: JavaEnvironment = {
    runtimes,
    managedRuntimes: managed,
    detected: runtimes.length > 0,
    totalMemoryMb,
    recommendedMemoryMb: recommended
  }
  javaEnvironmentCache = { at: Date.now(), value: result }
  return structuredClone(result)
}

export function invalidateJavaEnvironment(): void {
  javaEnvironmentCache = null
}

export function supportedRuntimeMajor(required: number): number {
  if (required <= 8) return 8
  if (required <= 15) return 11
  if (required <= 19) return 17
  if (required <= 24) return 21
  return 25
}

async function fetchAdoptiumAsset(requiredMajor: number): Promise<AdoptiumAsset> {
  const major = supportedRuntimeMajor(requiredMajor)
  const url = `https://api.adoptium.net/v3/assets/latest/${major}/hotspot?architecture=x64&image_type=jre&os=windows&vendor=eclipse`
  const assets = await fetchJson<AdoptiumAsset[]>(url, { timeoutMs: 30000 })
  if (!assets.length) {
    throw new AppError('JAVA_UNAVAILABLE', `No Eclipse Temurin JRE ${major} build is available for Windows x64.`)
  }
  return assets[0]
}

export interface RuntimeInstallProgress {
  stage: 'download' | 'extract' | 'verify'
  received?: number
  total?: number
}

export async function installJavaRuntime(
  requiredMajor: number,
  onProgress?: (progress: RuntimeInstallProgress) => void,
  signal?: AbortSignal
): Promise<JavaRuntimeInfo> {
  const targetMajor = supportedRuntimeMajor(requiredMajor)
  const managed = await loadManagedRuntimes()
  const existing = managed.find((entry) => entry.major === targetMajor)
  if (existing && existsSync(existing.path)) {
    const probe = await probeJava(existing.path)
    if (probe) {
      return {
        major: probe.major,
        path: existing.path,
        version: probe.version,
        vendor: 'Eclipse Temurin',
        source: 'managed'
      }
    }
  }

  const asset = await fetchAdoptiumAsset(requiredMajor)
  const root = runtimesRoot(settingsService.getDataRoot())
  const cache = join(cacheRoot(settingsService.getDataRoot()), 'java')
  await ensureDir(cache)
  const archive = join(cache, asset.binary.package.name || `temurin-${targetMajor}.zip`)
  if (!existsSync(archive)) {
    log.info('Downloading Java runtime', { major: targetMajor, url: asset.binary.package.link })
    await downloadToFile({
      url: asset.binary.package.link,
      destination: archive,
      sha256: asset.binary.package.checksum?.toLowerCase(),
      signal,
      timeoutMs: 300000,
      onProgress: (received, total) => onProgress?.({ stage: 'download', received, total })
    })
  }
  onProgress?.({ stage: 'extract' })
  const temp = join(root, `extract-${targetMajor}-${Date.now()}`)
  await ensureDir(temp)
  try {
    await extractZip(archive, temp)
    const candidates = await findJavaIn(temp, 4)
    const javaw = candidates.find((path) => /javaw\.exe$/i.test(path)) ?? candidates[0]
    if (!javaw) throw new AppError('JAVA_EXTRACT', 'The downloaded Java runtime did not contain a java executable.')
    // Locate the JRE root (parent of bin).
    const jreRoot = dirname(dirname(javaw))
    const target = join(root, `temurin-${targetMajor}`)
    await rm(target, { recursive: true, force: true }).catch(() => undefined)
    await ensureDir(dirname(target))
    await rename(jreRoot, target).catch(async () => {
      // If the JRE is nested, copy it out instead of cross-device rename.
      const { cp } = await import('fs/promises')
      await cp(jreRoot, target, { recursive: true })
    })
    const finalCandidates = await findJavaIn(target, 3)
    const finalJava = finalCandidates.find((path) => /javaw\.exe$/i.test(path)) ?? finalCandidates[0]
    if (!finalJava) throw new AppError('JAVA_EXTRACT', 'Java runtime extraction failed.')
    const probe = await probeJava(finalJava)
    const version = probe?.version ?? asset.binary.version?.openjdk_version ?? asset.release_name ?? `Java ${targetMajor}`
    const manifest = await readJson<ManagedRuntimeManifest>(managedManifestPath(), { version: 1, runtimes: {} })
    manifest.runtimes[String(targetMajor)] = { major: targetMajor, path: finalJava, version }
    await writeJsonAtomic(managedManifestPath(), manifest)
    onProgress?.({ stage: 'verify' })
    javaEnvironmentCache = null
    log.info('Java runtime installed', { major: targetMajor, path: finalJava, version })
    return {
      major: probe?.major ?? targetMajor,
      path: finalJava,
      version,
      vendor: 'Eclipse Temurin',
      source: 'managed'
    }
  } finally {
    await rm(temp, { recursive: true, force: true }).catch(() => undefined)
    await rm(archive, { force: true }).catch(() => undefined)
  }
}

export async function resolveJavaForMajor(requiredMajor: number, customPath?: string | null): Promise<JavaRuntimeInfo> {
  if (customPath && existsSync(customPath)) {
    const probe = await probeJava(customPath)
    if (!probe) {
      throw new AppError('JAVA_INVALID', `The selected Java executable could not be started: ${customPath}`)
    }
    if (probe.major < requiredMajor) {
      throw new AppError(
        'JAVA_TOO_OLD',
        `This Minecraft version needs Java ${requiredMajor} or newer, but the selected Java is ${probe.version}.`
      )
    }
    return { major: probe.major, path: customPath, version: probe.version, vendor: 'Custom', source: 'custom' }
  }
  const environment = await getJavaEnvironment()
  const managedExact = environment.runtimes.find((runtime) => runtime.source === 'managed' && runtime.major === requiredMajor)
  if (managedExact) return managedExact
  const exact = environment.runtimes.find((runtime) => runtime.major === requiredMajor)
  if (exact) return exact
  const compatible = environment.runtimes
    .filter((runtime) => runtime.major >= requiredMajor && runtime.major <= requiredMajor + 6)
    .sort((a, b) => a.major - b.major)[0]
  if (compatible) {
    log.warn('Using fallback Java major', { requiredMajor, using: compatible.major })
    return compatible
  }
  throw new AppError(
    'JAVA_MISSING',
    `Java ${requiredMajor} is required but was not found. Download a compatible Java runtime from Settings → Java.`,
    { requiredMajor }
  )
}

export async function javaRuntimeStatus(): Promise<{ managed: Array<{ major: number; path: string; version: string }>; system: JavaRuntimeInfo[] }> {
  const environment = await getJavaEnvironment()
  return { managed: environment.managedRuntimes, system: environment.runtimes.filter((runtime) => runtime.source !== 'managed') }
}

export async function readJavaVersionAt(path: string): Promise<string | null> {
  const probe = await probeJava(path)
  return probe?.version ?? null
}

export async function removeManagedRuntime(major: number): Promise<void> {
  const root = runtimesRoot(settingsService.getDataRoot())
  await rm(join(root, `temurin-${major}`), { recursive: true, force: true })
  const manifest = await readJson<ManagedRuntimeManifest>(managedManifestPath(), { version: 1, runtimes: {} })
  delete manifest.runtimes[String(major)]
  await writeJsonAtomic(managedManifestPath(), manifest)
  javaEnvironmentCache = null
}

export async function ensureManagedRuntimeFile(major: number): Promise<boolean> {
  const path = join(runtimesRoot(settingsService.getDataRoot()), `temurin-${major}`, 'bin', 'javaw.exe')
  try {
    return (await stat(path)).isFile()
  } catch {
    return false
  }
}

export function javaErrorMessage(error: unknown): string {
  return errorMessage(error)
}
