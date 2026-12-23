/* Real Minecraft: Java Edition installation and launching.
 * Uses Mojang metadata, Fabric/Quilt/Forges installers and @xmcl/core for argument generation.
 */
import { spawn as spawnProcess, spawnSync, type ChildProcess, type SpawnOptions } from 'child_process'
import { createWriteStream } from 'fs'
import { readFile, stat } from 'fs/promises'
import { join } from 'path'
import { LaunchPrecheck, Version, launch } from '@xmcl/core'
import type { LaunchOption } from '@xmcl/core'
import type {
  GameExitEvent,
  GameLogEvent,
  GameState,
  JavaProfileData,
  JavaRuntimeInfo,
  LoaderKind,
  LoaderVersionInfo,
  Profile,
  ProfileInstallState,
  VersionManifest
} from '../../shared/types'
import { APP_VERSION, USER_AGENT } from '../../shared/catalog'
import { EVT } from '../../shared/ipc'
import { broadcast, toastKey } from '../broadcast'
import { cacheRoot, javaRoot, profileDir } from '../paths'
import { ensureDir, pathExists, readJson, writeFileAtomic, writeJsonAtomic } from '../util/fs'
import { downloadToFile, fetchJson } from '../util/http'
import { AppError, errorMessage } from '../util/errors'
import { log } from '../util/logger'
import { settingsService } from './settings'
import { installJavaRuntime, resolveJavaForMajor } from './javaRuntime'
import { profileService } from './profiles'
import { accountService, type LaunchSession } from './accounts'
import {
  assertVersionId,
  compareVersionsDescending,
  findVersionMeta,
  getVersionManifest,
  installedVersionJsonPath,
  listInstalledVersionIds,
  readInstalledVersionChain,
  readJavaVersionJson,
  readLocalVersionJson,
  writeLocalVersionJson,
  type JavaVersionJson,
  type LibraryRule,
  type RawLibrary
} from './minecraftMeta'

const RESOURCES_URL = 'https://resources.download.minecraft.net'
const FABRIC_META = 'https://meta.fabricmc.net/v2'
const QUILT_META = 'https://meta.quiltmc.org/v3'
const FORGE_MAVEN = 'https://maven.minecraftforge.net'
const NEOFORGE_MAVEN = 'https://maven.neoforged.net/releases'
const JAVA_CLIENT_ID = '00000000402b5328'
const DOWNLOAD_CONCURRENCY = 6
const LOADER_CACHE_TTL_MS = 10 * 60 * 1000

export interface PrepareProgress {
  stage: string
  detail?: string
  progress: number
  indeterminate?: boolean
}

export interface PrepareOptions {
  onProgress?: (progress: PrepareProgress) => void
  signal?: AbortSignal
}

interface FileTask {
  url: string
  destination: string
  sha1?: string
  size?: number
  label: string
}

interface AssetIndexFile {
  objects: Record<string, { hash: string; size: number }>
  virtual?: boolean
  map_to_resources?: boolean
}

interface RunningGame {
  child: ChildProcess
  profileId: string
  profileName: string
  startedAt: number
  logPath: string
  logStream: ReturnType<typeof createWriteStream>
  stopped: boolean
  exitEmitted: boolean
  recent: string[]
  stdoutRest: string
  stderrRest: string
  stdoutBuffer: string[]
  stderrBuffer: string[]
  flushTimer: NodeJS.Timeout | null
}

let currentGame: RunningGame | null = null
const baseInstallLocks = new Map<string, Promise<JavaVersionJson>>()
const loaderCache = new Map<string, { at: number; items: LoaderVersionInfo[] }>()
const loaderGameCache = new Map<LoaderKind, { at: number; items: string[] }>()

function report(
  options: PrepareOptions,
  stage: string,
  progress: number,
  detail?: string,
  indeterminate?: boolean
): void {
  options.onProgress?.({
    stage,
    progress: Math.min(100, Math.max(0, progress)),
    detail,
    indeterminate
  })
}

function abortIfNeeded(signal?: AbortSignal): void {
  if (signal?.aborted) throw new AppError('CANCELLED', 'The operation was cancelled.')
}

function platformArch(): string {
  switch (process.arch) {
    case 'ia32':
      return 'x86'
    case 'x64':
      return 'x64'
    case 'arm64':
      return 'arm64'
    default:
      return process.arch
  }
}

const ENABLED_FEATURES = new Set(['has_custom_resolution'])

function ruleMatches(rule: LibraryRule): boolean {
  if (rule.os?.name && rule.os.name !== 'windows') return false
  if (rule.os?.arch && rule.os.arch !== platformArch()) return false
  if (rule.features) {
    for (const [feature, expected] of Object.entries(rule.features)) {
      if (expected && !ENABLED_FEATURES.has(feature)) return false
    }
  }
  return true
}

function libraryAllowed(rules?: LibraryRule[]): boolean {
  if (!rules || rules.length === 0) return true
  let allowed = false
  for (const rule of rules) {
    if (ruleMatches(rule)) allowed = rule.action === 'allow'
  }
  return allowed
}

function mavenPath(name: string): string {
  const [coordinates, extension = 'jar'] = name.split('@')
  const parts = coordinates.split(':')
  const [group, artifact, version, classifier] = parts
  if (!group || !artifact || !version) {
    throw new AppError('INVALID_LIBRARY', `Invalid Maven coordinate: ${name}`)
  }
  const file = `${artifact}-${version}${classifier ? `-${classifier}` : ''}.${extension}`
  return `${group.replace(/\./g, '/')}/${artifact}/${version}/${file}`
}

function mavenUrl(base: string | undefined, relativePath: string): string {
  const root = base && base.trim().length > 0 ? base : 'https://libraries.minecraft.net/'
  const normalized = root.endsWith('/') ? root : `${root}/`
  return new URL(relativePath, normalized).toString()
}

function collectLibraryTasks(libraries: RawLibrary[], librariesRoot: string): FileTask[] {
  const tasks: FileTask[] = []
  const seen = new Set<string>()
  const add = (task: FileTask): void => {
    const key = task.destination.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    tasks.push(task)
  }
  for (const library of libraries) {
    if (!libraryAllowed(library.rules)) continue
    const artifact = library.downloads?.artifact
    if (artifact?.url) {
      add({
        url: artifact.url,
        destination: join(librariesRoot, artifact.path),
        sha1: artifact.sha1,
        size: artifact.size,
        label: library.name
      })
    } else if (library.name) {
      const relative = mavenPath(library.name)
      add({
        url: mavenUrl(library.url, relative),
        destination: join(librariesRoot, relative),
        sha1: library.sha1,
        size: library.size,
        label: library.name
      })
    }
    const nativeClassifier = library.natives?.windows
    if (nativeClassifier) {
      const native = library.downloads?.classifiers?.[nativeClassifier]
      if (native?.url) {
        add({
          url: native.url,
          destination: join(librariesRoot, native.path),
          sha1: native.sha1,
          size: native.size,
          label: `${library.name}:${nativeClassifier}`
        })
      }
    }
  }
  return tasks
}

async function downloadFileTasks(
  tasks: FileTask[],
  stage: string,
  span: [number, number],
  options: PrepareOptions
): Promise<void> {
  const missing: Array<{ task: FileTask; index: number }> = []
  let presentBytes = 0
  for (let offset = 0; offset < tasks.length; offset += 48) {
    const batch = tasks.slice(offset, offset + 48)
    const sizes = await Promise.all(
      batch.map(async (task) => {
        try {
          const info = await stat(task.destination)
          if (!info.isFile()) return null
          if (task.size === undefined || info.size === task.size) return info.size
          return null
        } catch {
          return null
        }
      })
    )
    for (let index = 0; index < batch.length; index++) {
      const size = sizes[index]
      if (size === null) missing.push({ task: batch[index], index: missing.length })
      else presentBytes += size
    }
  }
  const totalBytes = presentBytes + missing.reduce((sum, entry) => sum + (entry.task.size ?? 0), 0)
  if (missing.length === 0) {
    report(options, stage, span[1], 'ready')
    return
  }
  report(options, stage, span[0], `0/${missing.length}`, totalBytes === 0)
  let completed = 0
  let completedBytes = 0
  const partial = new Map<number, number>()
  let cursor = 0
  let lastEmit = 0
  const emit = (force = false): void => {
    const now = Date.now()
    if (!force && now - lastEmit < 220) return
    lastEmit = now
    let inflight = 0
    for (const value of partial.values()) inflight += value
    const bytes = completedBytes + inflight
    const ratio = totalBytes > 0 ? Math.min(1, bytes / totalBytes) : completed / missing.length
    report(
      options,
      stage,
      span[0] + (span[1] - span[0]) * ratio,
      `${completed}/${missing.length}`,
      totalBytes === 0
    )
  }
  const internal = new AbortController()
  const signal = options.signal ? AbortSignal.any([options.signal, internal.signal]) : internal.signal
  const worker = async (): Promise<void> => {
    while (true) {
      const index = cursor
      cursor++
      if (index >= missing.length) return
      abortIfNeeded(options.signal)
      const entry = missing[index]
      try {
        await downloadToFile({
          url: entry.task.url,
          destination: entry.task.destination,
          sha1: entry.task.sha1,
          timeoutMs: 15 * 60 * 1000,
          signal,
          onProgress: (received) => {
            partial.set(index, entry.task.size ? Math.min(received, entry.task.size) : received)
            emit()
          }
        })
      } catch (error) {
        internal.abort()
        throw error
      }
      partial.delete(index)
      completed++
      completedBytes +=
        entry.task.size ??
        (await stat(entry.task.destination).catch(() => null))?.size ??
        0
      emit()
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(DOWNLOAD_CONCURRENCY, missing.length) }, () => worker())
  )
  emit(true)
}

async function ensureBaseVersion(
  versionId: string,
  options: PrepareOptions
): Promise<JavaVersionJson> {
  const existing = baseInstallLocks.get(versionId)
  if (existing) return existing
  const task = (async () => {
    const dataRoot = settingsService.getDataRoot()
    const versionDir = join(javaRoot(dataRoot), 'versions', versionId)
    await ensureDir(versionDir)
    report(options, 'manifest', 0, versionId)
    abortIfNeeded(options.signal)
    let json = await readLocalVersionJson(versionId)
    if (!json) {
      const meta = await findVersionMeta(versionId)
      if (!meta?.url) {
        throw new AppError('VERSION_NOT_FOUND', `Minecraft ${versionId} is not available from Mojang.`)
      }
      await downloadToFile({
        url: meta.url,
        destination: installedVersionJsonPath(versionId),
        sha1: meta.sha1,
        timeoutMs: 60000,
        signal: options.signal
      })
      json = await readLocalVersionJson(versionId)
    }
    if (!json) throw new AppError('VERSION_INVALID', `Could not read the metadata for Minecraft ${versionId}.`)
    report(options, 'client', 4, versionId)
    const client = json.downloads?.client
    if (client?.url) {
      const jarPath = join(versionDir, `${versionId}.jar`)
      const info = await stat(jarPath).catch(() => null)
      if (!info || !info.isFile() || (client.size > 0 && info.size !== client.size)) {
        report(options, 'client', 4, versionId)
        await downloadToFile({
          url: client.url,
          destination: jarPath,
          sha1: client.sha1,
          timeoutMs: 20 * 60 * 1000,
          signal: options.signal,
          onProgress: (received, total) => {
            const ratio = total > 0 ? Math.min(1, received / total) : 0
            report(options, 'client', 4 + 6 * ratio, versionId)
          }
        })
      }
    }
    report(options, 'client', 10, versionId)
    return json
  })().finally(() => {
    baseInstallLocks.delete(versionId)
  })
  baseInstallLocks.set(versionId, task)
  return task
}

async function ensureLibraries(
  libraries: RawLibrary[],
  stage: string,
  span: [number, number],
  options: PrepareOptions
): Promise<void> {
  if (libraries.length === 0) {
    report(options, stage, span[1], 'ready')
    return
  }
  const librariesRoot = join(javaRoot(settingsService.getDataRoot()), 'libraries')
  const tasks = collectLibraryTasks(libraries, librariesRoot)
  if (tasks.length === 0) {
    report(options, stage, span[1], 'ready')
    return
  }
  await downloadFileTasks(tasks, stage, span, options)
}

async function ensureAssets(
  version: JavaVersionJson,
  versionId: string,
  options: PrepareOptions,
  span: [number, number]
): Promise<void> {
  const ref = version.assetIndex
  if (!ref) {
    report(options, 'assets', span[1], 'ready')
    return
  }
  const dataRoot = settingsService.getDataRoot()
  const assetsRoot = join(javaRoot(dataRoot), 'assets')
  const indexPath = join(assetsRoot, 'indexes', `${ref.id}.json`)
  await ensureDir(join(assetsRoot, 'indexes'))
  const existing = await stat(indexPath).catch(() => null)
  if (!existing || !existing.isFile() || (ref.size > 0 && existing.size !== ref.size)) {
    report(options, 'assets', span[0], `index ${ref.id}`)
    await downloadToFile({
      url: ref.url,
      destination: indexPath,
      sha1: ref.sha1,
      timeoutMs: 120000,
      signal: options.signal
    })
  }
  const index = await readJson<AssetIndexFile | null>(indexPath, null)
  if (!index?.objects) {
    throw new AppError('ASSET_INDEX_INVALID', `The asset index for Minecraft ${versionId} could not be read.`)
  }
  const tasks: FileTask[] = Object.entries(index.objects).map(([name, object]) => {
    const prefix = object.hash.slice(0, 2)
    return {
      url: `${RESOURCES_URL}/${prefix}/${object.hash}`,
      destination: join(assetsRoot, 'objects', prefix, object.hash),
      sha1: object.hash,
      size: object.size,
      label: name
    }
  })
  report(options, 'assets', span[0] + (span[1] - span[0]) * 0.03, `0/${tasks.length}`)
  await downloadFileTasks(tasks, 'assets', [span[0] + (span[1] - span[0]) * 0.03, span[1]], options)
}

async function ensureJavaRuntime(
  requiredMajor: number,
  customPath: string | undefined,
  options: PrepareOptions,
  span: [number, number]
): Promise<JavaRuntimeInfo> {
  report(options, 'java', span[0], `Java ${requiredMajor}`)
  if (customPath) {
    const runtime = await resolveJavaForMajor(requiredMajor, customPath)
    report(options, 'java', span[1], runtime.version)
    return runtime
  }
  try {
    const runtime = await resolveJavaForMajor(requiredMajor)
    report(options, 'java', span[1], runtime.version)
    return runtime
  } catch (error) {
    if (!(error instanceof AppError) || error.code !== 'JAVA_MISSING') throw error
  }
  report(options, 'java', span[0], `Java ${requiredMajor}`, true)
  const runtime = await installJavaRuntime(
    requiredMajor,
    (progress) => {
      if (progress.stage === 'download') {
        const ratio = progress.total && progress.received ? Math.min(1, progress.received / progress.total) : 0
        report(
          options,
          'java',
          span[0] + (span[1] - span[0]) * 0.82 * ratio,
          `Java ${requiredMajor}`,
          !progress.total
        )
      } else {
        report(
          options,
          'java',
          span[0] + (span[1] - span[0]) * (progress.stage === 'extract' ? 0.85 : 0.96),
          `Java ${requiredMajor}`,
          true
        )
      }
    },
    options.signal
  )
  report(options, 'java', span[1], runtime.version)
  return runtime
}

function loaderLabel(kind: LoaderKind): string {
  switch (kind) {
    case 'fabric':
      return 'Fabric'
    case 'forge':
      return 'Forge'
    case 'neoforge':
      return 'NeoForge'
    case 'quilt':
      return 'Quilt'
    default:
      return 'Vanilla'
  }
}

function consoleJavaPath(path: string): string {
  return path.replace(/javaw\.exe$/i, 'java.exe')
}

async function runInstaller(
  javaPath: string,
  installerPath: string,
  options: PrepareOptions,
  onLine: (line: string) => void
): Promise<void> {
  const dataRoot = settingsService.getDataRoot()
  const target = javaRoot(dataRoot)
  await ensureDir(target)
  const launcherProfiles = join(target, 'launcher_profiles.json')
  if (!(await pathExists(launcherProfiles))) {
    await writeJsonAtomic(launcherProfiles, {
      profiles: {},
      settings: { enableSnapshots: false, enableAdvanced: false },
      version: 3
    })
  }
  await new Promise<void>((resolve, reject) => {
    const child = spawnProcess(consoleJavaPath(javaPath), ['-jar', installerPath, '--installClient', target], {
      cwd: target,
      windowsHide: true,
      env: { ...process.env }
    })
    let finished = false
    const timeout = setTimeout(() => {
      if (finished) return
      finished = true
      void killTree(child)
      reject(new AppError('LOADER_INSTALL_TIMEOUT', 'The loader installer took too long and was stopped.'))
    }, 20 * 60 * 1000)
    const onAbort = (): void => {
      if (finished) return
      finished = true
      clearTimeout(timeout)
      void killTree(child)
      reject(new AppError('CANCELLED', 'The loader installation was cancelled.'))
    }
    options.signal?.addEventListener('abort', onAbort, { once: true })
    const feed = (chunk: Buffer): void => {
      for (const line of chunk.toString('utf8').split(/\r?\n/)) {
        const trimmed = line.trim()
        if (trimmed) onLine(trimmed)
      }
    }
    child.stdout?.on('data', feed)
    child.stderr?.on('data', feed)
    child.on('error', (error) => {
      if (finished) return
      finished = true
      clearTimeout(timeout)
      options.signal?.removeEventListener('abort', onAbort)
      reject(new AppError('LOADER_INSTALL_FAILED', `The loader installer could not run: ${errorMessage(error)}`))
    })
    child.on('exit', (code) => {
      if (finished) return
      finished = true
      clearTimeout(timeout)
      options.signal?.removeEventListener('abort', onAbort)
      if (code === 0) resolve()
      else reject(new AppError('LOADER_INSTALL_FAILED', `The loader installer exited with code ${code}.`))
    })
  })
}

async function findInstalledLoaderVersion(
  baseVersion: string,
  kind: LoaderKind,
  expected: string | undefined
): Promise<string | null> {
  const ids = await listInstalledVersionIds()
  let best: { id: string; score: number } | null = null
  for (const id of ids) {
    const json = await readLocalVersionJson(id)
    if (!json) continue
    const lower = id.toLowerCase()
    const mainClass = String(json.mainClass ?? '').toLowerCase()
    const isNeoForge = lower.includes('neoforge') || mainClass.includes('neoforged')
    const isForge = !isNeoForge && (lower.includes('forge') || mainClass.includes('minecraftforge'))
    if (kind === 'forge' && !isForge) continue
    if (kind === 'neoforge' && !isNeoForge) continue
    const inherits = String(json.inheritsFrom ?? '')
    const matchesBase =
      inherits === baseVersion ||
      lower.includes(baseVersion.toLowerCase()) ||
      String((json as { clientVersion?: string }).clientVersion ?? '') === baseVersion
    if (!matchesBase) continue
    let score = 0
    if (inherits === baseVersion) score += 4
    if (expected && (lower.includes(expected.toLowerCase()) || JSON.stringify(json).includes(expected))) {
      score += 10
    }
    if (lower.startsWith(baseVersion.toLowerCase())) score += 2
    if (!best || score > best.score || (score === best.score && compareVersionsDescending(id, best.id) < 0)) {
      best = { id, score }
    }
  }
  return best?.id ?? null
}

async function ensureLoader(
  profile: Profile,
  java: JavaProfileData,
  runtime: JavaRuntimeInfo,
  options: PrepareOptions,
  span: [number, number]
): Promise<string> {
  if (java.loader === 'vanilla') return java.versionId
  const expected = java.loaderVersion
  if (!expected) {
    throw new AppError('LOADER_VERSION_REQUIRED', `Choose a ${loaderLabel(java.loader)} version for this profile.`)
  }
  if (java.resolvedVersionId) {
    const existing = await readLocalVersionJson(java.resolvedVersionId)
    if (existing) return java.resolvedVersionId
  }
  if (java.loader === 'fabric' || java.loader === 'quilt') {
    report(options, 'loader', span[0], `${loaderLabel(java.loader)} ${expected}`)
    const base =
      java.loader === 'fabric'
        ? `${FABRIC_META}/versions/loader/${encodeURIComponent(java.versionId)}/${encodeURIComponent(expected)}/profile/json`
        : `${QUILT_META}/versions/loader/${encodeURIComponent(java.versionId)}/${encodeURIComponent(expected)}/profile/json`
    const json = await fetchJson<JavaVersionJson>(base, { timeoutMs: 30000 })
    if (!json?.id || !Array.isArray(json.libraries)) {
      throw new AppError('LOADER_METADATA_INVALID', `${loaderLabel(java.loader)} returned invalid loader metadata.`)
    }
    await writeLocalVersionJson(json.id, json)
    await ensureLibraries(json.libraries, 'loader', [span[0] + 1, span[1] - 1], options)
    return json.id
  }

  const alreadyInstalled = await findInstalledLoaderVersion(java.versionId, java.loader, expected)
  if (alreadyInstalled) return alreadyInstalled

  const dataRoot = settingsService.getDataRoot()
  const installerDir = join(cacheRoot(dataRoot), 'installers')
  await ensureDir(installerDir)
  let installerUrl: string
  let installerName: string
  if (java.loader === 'forge') {
    const full = expected.startsWith(`${java.versionId}-`) ? expected : `${java.versionId}-${expected}`
    installerName = `forge-${full}-installer.jar`
    installerUrl = `${FORGE_MAVEN}/net/minecraftforge/forge/${full}/${installerName}`
  } else {
    installerName = `neoforge-${expected}-installer.jar`
    installerUrl = `${NEOFORGE_MAVEN}/net/neoforged/neoforge/${expected}/${installerName}`
  }
  const installerPath = join(installerDir, installerName)
  if (!(await pathExists(installerPath))) {
    report(options, 'loader', span[0], `${loaderLabel(java.loader)} ${expected}`)
    await downloadToFile({
      url: installerUrl,
      destination: installerPath,
      timeoutMs: 10 * 60 * 1000,
      signal: options.signal,
      onProgress: (received, total) => {
        const ratio = total > 0 ? Math.min(1, received / total) : 0
        report(options, 'loader', span[0] + (span[1] - span[0]) * 0.1 * ratio, `${loaderLabel(java.loader)} ${expected}`, !total)
      }
    })
  }
  report(options, 'loader', span[0] + (span[1] - span[0]) * 0.1, `${loaderLabel(java.loader)} ${expected}`, true)
  let lastLine = ''
  await runInstaller(consoleJavaPath(runtime.path), installerPath, options, (line) => {
    if (line !== lastLine) {
      lastLine = line
      report(
        options,
        'loader',
        span[0] + (span[1] - span[0]) * 0.7,
        line.slice(0, 160),
        true
      )
    }
  })
  const installed = await findInstalledLoaderVersion(java.versionId, java.loader, expected)
  if (!installed) {
    throw new AppError(
      'LOADER_INSTALL_FAILED',
      `${loaderLabel(java.loader)} finished but no matching version was found. ${lastLine.slice(0, 200)}`
    )
  }
  const installedJson = await readLocalVersionJson(installed)
  if (installedJson?.libraries?.length) {
    await ensureLibraries(installedJson.libraries, 'loader', [span[0] + (span[1] - span[0]) * 0.8, span[1]], options)
  }
  return installed
}

export async function prepareProfile(profile: Profile, options: PrepareOptions = {}): Promise<ProfileInstallState> {
  if (profile.edition !== 'java' || !profile.java) {
    throw new AppError('NOT_JAVA_PROFILE', 'This profile is not a Minecraft: Java Edition profile.')
  }
  const java = profile.java
  assertVersionId(java.versionId)
  report(options, 'manifest', 0, java.versionId)
  const baseJson = await ensureBaseVersion(java.versionId, options)
  await ensureLibraries(baseJson.libraries ?? [], 'libraries', [10, 30], options)
  await ensureAssets(baseJson, java.versionId, options, [30, 80])
  const requiredJava = baseJson.javaVersion?.majorVersion ?? 8
  const runtime = await ensureJavaRuntime(requiredJava, java.javaPath, options, [80, 90])
  let resolvedVersionId = java.loader === 'vanilla' ? java.versionId : java.resolvedVersionId
  if (java.loader !== 'vanilla') {
    abortIfNeeded(options.signal)
    resolvedVersionId = await ensureLoader(profile, java, runtime, options, [90, 97])
  }
  report(options, 'verify', 98, 'ready')
  if (resolvedVersionId !== java.resolvedVersionId) {
    await profileService.update(profile.id, { java: { resolvedVersionId } })
  }
  const state = await profileService.status(profile.id)
  report(options, 'ready', 100, resolvedVersionId ?? java.versionId)
  log.info('Profile prepared', {
    profile: profile.id,
    version: java.versionId,
    loader: java.loader,
    resolvedVersionId,
    ready: state.ready
  })
  return state
}

export async function listJavaVersions(force = false): Promise<{ manifest: VersionManifest; installedVersions: string[] }> {
  const manifest = await getVersionManifest(force)
  const installedVersions = await listInstalledVersionIds()
  return { manifest, installedVersions }
}

async function fetchText(url: string): Promise<string> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 25000)
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/xml,text/plain,*/*' },
      signal: controller.signal
    })
    if (!response.ok) {
      throw new AppError('HTTP_ERROR', `HTTP ${response.status} while loading ${new URL(url).host}.`)
    }
    return await response.text()
  } finally {
    clearTimeout(timeout)
  }
}

function parseMavenVersions(xml: string): string[] {
  const versions: string[] = []
  const regex = /<version>([^<]+)<\/version>/g
  let match: RegExpExecArray | null
  while ((match = regex.exec(xml)) !== null) versions.push(match[1].trim())
  return versions
}

export async function listLoaderVersions(kind: LoaderKind, minecraftVersion: string): Promise<LoaderVersionInfo[]> {
  assertVersionId(minecraftVersion)
  if (kind === 'vanilla') return []
  const cacheKey = `${kind}:${minecraftVersion}`
  const cached = loaderCache.get(cacheKey)
  if (cached && Date.now() - cached.at < LOADER_CACHE_TTL_MS) return cached.items

  let items: LoaderVersionInfo[] = []
  if (kind === 'fabric') {
    const entries = await fetchJson<Array<{ loader: { version: string; stable?: boolean } }>>(
      `${FABRIC_META}/versions/loader/${encodeURIComponent(minecraftVersion)}`,
      { timeoutMs: 25000 }
    )
    items = entries
      .filter((entry) => entry?.loader?.version)
      .map((entry) => ({
        kind,
        version: entry.loader.version,
        label: `Fabric ${entry.loader.version}`,
        stable: entry.loader.stable ?? !/beta|alpha|pre|rc/i.test(entry.loader.version),
        minecraftVersion
      }))
  } else if (kind === 'quilt') {
    const entries = await fetchJson<Array<{ loader: { version: string; stable?: boolean } }>>(
      `${QUILT_META}/versions/loader/${encodeURIComponent(minecraftVersion)}`,
      { timeoutMs: 25000 }
    )
    items = entries
      .filter((entry) => entry?.loader?.version)
      .map((entry) => ({
        kind,
        version: entry.loader.version,
        label: `Quilt ${entry.loader.version}`,
        stable: entry.loader.stable ?? !/beta|alpha|pre|rc/i.test(entry.loader.version),
        minecraftVersion
      }))
  } else if (kind === 'forge') {
    const [xml, promoResponse] = await Promise.all([
      fetchText(`${FORGE_MAVEN}/net/minecraftforge/forge/maven-metadata.xml`),
      fetchJson<{ promos?: Record<string, string> }>(
        'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json',
        { timeoutMs: 20000, retries: 0 }
      ).catch((): { promos: Record<string, string> } => ({ promos: {} }))
    ])
    const promos = promoResponse.promos ?? {}
    const prefix = `${minecraftVersion}-`
    items = parseMavenVersions(xml)
      .filter((version) => version.startsWith(prefix))
      .map((full) => {
        const version = full.slice(prefix.length)
        const recommended = promos[`${minecraftVersion}-recommended`] === version
        const latest = promos[`${minecraftVersion}-latest`] === version
        return {
          kind,
          version,
          label: recommended ? 'Recommended' : latest ? 'Latest' : undefined,
          stable: !/beta|alpha/i.test(version),
          minecraftVersion
        }
      })
  } else {
    const xml = await fetchText(`${NEOFORGE_MAVEN}/net/neoforged/neoforge/maven-metadata.xml`)
    const expectedPrefix = minecraftVersion.startsWith('1.') ? minecraftVersion.slice(2) : minecraftVersion
    items = parseMavenVersions(xml)
      .filter((version) => version === expectedPrefix || version.startsWith(`${expectedPrefix}.`))
      .map((version) => ({
        kind,
        version,
        label: `NeoForge ${version}`,
        stable: !/beta|alpha/i.test(version),
        minecraftVersion
      }))
  }
  items.sort((a, b) => compareVersionsDescending(a.version, b.version))
  items = items.slice(0, 120)
  loaderCache.set(cacheKey, { at: Date.now(), items })
  return items
}

/** Minecraft versions that have a downloadable version for the given loader. */
export async function listLoaderGameVersions(kind: LoaderKind): Promise<string[]> {
  if (kind === 'vanilla') return []
  const cached = loaderGameCache.get(kind)
  if (cached && Date.now() - cached.at < LOADER_CACHE_TTL_MS) return cached.items
  let items: string[] = []
  if (kind === 'fabric' || kind === 'quilt') {
    const base = kind === 'fabric' ? FABRIC_META : QUILT_META
    const entries = await fetchJson<Array<{ version?: string }>>(`${base}/versions/game`, {
      timeoutMs: 25000
    })
    items = entries.map((entry) => entry?.version ?? '').filter(Boolean)
  } else {
    const xml = await fetchText(
      kind === 'forge'
        ? `${FORGE_MAVEN}/net/minecraftforge/forge/maven-metadata.xml`
        : `${NEOFORGE_MAVEN}/net/neoforged/neoforge/maven-metadata.xml`
    )
    const loaderVersions = parseMavenVersions(xml)
    const manifest = await getVersionManifest()
    items = manifest.versions
      .map((entry) => entry.id)
      .filter((id) => {
        if (kind === 'forge') {
          return loaderVersions.some((entry) => entry === id || entry.startsWith(`${id}-`))
        }
        const expectedPrefix = id.startsWith('1.') ? id.slice(2) : id
        return loaderVersions.some(
          (entry) => entry === expectedPrefix || entry.startsWith(`${expectedPrefix}.`)
        )
      })
  }
  items = [...new Set(items)]
  loaderGameCache.set(kind, { at: Date.now(), items })
  return items
}

export function getGameState(): GameState {
  if (!currentGame) {
    return { running: false, edition: null, profileId: null, startedAt: null, pid: null }
  }
  return {
    running: true,
    edition: 'java',
    profileId: currentGame.profileId,
    profileName: currentGame.profileName,
    startedAt: currentGame.startedAt,
    pid: currentGame.child.pid ?? null
  }
}

function splitJvmArgs(input: string): string[] {
  const args: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null
  for (const character of input) {
    if (quote) {
      if (character === quote) quote = null
      else current += character
      continue
    }
    if (character === '"' || character === "'") {
      quote = character
      continue
    }
    if (/\s/.test(character)) {
      if (current) {
        args.push(current)
        current = ''
      }
      continue
    }
    current += character
  }
  if (current) args.push(current)
  return args
}

function patchAuthArguments(argument: string, session: LaunchSession): string {
  return argument
    .replace(/\$\{clientid\}/g, JAVA_CLIENT_ID)
    .replace(/\$\{auth_xuid\}/g, session.xuid ?? '0')
    .replace(/\$\{user_type\}/g, session.userType)
}

function queueLogLine(game: RunningGame, stream: 'stdout' | 'stderr', line: string): void {
  const clean = line.replace(/\u0000/g, '').trimEnd()
  if (!clean) return
  game.logStream.write(`${clean}\n`)
  game.recent.push(clean)
  if (game.recent.length > 160) game.recent.shift()
  if (stream === 'stdout') game.stdoutBuffer.push(clean)
  else game.stderrBuffer.push(clean)
  if (game.flushTimer) return
  game.flushTimer = setTimeout(() => {
    game.flushTimer = null
    flushGameLog(game)
  }, 150)
}

function flushGameLog(game: RunningGame): void {
  const send = (stream: 'stdout' | 'stderr', lines: string[]): void => {
    if (lines.length === 0) return
    const payload: GameLogEvent = { profileId: game.profileId, edition: 'java', lines: lines.splice(0), stream }
    broadcast(EVT.gameLog, payload)
  }
  send('stdout', game.stdoutBuffer)
  send('stderr', game.stderrBuffer)
}

function attachProcessLogging(game: RunningGame): void {
  const feed = (stream: 'stdout' | 'stderr', chunk: Buffer): void => {
    const restKey = stream === 'stdout' ? 'stdoutRest' : 'stderrRest'
    const combined = game[restKey] + chunk.toString('utf8')
    const parts = combined.split(/\r?\n/)
    game[restKey] = parts.pop() ?? ''
    for (const line of parts) queueLogLine(game, stream, line)
  }
  game.child.stdout?.on('data', (chunk: Buffer) => feed('stdout', chunk))
  game.child.stderr?.on('data', (chunk: Buffer) => feed('stderr', chunk))
}

async function killTree(child: ChildProcess): Promise<void> {
  if (!child.pid) {
    child.kill()
    return
  }
  if (process.platform === 'win32') {
    await new Promise<void>((resolve) => {
      const killer = spawnProcess('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true })
      killer.on('exit', () => resolve())
      killer.on('error', () => resolve())
      setTimeout(resolve, 6000)
    })
  } else {
    child.kill('SIGTERM')
  }
}

function finalizeGame(game: RunningGame, code: number | null, signal: string | null, spawnError?: Error): void {
  if (game.exitEmitted) return
  game.exitEmitted = true
  if (game.flushTimer) {
    clearTimeout(game.flushTimer)
    game.flushTimer = null
  }
  if (game.stdoutRest.trim()) queueLogLine(game, 'stdout', game.stdoutRest)
  if (game.stderrRest.trim()) queueLogLine(game, 'stderr', game.stderrRest)
  game.stdoutRest = ''
  game.stderrRest = ''
  flushGameLog(game)
  try {
    game.logStream.end()
  } catch {
    /* ignore */
  }
  if (currentGame === game) currentGame = null
  const duration = Date.now() - game.startedAt
  void profileService.recordPlayEnd(game.profileId, duration).catch((error) => {
    log.warn('Could not record play time', error)
  })
  const crashed = !game.stopped && Boolean(spawnError || signal || (code !== null && code !== 0))
  const payload: GameExitEvent = {
    profileId: game.profileId,
    edition: 'java',
    code,
    crashed,
    logPath: game.logPath
  }
  broadcast(EVT.gameState, getGameState())
  broadcast(EVT.gameExit, payload)
  if (game.stopped) {
    log.info('Minecraft stopped by user', { profile: game.profileId })
  } else if (crashed) {
    const tail = game.recent.slice(-8).join(' ')
    log.error('Minecraft crashed', { profile: game.profileId, code, signal, tail: tail.slice(0, 800) })
    toastKey('error', 'toast.gameCrashed', 'toast.gameCrashedBody')
  } else {
    log.info('Minecraft closed', { profile: game.profileId, code, duration })
    toastKey('info', 'toast.gameClosed', undefined, { name: game.profileName })
  }
}

export async function launchJavaProfile(profile: Profile, options: PrepareOptions = {}): Promise<void> {
  if (currentGame) {
    throw new AppError('GAME_RUNNING', 'Minecraft is already running.')
  }
  if (profile.edition !== 'java' || !profile.java) {
    throw new AppError('NOT_JAVA_PROFILE', 'This profile is not a Minecraft: Java Edition profile.')
  }
  const prepared = await prepareProfile(profile, options)
  const freshProfile = await profileService.get(profile.id)
  const java = freshProfile.java
  if (!java) throw new AppError('PROFILE_INVALID', 'The Java profile configuration is missing.')
  if (!prepared.ready) {
    throw new AppError(
      'PROFILE_NOT_READY',
      `The profile is not ready yet (${prepared.missing.join(', ')}). Open the profile and try again.`
    )
  }
  const resolvedId = java.resolvedVersionId ?? java.versionId
  const requirements = await readInstalledVersionChain(resolvedId)
  const runtime = await resolveJavaForMajor(requirements.javaMajor, java.javaPath)
  const session = await accountService.getLaunchSession()
  const dataRoot = settingsService.getDataRoot()
  const gameDir = join(profileDir(dataRoot, profile.id), 'game')
  await ensureDir(gameDir)
  const logsDir = join(profileDir(dataRoot, profile.id), 'logs')
  await ensureDir(logsDir)
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const logPath = join(logsDir, `pleton-${stamp}.log`)
  const logStream = createWriteStream(logPath, { flags: 'a' })
  logStream.on('error', () => undefined)
  logStream.write(
    `PLETON ${APP_VERSION} — ${new Date().toISOString()}\nProfile: ${freshProfile.name} (${resolvedId})\nAccount: ${session.name}\n\n`
  )

  const extraJvmArgs = splitJvmArgs(java.jvmArgs ?? '')
  const javaRootPath = javaRoot(dataRoot)
  const nativeRoot = join(profileDir(dataRoot, profile.id), 'natives')
  const resolvedVersion = await Version.parse(javaRootPath, resolvedId)
  // Modern Minecraft versions ship native libraries as classpath artifacts and expect
  // the launcher to pre-create the JNA/LWJGL/Netty working directories.
  await Promise.all(
    ['java', 'jna', 'lwjgl', 'netty'].map((folder) => ensureDir(join(nativeRoot, folder)))
  )
  const nativeClassPaths = resolvedVersion.libraries
    .filter((library) => library.isNative && library.download?.path)
    .map((library) => join(javaRootPath, 'libraries', ...library.download.path.split('/')))

  const start = Date.now()
  let child: ChildProcess
  try {
    const launchOptions: LaunchOption = {
      gamePath: gameDir,
      resourcePath: javaRootPath,
      javaPath: consoleJavaPath(runtime.path),
      version: resolvedVersion,
      accessToken: session.accessToken,
      gameProfile: { name: session.name, id: session.uuid },
      userType: (session.userType === 'msa' ? 'msa' : 'legacy') as 'legacy',
      minMemory: 512,
      maxMemory: java.memoryMb,
      extraJVMArgs: extraJvmArgs,
      extraClassPaths: nativeClassPaths,
      resolution: java.resolution.fullscreen
        ? { fullscreen: true }
        : { width: java.resolution.width, height: java.resolution.height },
      nativeRoot,
      launcherName: 'PLETON',
      launcherBrand: APP_VERSION,
      versionType: 'release',
      prechecks: [
        async (folder, version) => {
          const missing: string[] = []
          if (!(await pathExists(folder.getVersionJar(version.minecraftVersion)))) {
            missing.push(`versions/${version.minecraftVersion}/${version.minecraftVersion}.jar`)
          }
          for (const library of version.libraries) {
            if (!(await pathExists(folder.getLibraryByPath(library.download.path)))) missing.push(library.name)
          }
          if (version.assets && !(await pathExists(folder.getAssetsIndex(version.assets)))) {
            missing.push(`assets/indexes/${version.assets}.json`)
          }
          if (missing.length > 0) {
            throw new AppError(
              'INSTALL_INCOMPLETE',
              `The installation is incomplete (${missing.slice(0, 4).join(', ')}). Prepare the profile again.`
            )
          }
        },
        LaunchPrecheck.checkNatives,
        LaunchPrecheck.linkAssets
      ],
      spawn: (command: string, args: ReadonlyArray<string> = [], spawnOptions: SpawnOptions = {}) => {
        const patched = args.map((argument) => patchAuthArguments(argument, session))
        return spawnProcess(consoleJavaPath(command), patched, {
          ...spawnOptions,
          cwd: gameDir,
          windowsHide: true,
          env: { ...process.env, ...(spawnOptions.env ?? {}) }
        })
      }
    }
    child = await launch(launchOptions)
  } catch (error) {
    try {
      logStream.write(`\n[PLETON] Launch failed: ${errorMessage(error)}\n`)
      logStream.end()
    } catch {
      /* ignore */
    }
    if (error instanceof AppError) throw error
    const launchError = error as { error?: string; message?: string }
    if (launchError?.error === 'MissingLibraries') {
      throw new AppError('INSTALL_INCOMPLETE', 'Some game libraries are missing. Prepare the profile again.')
    }
    if (launchError?.error === 'CorruptedVersionJar') {
      throw new AppError('CORRUPTED_VERSION', 'The Minecraft client jar is corrupted. Prepare the profile again.')
    }
    throw new AppError('LAUNCH_FAILED', `Minecraft could not start: ${errorMessage(error)}`)
  }

  const game: RunningGame = {
    child,
    profileId: freshProfile.id,
    profileName: freshProfile.name,
    startedAt: start,
    logPath,
    logStream,
    stopped: false,
    exitEmitted: false,
    recent: [],
    stdoutRest: '',
    stderrRest: '',
    stdoutBuffer: [],
    stderrBuffer: [],
    flushTimer: null
  }
  currentGame = game
  attachProcessLogging(game)
  child.on('error', (error) => finalizeGame(game, null, null, error))
  child.on('exit', (code, signal) => finalizeGame(game, code, signal ?? null))
  broadcast(EVT.gameState, getGameState())
  toastKey('success', 'toast.gameStarted', undefined, { name: freshProfile.name })
  log.info('Minecraft launched', {
    profile: freshProfile.id,
    version: resolvedId,
    pid: child.pid ?? null,
    java: runtime.path,
    account: session.name,
    userType: session.userType
  })
  void profileService.recordPlayStart(freshProfile.id).catch((error) => {
    log.warn('Could not record play start', error)
  })
  try {
    logStream.write(`[PLETON] Java: ${runtime.path}\n[PLETON] Version: ${resolvedId}\n[PLETON] PID: ${child.pid ?? 'unknown'}\n\n`)
  } catch {
    /* ignore */
  }
}

export async function stopGame(): Promise<void> {
  const game = currentGame
  if (!game) return
  game.stopped = true
  if (game.flushTimer) {
    clearTimeout(game.flushTimer)
    game.flushTimer = null
  }
  await killTree(game.child)
  // The exit event normally finalizes the game; this is a safety net for hung processes.
  await new Promise((resolve) => setTimeout(resolve, 500))
  if (currentGame === game && !game.exitEmitted) {
    game.child.kill()
  }
}

export function terminateGameSync(): void {
  if (!currentGame?.child.pid) return
  try {
    spawnSync('taskkill', ['/pid', String(currentGame.child.pid), '/T', '/F'], { windowsHide: true })
  } catch {
    /* best effort on shutdown */
  }
}
