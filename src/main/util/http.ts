import { createWriteStream } from 'fs'
import { rm } from 'fs/promises'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'
import { createHash } from 'crypto'
import { ensureDir, hashFile } from './fs'
import { AppError, errorMessage } from './errors'
import { USER_AGENT } from '../../shared/catalog'

export interface FetchJsonOptions {
  headers?: Record<string, string>
  timeoutMs?: number
  retries?: number
  method?: string
  body?: string
}

export async function fetchJson<T>(url: string, options: FetchJsonOptions = {}): Promise<T> {
  const retries = options.retries ?? 2
  let lastError: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 25000)
    try {
      const response = await fetch(url, {
        method: options.method ?? 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
          ...options.headers
        },
        body: options.body,
        signal: controller.signal
      })
      clearTimeout(timeout)
      if (!response.ok) {
        const text = await response.text().catch(() => '')
        if (response.status === 429) {
          throw new AppError('RATE_LIMITED', `Rate limited by the provider. Try again in a moment. ${text.slice(0, 200)}`)
        }
        if (response.status >= 500 && attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)))
          continue
        }
        throw new AppError(
          response.status === 401 || response.status === 403 ? 'FORBIDDEN' : 'HTTP_ERROR',
          `HTTP ${response.status} from ${new URL(url).host}`,
          text.slice(0, 500)
        )
      }
      return (await response.json()) as T
    } catch (error) {
      clearTimeout(timeout)
      lastError = error
      // Provider responses are not transient network failures: surface them
      // immediately so callers can distinguish an invalid API key from an
      // unreachable service.
      if (error instanceof AppError) throw error
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)))
        continue
      }
    }
  }
  throw new AppError('NETWORK', `Could not reach ${new URL(url).host}: ${errorMessage(lastError)}`)
}

export interface DownloadToFileOptions {
  url: string
  destination: string
  headers?: Record<string, string>
  sha1?: string
  sha256?: string
  sha512?: string
  signal?: AbortSignal
  onProgress?: (received: number, total: number) => void
  timeoutMs?: number
}

export async function downloadToFile(options: DownloadToFileOptions): Promise<void> {
  await ensureDir(options.destination.replace(/[/\\][^/\\]+$/, ''))
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 120000)
  const signal = options.signal
    ? AbortSignal.any([options.signal, controller.signal])
    : controller.signal
  const pending = `${options.destination}.part`
  try {
    const response = await fetch(options.url, {
      headers: { 'User-Agent': USER_AGENT, ...options.headers },
      signal,
      redirect: 'follow'
    })
    if (!response.ok || !response.body) {
      throw new AppError('DOWNLOAD_FAILED', `Download failed with HTTP ${response.status}`)
    }
    const total = Number(response.headers.get('content-length') ?? 0)
    let received = 0
    const hash1 = options.sha1 ? createHash('sha1') : null
    const hash256 = options.sha256 ? createHash('sha256') : null
    const hash512 = options.sha512 ? createHash('sha512') : null
    const source = Readable.fromWeb(response.body as unknown as import('stream/web').ReadableStream)
    source.on('data', (chunk: Buffer) => {
      received += chunk.length
      hash1?.update(chunk)
      hash256?.update(chunk)
      hash512?.update(chunk)
      options.onProgress?.(received, total)
    })
    await pipeline(source, createWriteStream(pending))
    const checks: Array<[string, string | undefined, string]> = [
      ['sha1', options.sha1, hash1?.digest('hex') ?? ''],
      ['sha256', options.sha256, hash256?.digest('hex') ?? ''],
      ['sha512', options.sha512, hash512?.digest('hex') ?? '']
    ]
    for (const [name, expected, actual] of checks) {
      if (expected && expected.toLowerCase() !== actual.toLowerCase()) {
        throw new AppError('CHECKSUM_MISMATCH', `The downloaded file failed ${name} integrity verification.`)
      }
    }
    await rm(options.destination, { force: true })
    const { rename } = await import('fs/promises')
    await rename(pending, options.destination)
  } catch (error) {
    await rm(pending, { force: true }).catch(() => undefined)
    if (error instanceof AppError) throw error
    if ((error as Error).name === 'AbortError') throw new AppError('ABORTED', 'Download cancelled.')
    throw new AppError('DOWNLOAD_FAILED', errorMessage(error))
  } finally {
    clearTimeout(timeout)
  }
}

export async function verifyFile(path: string, hashes: { sha1?: string; sha256?: string; sha512?: string }): Promise<boolean> {
  try {
    if (hashes.sha1) return (await hashFile(path, 'sha1')) === hashes.sha1.toLowerCase()
    if (hashes.sha512) return (await hashFile(path, 'sha512')) === hashes.sha512.toLowerCase()
    if (hashes.sha256) return (await hashFile(path, 'sha256')) === hashes.sha256.toLowerCase()
    return true
  } catch {
    return false
  }
}
