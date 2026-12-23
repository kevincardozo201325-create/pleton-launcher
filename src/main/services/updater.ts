/* Application updates: the GitHub repository is the source of truth for
   versions. Downloads use electron-updater only when the release's latest.yml
   matches the detected version; otherwise the release page opens in the browser. */
import { app, shell } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateStatus } from '../../shared/types'
import { EVT } from '../../shared/ipc'
import {
  GITHUB_OWNER,
  GITHUB_RELEASES_URL,
  GITHUB_REPO,
  GITHUB_REPOSITORY_URL,
  USER_AGENT
} from '../../shared/catalog'
import { broadcast } from '../broadcast'
import { fetchJson } from '../util/http'
import { log } from '../util/logger'
import { settingsService } from './settings'

const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`
const UPDATE_ERROR = 'No se pudo comprobar si hay actualizaciones.'
const UPDATE_READY = 'Reinicia PLETON para instalar la actualización.'

interface GitHubReleaseAsset {
  name?: string
  browser_download_url?: string
}

interface GitHubRelease {
  tag_name?: string
  name?: string | null
  html_url?: string
  draft?: boolean
  prerelease?: boolean
  assets?: GitHubReleaseAsset[]
}

interface ParsedVersion {
  numbers: number[]
  prerelease: string[]
}

interface PendingRelease {
  version: string
  url: string
  feedUrl: string | null
}

function parseVersion(value: string | null | undefined): ParsedVersion | null {
  if (!value) return null
  const match = /^[vV]?(\d+(?:\.\d+){0,3})(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(value.trim())
  if (!match) return null
  const numbers = match[1].split('.').map((part) => Number(part))
  if (numbers.some((part) => !Number.isFinite(part))) return null
  return { numbers, prerelease: match[2] ? match[2].split('.') : [] }
}

function normalizeVersion(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed.replace(/^[vV]/, '') : null
}

function compareParsedVersions(a: ParsedVersion, b: ParsedVersion): number {
  const length = Math.max(a.numbers.length, b.numbers.length)
  for (let index = 0; index < length; index++) {
    const left = a.numbers[index] ?? 0
    const right = b.numbers[index] ?? 0
    if (left !== right) return left > right ? 1 : -1
  }
  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0
  if (a.prerelease.length === 0) return 1
  if (b.prerelease.length === 0) return -1
  const preLength = Math.max(a.prerelease.length, b.prerelease.length)
  for (let index = 0; index < preLength; index++) {
    const left = a.prerelease[index]
    const right = b.prerelease[index]
    if (left === undefined) return -1
    if (right === undefined) return 1
    if (left === right) continue
    const leftNumeric = /^\d+$/.test(left)
    const rightNumeric = /^\d+$/.test(right)
    if (leftNumeric && rightNumeric) return Number(left) > Number(right) ? 1 : -1
    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1
    return left > right ? 1 : -1
  }
  return 0
}

function compareVersions(a: string, b: string): number | null {
  const left = parseVersion(a)
  const right = parseVersion(b)
  if (!left || !right) return null
  return compareParsedVersions(left, right)
}

function releaseVersion(release: GitHubRelease): string | null {
  for (const candidate of [release.tag_name, release.name]) {
    if (!candidate) continue
    const trimmed = candidate.trim()
    if (parseVersion(trimmed)) return normalizeVersion(trimmed)
    const embedded = /v?(\d+\.\d+(?:\.\d+)?(?:-[0-9A-Za-z.-]+)?)/.exec(trimmed)
    if (embedded && parseVersion(embedded[1])) return embedded[1]
  }
  return null
}

async function fetchText(url: string): Promise<string> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20000)
  try {
    const response = await fetch(url, {
      headers: { Accept: 'text/plain, application/octet-stream', 'User-Agent': USER_AGENT },
      signal: controller.signal,
      redirect: 'follow'
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return await response.text()
  } finally {
    clearTimeout(timeout)
  }
}

class UpdateService {
  private current: UpdateStatus = { state: 'idle' }
  private pendingRelease: PendingRelease | null = null
  private configuredFeed: string | null = null
  private wired = false
  private checking = false
  private installing = false

  status(): UpdateStatus {
    return { ...this.current }
  }

  private set(status: UpdateStatus): UpdateStatus {
    this.current = status
    broadcast(EVT.update, this.status())
    return this.status()
  }

  private wire(): void {
    if (this.wired) return
    this.wired = true
    autoUpdater.autoDownload = true
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.on('update-available', (info) => {
      this.set({
        ...this.current,
        state: this.installing ? 'downloading' : 'available',
        version: app.getVersion(),
        availableVersion: this.current.availableVersion ?? normalizeVersion(info.version) ?? info.version,
        progress: this.installing ? 0 : this.current.progress,
        message: undefined
      })
    })
    autoUpdater.on('update-not-available', (info) => {
      if (this.installing) return
      this.set({
        ...this.current,
        state: 'not-available',
        version: app.getVersion(),
        availableVersion: normalizeVersion(info.version) ?? info.version,
        message: undefined
      })
    })
    autoUpdater.on('download-progress', (progress) => {
      this.set({
        ...this.current,
        state: 'downloading',
        version: app.getVersion(),
        progress: Math.round(progress.percent),
        message: undefined
      })
    })
    autoUpdater.on('update-downloaded', (info) => {
      this.set({
        ...this.current,
        state: 'downloaded',
        version: app.getVersion(),
        availableVersion: normalizeVersion(info.version) ?? this.current.availableVersion,
        progress: 100,
        message: UPDATE_READY
      })
    })
    autoUpdater.on('error', (error) => {
      log.warn('Update failed', error)
      this.set({
        ...this.current,
        state: 'error',
        version: app.getVersion(),
        message: error?.message ?? UPDATE_ERROR
      })
    })
  }

  private async resolveFeedUrl(
    release: GitHubRelease,
    version: string
  ): Promise<string | null> {
    const tag = release.tag_name?.trim()
    const manifest = release.assets?.find((asset) => asset.name?.toLowerCase() === 'latest.yml')
    if (!tag || !manifest?.browser_download_url) return null
    try {
      const text = await fetchText(manifest.browser_download_url)
      const match = /^version:\s*['"]?([^'"\r\n\s]+)['"]?\s*$/m.exec(text)
      const manifestVersion = normalizeVersion(match?.[1])
      if (!manifestVersion || compareVersions(manifestVersion, version) !== 0) {
        log.warn('GitHub release latest.yml does not match the release tag', {
          tag,
          manifestVersion,
          version
        })
        return null
      }
    } catch (error) {
      log.warn('Could not verify GitHub release latest.yml', error)
      return null
    }
    return `${GITHUB_REPOSITORY_URL}/releases/download/${encodeURIComponent(tag)}`
  }

  async check(): Promise<UpdateStatus> {
    if (!settingsService.get().updates.enabled) {
      this.pendingRelease = null
      return this.set({
        state: 'unconfigured',
        version: app.getVersion(),
        message: 'Las actualizaciones están desactivadas.'
      })
    }
    if (this.checking) return this.status()
    this.checking = true
    this.set({ state: 'checking', version: app.getVersion() })
    try {
      const release = await fetchJson<GitHubRelease>(LATEST_RELEASE_API, {
        headers: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28'
        },
        timeoutMs: 20000,
        retries: 1
      })
      if (!release || release.draft || release.prerelease) {
        throw new Error('La última versión publicada no es válida.')
      }
      const latestVersion = releaseVersion(release)
      if (!latestVersion) {
        throw new Error('La última versión publicada no tiene un número de versión válido.')
      }
      const currentVersion = app.getVersion()
      const comparison = compareVersions(latestVersion, currentVersion)
      if (comparison === null) {
        throw new Error('No se pudo comparar la versión publicada con la instalada.')
      }
      const tag = release.tag_name?.trim()
      const releaseUrl =
        release.html_url && /^https?:\/\//i.test(release.html_url)
          ? release.html_url
          : `${GITHUB_RELEASES_URL}/tag/${encodeURIComponent(tag ?? `v${latestVersion}`)}`
      if (comparison > 0) {
        const feedUrl = await this.resolveFeedUrl(release, latestVersion)
        this.pendingRelease = { version: latestVersion, url: releaseUrl, feedUrl }
        return this.set({
          state: 'available',
          version: currentVersion,
          availableVersion: latestVersion,
          releaseUrl,
          message: undefined
        })
      }
      this.pendingRelease = null
      return this.set({
        state: 'not-available',
        version: currentVersion,
        availableVersion: latestVersion,
        releaseUrl,
        message: undefined
      })
    } catch (error) {
      log.warn('GitHub update check failed', error)
      this.pendingRelease = null
      return this.set({
        state: 'error',
        version: app.getVersion(),
        message: error instanceof Error && error.message ? error.message : UPDATE_ERROR
      })
    } finally {
      this.checking = false
    }
  }

  private async openReleasePage(url: string | undefined): Promise<void> {
    try {
      await shell.openExternal(url || GITHUB_RELEASES_URL)
    } catch (error) {
      log.warn('Could not open GitHub release page', error)
    }
  }

  async install(): Promise<UpdateStatus> {
    const current = this.current
    if (current.state === 'downloaded') {
      if (app.isPackaged) autoUpdater.quitAndInstall()
      else await this.openReleasePage(current.releaseUrl)
      return this.status()
    }
    if (current.state === 'downloading' || current.state === 'checking') return this.status()
    if (current.state !== 'available') {
      if (current.releaseUrl) await this.openReleasePage(current.releaseUrl)
      return this.status()
    }
    const release = this.pendingRelease
    if (app.isPackaged && release?.feedUrl) {
      this.wire()
      try {
        if (this.configuredFeed !== release.feedUrl) {
          autoUpdater.setFeedURL({ provider: 'generic', url: release.feedUrl })
          this.configuredFeed = release.feedUrl
        }
        this.installing = true
        this.set({ ...current, state: 'downloading', progress: 0, message: undefined })
        const result = await autoUpdater.checkForUpdates()
        const detected = normalizeVersion(result?.updateInfo.version)
        if (!result || detected !== release.version) {
          throw new Error('La actualización publicada no coincide con la versión disponible.')
        }
        return this.status()
      } catch (error) {
        log.warn('Automatic update download failed; opening GitHub release', error)
        await this.openReleasePage(current.releaseUrl)
        return this.set({ ...current, state: 'available', progress: undefined, message: undefined })
      } finally {
        this.installing = false
      }
    }
    await this.openReleasePage(current.releaseUrl)
    return this.status()
  }
}

export const updateService = new UpdateService()
