import { createWriteStream } from 'fs'
import { createHash } from 'crypto'
import { rename, rm, stat } from 'fs/promises'
import { randomUUID } from 'crypto'
import type { DownloadItem, DownloadKind, DownloadStatus, ProviderId } from '../../shared/types'
import { EVT } from '../../shared/ipc'
import { broadcast } from '../broadcast'
import { downloadHistoryFilePath } from '../paths'
import { ensureDir, hashFile, pathExists, readJson, writeJsonAtomic } from '../util/fs'
import { AppError, errorMessage } from '../util/errors'
import { log } from '../util/logger'

interface InternalDownload extends DownloadItem {
  url?: string
  headers?: Record<string, string>
  sha1?: string
  sha256?: string
  sha512?: string
  cancelHandler?: () => void
  pauseRequested?: boolean
  waiters?: Array<{ resolve: (item: DownloadItem) => void; reject: (error: Error) => void }>
  lastSampleAt?: number
  lastSampleBytes?: number
}

export interface EnqueueDownloadOptions {
  title: string
  subtitle?: string
  provider?: ProviderId | 'pleton'
  kind: DownloadKind
  url: string
  destination: string
  headers?: Record<string, string>
  size?: number
  sha1?: string
  sha256?: string
  sha512?: string
  iconUrl?: string
  batchId?: string
  batchTitle?: string
  meta?: Record<string, unknown>
}

interface OperationOptions {
  title: string
  subtitle?: string
  kind: DownloadKind
  indeterminate?: boolean
  iconUrl?: string
  batchId?: string
  batchTitle?: string
}

const ACTIVE_STATUSES: DownloadStatus[] = ['queued', 'downloading', 'paused', 'verifying', 'installing']
const MAX_HISTORY = 250

export class DownloadManager {
  private items = new Map<string, InternalDownload>()
  private queue: string[] = []
  private activeControllers = new Map<string, AbortController>()
  private concurrency = 3
  private running = 0
  private emitTimer: NodeJS.Timeout | null = null
  private initialized = false
  private historyWrite: Promise<void> = Promise.resolve()

  async init(concurrency: number): Promise<void> {
    this.concurrency = Math.min(8, Math.max(1, concurrency))
    const stored = await readJson<InternalDownload[]>(downloadHistoryFilePath(), [])
    for (const item of Array.isArray(stored) ? stored : []) {
      if (!item?.id) continue
      if (ACTIVE_STATUSES.includes(item.status)) {
        item.status = 'failed'
        item.error = 'The launcher was closed before this download finished.'
      }
      item.speedBps = 0
      item.etaSeconds = null
      item.waiters = []
      this.items.set(item.id, item)
    }
    this.pruneHistory()
    this.initialized = true
    this.emitNow()
    log.info('Download manager ready', { history: this.items.size })
  }

  setConcurrency(value: number): void {
    this.concurrency = Math.min(8, Math.max(1, Math.round(value)))
    this.pump()
  }

  private pruneHistory(): void {
    const history = [...this.items.values()]
      .filter((item) => !ACTIVE_STATUSES.includes(item.status))
      .sort((a, b) => (b.completedAt ?? b.createdAt) - (a.completedAt ?? a.createdAt))
    for (const item of history.slice(MAX_HISTORY)) this.items.delete(item.id)
  }

  list(): DownloadItem[] {
    return [...this.items.values()]
      .sort((a, b) => {
        const aActive = ACTIVE_STATUSES.includes(a.status) ? 0 : 1
        const bActive = ACTIVE_STATUSES.includes(b.status) ? 0 : 1
        if (aActive !== bActive) return aActive - bActive
        return (b.completedAt ?? b.createdAt) - (a.completedAt ?? a.createdAt)
      })
      .map((item) => this.publicItem(item))
  }

  get(id: string): DownloadItem | undefined {
    const item = this.items.get(id)
    return item ? this.publicItem(item) : undefined
  }

  private publicItem(item: InternalDownload): DownloadItem {
    return {
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      provider: item.provider,
      kind: item.kind,
      status: item.status,
      progress: item.progress,
      downloadedBytes: item.downloadedBytes,
      totalBytes: item.totalBytes,
      speedBps: item.speedBps,
      etaSeconds: item.etaSeconds,
      resumable: item.resumable,
      indeterminate: item.indeterminate,
      destination: item.destination,
      error: item.error,
      createdAt: item.createdAt,
      completedAt: item.completedAt,
      batchId: item.batchId,
      batchTitle: item.batchTitle,
      stage: item.stage,
      iconUrl: item.iconUrl,
      meta: item.meta
    }
  }

  private scheduleEmit(): void {
    if (this.emitTimer) return
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null
      this.emitNow()
    }, 250)
  }

  private emitNow(): void {
    broadcast(EVT.downloads, this.list())
  }

  private persist(): Promise<void> {
    const terminal = [...this.items.values()]
      .filter((item) => !ACTIVE_STATUSES.includes(item.status))
      .map((item) => ({
        ...this.publicItem(item),
        url: item.url,
        headers: item.headers,
        sha1: item.sha1,
        sha256: item.sha256,
        sha512: item.sha512
      }))
    this.historyWrite = this.historyWrite
      .then(() => writeJsonAtomic(downloadHistoryFilePath(), terminal))
      .catch((error) => log.error('Failed to persist download history', error))
    return this.historyWrite
  }

  private addItem(item: InternalDownload): void {
    this.items.set(item.id, item)
    this.emitNow()
  }

  async enqueue(options: EnqueueDownloadOptions): Promise<string> {
    if (!/^https:\/\//i.test(options.url)) {
      throw new AppError('UNSAFE_URL', 'Only HTTPS downloads are allowed.')
    }
    if (!options.destination) throw new AppError('INVALID_DESTINATION', 'Missing download destination.')

    const duplicate = [...this.items.values()].find(
      (item) =>
        item.kind !== 'game' &&
        item.status !== 'failed' &&
        item.status !== 'cancelled' &&
        item.destination?.toLowerCase() === options.destination.toLowerCase() &&
        (item.sha1 ?? '') === (options.sha1 ?? '')
    )
    if (duplicate) return duplicate.id

    const existingFile = await pathExists(options.destination)
    if (existingFile) {
      let valid = true
      if (options.sha1) valid = (await hashFile(options.destination, 'sha1')) === options.sha1.toLowerCase()
      else if (options.sha512) valid = (await hashFile(options.destination, 'sha512')) === options.sha512.toLowerCase()
      else if (options.sha256) valid = (await hashFile(options.destination, 'sha256')) === options.sha256.toLowerCase()
      if (valid) {
        const info = await stat(options.destination).catch(() => null)
        const completed: InternalDownload = {
          id: randomUUID(),
          title: options.title,
          subtitle: options.subtitle,
          provider: options.provider,
          kind: options.kind,
          status: 'completed',
          progress: 100,
          downloadedBytes: info?.size ?? options.size ?? 0,
          totalBytes: info?.size ?? options.size ?? 0,
          speedBps: 0,
          etaSeconds: 0,
          resumable: true,
          indeterminate: false,
          destination: options.destination,
          createdAt: Date.now(),
          completedAt: Date.now(),
          batchId: options.batchId,
          batchTitle: options.batchTitle,
          iconUrl: options.iconUrl,
          meta: options.meta,
          sha1: options.sha1,
          sha256: options.sha256,
          sha512: options.sha512,
          stage: 'verified'
        }
        this.addItem(completed)
        void this.persist()
        return completed.id
      }
    }

    const item: InternalDownload = {
      id: randomUUID(),
      title: options.title,
      subtitle: options.subtitle,
      provider: options.provider,
      kind: options.kind,
      status: 'queued',
      progress: 0,
      downloadedBytes: 0,
      totalBytes: options.size ?? 0,
      speedBps: 0,
      etaSeconds: null,
      resumable: false,
      indeterminate: false,
      destination: options.destination,
      createdAt: Date.now(),
      batchId: options.batchId,
      batchTitle: options.batchTitle,
      iconUrl: options.iconUrl,
      meta: options.meta,
      url: options.url,
      headers: options.headers,
      sha1: options.sha1,
      sha256: options.sha256,
      sha512: options.sha512,
      stage: 'queued'
    }
    this.addItem(item)
    this.queue.push(item.id)
    this.pump()
    return item.id
  }

  createOperation(options: OperationOptions): string {
    const item: InternalDownload = {
      id: randomUUID(),
      title: options.title,
      subtitle: options.subtitle,
      provider: 'pleton',
      kind: options.kind,
      status: 'installing',
      progress: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      speedBps: 0,
      etaSeconds: null,
      resumable: false,
      indeterminate: options.indeterminate ?? false,
      createdAt: Date.now(),
      batchId: options.batchId,
      batchTitle: options.batchTitle,
      iconUrl: options.iconUrl,
      stage: 'starting',
      meta: { operation: true }
    }
    this.addItem(item)
    return item.id
  }

  updateOperation(
    id: string,
    patch: { progress?: number; stage?: string; indeterminate?: boolean; totalBytes?: number; downloadedBytes?: number }
  ): void {
    const item = this.items.get(id)
    if (!item) return
    if (patch.progress !== undefined) item.progress = Math.min(100, Math.max(0, patch.progress))
    if (patch.stage !== undefined) item.stage = patch.stage
    if (patch.indeterminate !== undefined) item.indeterminate = patch.indeterminate
    if (patch.totalBytes !== undefined) item.totalBytes = patch.totalBytes
    if (patch.downloadedBytes !== undefined) item.downloadedBytes = patch.downloadedBytes
    this.scheduleEmit()
  }

  setOperationCancelHandler(id: string, handler: () => void): void {
    const item = this.items.get(id)
    if (item) item.cancelHandler = handler
  }

  completeOperation(id: string, stage = 'done'): void {
    const item = this.items.get(id)
    if (!item) return
    item.status = 'completed'
    item.progress = 100
    item.stage = stage
    item.completedAt = Date.now()
    item.speedBps = 0
    item.etaSeconds = 0
    this.resolveWaiters(item)
    this.emitNow()
    this.pump()
    void this.persist()
  }

  failOperation(id: string, error: string): void {
    const item = this.items.get(id)
    if (!item) return
    item.status = 'failed'
    item.error = error
    item.completedAt = Date.now()
    item.speedBps = 0
    this.rejectWaiters(item, new AppError('OPERATION_FAILED', error))
    this.emitNow()
    void this.persist()
  }

  private resolveWaiters(item: InternalDownload): void {
    for (const waiter of item.waiters ?? []) waiter.resolve(this.publicItem(item))
    item.waiters = []
  }

  private rejectWaiters(item: InternalDownload, error: Error): void {
    for (const waiter of item.waiters ?? []) waiter.reject(error)
    item.waiters = []
  }

  waitFor(id: string): Promise<DownloadItem> {
    const item = this.items.get(id)
    if (!item) return Promise.reject(new AppError('DOWNLOAD_NOT_FOUND', 'Download not found.'))
    if (!ACTIVE_STATUSES.includes(item.status)) {
      if (item.status === 'completed') return Promise.resolve(this.publicItem(item))
      return Promise.reject(new AppError('DOWNLOAD_FAILED', item.error ?? 'Download failed.'))
    }
    return new Promise((resolve, reject) => {
      item.waiters = item.waiters ?? []
      item.waiters.push({ resolve, reject })
    })
  }

  async pause(id: string): Promise<void> {
    const item = this.items.get(id)
    if (!item) return
    if (item.status === 'queued') {
      this.queue = this.queue.filter((queued) => queued !== id)
      item.status = 'paused'
      item.stage = 'paused'
      this.emitNow()
      return
    }
    if (item.status !== 'downloading') return
    item.pauseRequested = true
    this.activeControllers.get(id)?.abort()
    item.status = 'paused'
    item.stage = 'paused'
    item.speedBps = 0
    item.etaSeconds = null
    this.emitNow()
  }

  resume(id: string): void {
    const item = this.items.get(id)
    if (!item) return
    if (item.meta?.operation) return
    if (item.status !== 'paused' && item.status !== 'failed' && item.status !== 'cancelled') return
    item.status = 'queued'
    item.error = null
    item.stage = 'queued'
    item.progress = 0
    item.downloadedBytes = 0
    this.queue.push(id)
    this.emitNow()
    this.pump()
  }

  async cancel(id: string): Promise<void> {
    const item = this.items.get(id)
    if (!item) return
    if (item.meta?.operation) {
      item.cancelHandler?.()
      item.status = 'cancelled'
      item.completedAt = Date.now()
      item.stage = 'cancelled'
      this.rejectWaiters(item, new AppError('CANCELLED', 'Cancelled by the user.'))
      this.emitNow()
      void this.persist()
      return
    }
    this.queue = this.queue.filter((queued) => queued !== id)
    const controller = this.activeControllers.get(id)
    if (controller) {
      item.pauseRequested = false
      item.cancelHandler = () => undefined
      controller.abort()
    }
    item.status = 'cancelled'
    item.completedAt = Date.now()
    item.stage = 'cancelled'
    item.speedBps = 0
    item.etaSeconds = null
    if (item.destination) {
      await rm(`${item.destination}.part`, { force: true }).catch(() => undefined)
    }
    this.rejectWaiters(item, new AppError('CANCELLED', 'Cancelled by the user.'))
    this.emitNow()
    void this.persist()
  }

  retry(id: string): void {
    this.resume(id)
  }

  async clearHistory(): Promise<void> {
    for (const [id, item] of this.items) {
      if (!ACTIVE_STATUSES.includes(item.status)) this.items.delete(id)
    }
    this.emitNow()
    await this.persist()
  }

  cancelAll(): void {
    for (const id of [...this.items.keys()]) {
      const item = this.items.get(id)
      if (item && (item.status === 'downloading' || item.status === 'queued')) void this.cancel(id)
    }
  }

  private pump(): void {
    if (!this.initialized) return
    while (this.running < this.concurrency && this.queue.length > 0) {
      const id = this.queue.shift()
      if (!id) break
      const item = this.items.get(id)
      if (!item || item.status !== 'queued') continue
      this.running++
      void this.run(item).finally(() => {
        this.running--
        this.pump()
      })
    }
  }

  private async run(item: InternalDownload): Promise<void> {
    if (!item.url || !item.destination) return
    const controller = new AbortController()
    this.activeControllers.set(item.id, controller)
    item.status = 'downloading'
    item.error = null
    item.stage = 'connecting'
    item.pauseRequested = false
    item.lastSampleAt = Date.now()
    item.lastSampleBytes = 0
    this.emitNow()

    const part = `${item.destination}.part`
    let append = false
    let existingBytes = 0
    try {
      await ensureDir(item.destination.replace(/[/\\][^/\\]+$/, ''))
      if (await pathExists(part)) {
        existingBytes = (await stat(part)).size
        append = existingBytes > 0 && item.resumable
      }
      const response = await fetch(item.url, {
        headers: {
          'User-Agent': 'PLETON/1.0.0 (Minecraft desktop launcher)',
          ...(append ? { Range: `bytes=${existingBytes}-` } : {}),
          ...item.headers
        },
        signal: controller.signal,
        redirect: 'follow'
      })
      if (!response.ok || !response.body) {
        throw new AppError('DOWNLOAD_FAILED', `HTTP ${response.status} while downloading ${item.title}`)
      }
      if (append && response.status === 200) {
        append = false
        existingBytes = 0
      }
      const contentLength = Number(response.headers.get('content-length') ?? 0)
      const acceptRanges = /bytes/i.test(response.headers.get('accept-ranges') ?? '') || response.status === 206
      item.resumable = acceptRanges
      item.totalBytes = contentLength > 0 ? contentLength + (append ? existingBytes : 0) : item.totalBytes
      item.downloadedBytes = append ? existingBytes : 0
      item.stage = 'downloading'
      item.indeterminate = item.totalBytes <= 0
      this.emitNow()

      const file = createWriteStream(part, { flags: append ? 'a' : 'w' })
      const sha1 = item.sha1 ? createHash('sha1') : null
      const sha256 = item.sha256 ? createHash('sha256') : null
      const sha512 = item.sha512 ? createHash('sha512') : null
      const reader = response.body.getReader()
      let emittedAt = 0
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (!value) continue
        const chunk = Buffer.from(value)
        item.downloadedBytes += chunk.length
        sha1?.update(chunk)
        sha256?.update(chunk)
        sha512?.update(chunk)
        if (!file.write(chunk)) {
          await new Promise<void>((resolve) => file.once('drain', () => resolve()))
        }
        const now = Date.now()
        if (now - (item.lastSampleAt ?? now) >= 500) {
          const elapsed = (now - (item.lastSampleAt ?? now)) / 1000
          const delta = item.downloadedBytes - (item.lastSampleBytes ?? 0)
          item.speedBps = elapsed > 0 ? delta / elapsed : 0
          item.etaSeconds =
            item.totalBytes > 0 && item.speedBps > 0
              ? Math.max(1, Math.ceil((item.totalBytes - item.downloadedBytes) / item.speedBps))
              : null
          item.progress =
            item.totalBytes > 0 ? Math.min(99.9, (item.downloadedBytes / item.totalBytes) * 100) : 0
          item.lastSampleAt = now
          item.lastSampleBytes = item.downloadedBytes
          this.scheduleEmit()
        }
        if (now - emittedAt > 1000) {
          emittedAt = now
          this.scheduleEmit()
        }
      }
      await new Promise<void>((resolve, reject) => file.end((error?: Error | null) => (error ? reject(error) : resolve())))
      if (item.pauseRequested) {
        item.status = 'paused'
        item.stage = 'paused'
        item.speedBps = 0
        this.emitNow()
        return
      }
      item.status = 'verifying'
      item.stage = 'verifying'
      item.speedBps = 0
      this.emitNow()
      if (sha1) {
        const actual = sha1.digest('hex')
        if (item.sha1 && actual.toLowerCase() !== item.sha1.toLowerCase()) {
          throw new AppError('CHECKSUM_MISMATCH', `Integrity check failed for ${item.title}.`)
        }
      }
      if (sha512) {
        const actual = sha512.digest('hex')
        if (item.sha512 && actual.toLowerCase() !== item.sha512.toLowerCase()) {
          throw new AppError('CHECKSUM_MISMATCH', `Integrity check failed for ${item.title}.`)
        }
      }
      if (sha256) {
        const actual = sha256.digest('hex')
        if (item.sha256 && actual.toLowerCase() !== item.sha256.toLowerCase()) {
          throw new AppError('CHECKSUM_MISMATCH', `Integrity check failed for ${item.title}.`)
        }
      }
      await rm(item.destination, { force: true })
      await rename(part, item.destination)
      item.status = 'completed'
      item.progress = 100
      item.stage = 'completed'
      item.downloadedBytes = item.totalBytes || item.downloadedBytes
      item.etaSeconds = 0
      item.completedAt = Date.now()
      this.resolveWaiters(item)
      this.emitNow()
      void this.persist()
      log.info('Download completed', { title: item.title, size: item.downloadedBytes })
    } catch (error) {
      const isAbort = (error as Error)?.name === 'AbortError' || (error as Error)?.message?.includes('aborted')
      if (item.pauseRequested) {
        item.status = 'paused'
        item.stage = 'paused'
        item.error = null
        item.speedBps = 0
        item.etaSeconds = null
        this.emitNow()
        return
      }
      if ((item.status as string) === 'cancelled') return
      item.status = 'failed'
      item.error = isAbort ? 'Download interrupted.' : errorMessage(error)
      item.stage = 'failed'
      item.speedBps = 0
      item.etaSeconds = null
      item.completedAt = Date.now()
      this.rejectWaiters(item, error instanceof AppError ? error : new AppError('DOWNLOAD_FAILED', errorMessage(error)))
      this.emitNow()
      void this.persist()
      log.error('Download failed', { title: item.title, error: errorMessage(error) })
    } finally {
      this.activeControllers.delete(item.id)
    }
  }
}

export const downloadManager = new DownloadManager()
