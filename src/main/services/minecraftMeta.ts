/* Mojang version metadata: manifest, version JSON cache and local install inspection. */
import { join } from 'path'
import type { JavaVersionInfo, VersionManifest } from '../../shared/types'
import { VERSION_MANIFEST_URL } from '../../shared/catalog'
import { cacheRoot, javaRoot } from '../paths'
import { ensureDir, pathExists, readJson, writeJsonAtomic } from '../util/fs'
import { fetchJson } from '../util/http'
import { AppError, errorMessage } from '../util/errors'
import { settingsService } from './settings'

export interface LibraryRule {
  action: 'allow' | 'disallow'
  os?: { name?: string; version?: string; arch?: string }
  features?: Record<string, boolean>
}

export interface LibraryDownload {
  path: string
  sha1?: string
  size?: number
  url: string
}

export interface RawLibrary {
  name: string
  downloads?: {
    artifact?: LibraryDownload
    classifiers?: Record<string, LibraryDownload>
  }
  natives?: Record<string, string>
  rules?: LibraryRule[]
  extract?: { exclude?: string[] }
  /** Maven base url for loader-provided libraries (Fabric/Quilt). */
  url?: string
  sha1?: string
  md5?: string
  size?: number
}

export interface AssetIndexRef {
  id: string
  sha1: string
  size: number
  totalSize?: number
  url: string
  virtual?: boolean
  map_to_resources?: boolean
}

export interface JavaVersionJson {
  id: string
  type?: string
  mainClass?: string
  inheritsFrom?: string
  assets?: string
  assetIndex?: AssetIndexRef
  downloads?: {
    client?: { sha1: string; size: number; url: string }
    server?: { sha1: string; size: number; url: string }
    [key: string]: { sha1?: string; size?: number; url?: string } | undefined
  }
  libraries?: RawLibrary[]
  javaVersion?: { component: string; majorVersion: number }
  logging?: Record<string, unknown>
  arguments?: { game: unknown[]; jvm: unknown[] }
  minecraftArguments?: string
  releaseTime?: string
  time?: string
  minimumLauncherVersion?: number
  [key: string]: unknown
}

interface RawManifest {
  latest: { release: string; snapshot: string }
  versions: Array<{
    id: string
    type: string
    releaseTime: string
    url: string
    sha1?: string
  }>
}

const MANIFEST_TTL_MS = 20 * 60 * 1000
const MANIFEST_DISK_TTL_MS = 6 * 60 * 60 * 1000

const manifestMemory = new Map<string, { value: VersionManifest; fetchedAt: number }>()

function manifestCachePath(dataRoot: string): string {
  return join(cacheRoot(dataRoot), 'meta', 'version_manifest_v2.json')
}

function versionCachePath(dataRoot: string, id: string): string {
  return join(cacheRoot(dataRoot), 'meta', 'versions', `${id}.json`)
}

export function installedVersionJsonPath(versionId: string): string {
  return join(javaRoot(settingsService.getDataRoot()), 'versions', versionId, `${versionId}.json`)
}

export function installedVersionJarPath(versionId: string): string {
  return join(javaRoot(settingsService.getDataRoot()), 'versions', versionId, `${versionId}.jar`)
}

export function assertVersionId(value: string): string {
  if (!/^[A-Za-z0-9._+-]{1,80}$/.test(value)) {
    throw new AppError('INVALID_VERSION', 'Invalid Minecraft version id.')
  }
  return value
}

export async function getVersionManifest(force = false): Promise<VersionManifest> {
  const dataRoot = settingsService.getDataRoot()
  const cachedMemory = manifestMemory.get(dataRoot)
  if (!force && cachedMemory && Date.now() - cachedMemory.fetchedAt < MANIFEST_TTL_MS) {
    return cachedMemory.value
  }
  const cacheFile = manifestCachePath(dataRoot)
  const disk = await readJson<VersionManifest | null>(cacheFile, null)
  if (
    !force &&
    disk &&
    Array.isArray(disk.versions) &&
    disk.versions.length > 0 &&
    Date.now() - Number(disk.fetchedAt ?? 0) < MANIFEST_DISK_TTL_MS
  ) {
    manifestMemory.set(dataRoot, { value: disk, fetchedAt: disk.fetchedAt })
    return disk
  }
  try {
    const raw = await fetchJson<RawManifest>(VERSION_MANIFEST_URL, { timeoutMs: 30000, retries: 2 })
    if (!raw?.latest?.release || !Array.isArray(raw.versions) || raw.versions.length === 0) {
      throw new AppError('MANIFEST_INVALID', 'Mojang returned an invalid version manifest.')
    }
    const manifest: VersionManifest = {
      latest: { release: raw.latest.release, snapshot: raw.latest.snapshot },
      versions: raw.versions.map((entry) => ({
        id: entry.id,
        type: entry.type,
        releaseTime: entry.releaseTime,
        url: entry.url,
        sha1: entry.sha1
      })),
      fetchedAt: Date.now()
    }
    await ensureDir(join(cacheRoot(dataRoot), 'meta'))
    await writeJsonAtomic(cacheFile, manifest)
    manifestMemory.set(dataRoot, { value: manifest, fetchedAt: manifest.fetchedAt })
    return manifest
  } catch (error) {
    if (disk && Array.isArray(disk.versions) && disk.versions.length > 0) {
      manifestMemory.set(dataRoot, { value: disk, fetchedAt: disk.fetchedAt ?? 0 })
      return disk
    }
    throw error instanceof AppError
      ? error
      : new AppError('MANIFEST_UNAVAILABLE', `Could not load the Minecraft version list: ${errorMessage(error)}`)
  }
}

export async function findVersionMeta(versionId: string): Promise<JavaVersionInfo | null> {
  const manifest = await getVersionManifest()
  return manifest.versions.find((entry) => entry.id === versionId) ?? null
}

/** Read the raw version JSON from the local install, falling back to a cached Mojang copy. */
export async function readJavaVersionJson(versionId: string): Promise<JavaVersionJson> {
  assertVersionId(versionId)
  const localPath = installedVersionJsonPath(versionId)
  if (await pathExists(localPath)) {
    const local = await readJson<JavaVersionJson | null>(localPath, null)
    if (local?.id) return local
  }
  const dataRoot = settingsService.getDataRoot()
  const cachedPath = versionCachePath(dataRoot, versionId)
  const cached = await readJson<JavaVersionJson | null>(cachedPath, null)
  if (cached?.id) return cached
  const meta = await findVersionMeta(versionId)
  if (!meta?.url) {
    throw new AppError('VERSION_NOT_FOUND', `Minecraft version ${versionId} is not available from Mojang.`)
  }
  const json = await fetchJson<JavaVersionJson>(meta.url, { timeoutMs: 25000 })
  if (!json?.id) {
    throw new AppError('VERSION_INVALID', `Mojang returned invalid metadata for Minecraft ${versionId}.`)
  }
  await ensureDir(join(cacheRoot(dataRoot), 'meta', 'versions'))
  await writeJsonAtomic(cachedPath, json)
  return json
}

export async function writeLocalVersionJson(versionId: string, json: JavaVersionJson): Promise<string> {
  assertVersionId(versionId)
  const path = installedVersionJsonPath(versionId)
  await writeJsonAtomic(path, { ...json, id: versionId })
  return path
}

export async function readLocalVersionJson(versionId: string): Promise<JavaVersionJson | null> {
  assertVersionId(versionId)
  return readJson<JavaVersionJson | null>(installedVersionJsonPath(versionId), null)
}

export interface VersionRequirements {
  /** Child version first, base version last. */
  chain: JavaVersionJson[]
  javaMajor: number
  assets?: string
  assetIndex?: AssetIndexRef
  client?: { sha1: string; size: number; url: string }
  minecraftVersion: string
}

/**
 * Resolve the inheritance chain of an installed version (loaders inherit the vanilla version).
 * Only local files are used: this describes what is actually installed.
 */
export async function readInstalledVersionChain(versionId: string): Promise<VersionRequirements> {
  const chain: JavaVersionJson[] = []
  let current = await readLocalVersionJson(versionId)
  if (!current) {
    throw new AppError('VERSION_NOT_INSTALLED', `Minecraft ${versionId} is not installed yet.`)
  }
  let cursor: JavaVersionJson | null = current
  let depth = 0
  while (cursor && depth < 12) {
    chain.push(cursor)
    if (!cursor.inheritsFrom) break
    cursor = await readLocalVersionJson(cursor.inheritsFrom)
    depth++
  }
  const base = chain[chain.length - 1]
  // Walk from base to child so a child override wins when present.
  let javaMajor = 8
  let assets: string | undefined
  let assetIndex: AssetIndexRef | undefined
  let client: VersionRequirements['client']
  let minecraftVersion = versionId
  for (const json of [...chain].reverse()) {
    if (json.javaVersion?.majorVersion) javaMajor = json.javaVersion.majorVersion
    if (json.assets) assets = json.assets
    if (json.assetIndex) assetIndex = json.assetIndex
    if (json.downloads?.client?.url) client = json.downloads.client
    if (!json.inheritsFrom) minecraftVersion = json.id
  }
  if (!assetIndex && base.assetIndex) assetIndex = base.assetIndex
  return { chain, javaMajor, assets, assetIndex, client, minecraftVersion }
}

export async function listInstalledVersionIds(): Promise<string[]> {
  const { readdir } = await import('fs/promises')
  const root = join(javaRoot(settingsService.getDataRoot()), 'versions')
  try {
    const entries = await readdir(root, { withFileTypes: true })
    const result: string[] = []
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      if (entry.name.startsWith('.')) continue
      if (await pathExists(join(root, entry.name, `${entry.name}.json`))) result.push(entry.name)
    }
    return result.sort()
  } catch {
    return []
  }
}

function numericTokens(version: string): number[] {
  return version
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((part) => Number(part))
    .filter((part) => Number.isFinite(part))
}

export function compareVersionsDescending(a: string, b: string): number {
  const pa = numericTokens(a)
  const pb = numericTokens(b)
  for (let index = 0; index < Math.max(pa.length, pb.length); index++) {
    const diff = (pb[index] ?? 0) - (pa[index] ?? 0)
    if (diff !== 0) return diff
  }
  const aPre = /(alpha|beta|pre|rc|snapshot)/i.test(a) ? 0 : 1
  const bPre = /(alpha|beta|pre|rc|snapshot)/i.test(b) ? 0 : 1
  if (aPre !== bPre) return bPre - aPre
  return b.localeCompare(a, undefined, { numeric: true })
}

export function isVersionInstalled(versionId: string): Promise<boolean> {
  return pathExists(installedVersionJarPath(versionId))
}
