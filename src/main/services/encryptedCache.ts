import { safeStorage } from 'electron'
import { readFile, rm } from 'fs/promises'
import { dirname, join } from 'path'
import type { Cache, CacheFactory } from 'prismarine-auth'
import { authCacheDir } from '../paths'
import { ensureDir, pathExists, writeFileAtomic } from '../util/fs'
import { encryptionAvailable, restrictPathPermissions } from '../util/secureStorage'
import { log } from '../util/logger'

class EncryptedCache implements Cache {
  private cache: Record<string, unknown> | undefined
  private chain: Promise<void> = Promise.resolve()
  private readonly path: string
  private readonly memoryOnly: boolean

  constructor(path: string, memoryOnly: boolean) {
    this.path = path
    this.memoryOnly = memoryOnly
  }

  async reset(): Promise<void> {
    this.cache = {}
    if (!this.memoryOnly) {
      await this.persist({})
    }
  }

  async loadInitialValue(): Promise<Record<string, unknown>> {
    if (this.memoryOnly) return {}
    try {
      const encrypted = await readFile(this.path)
      if (!encryptionAvailable()) return {}
      const json = safeStorage.decryptString(encrypted)
      const parsed = JSON.parse(json)
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      return {}
    }
  }

  async getCached(): Promise<Record<string, unknown>> {
    if (this.cache === undefined) this.cache = await this.loadInitialValue()
    return this.cache
  }

  async setCached(value: Record<string, unknown>): Promise<void> {
    this.cache = value
    if (!this.memoryOnly) await this.persist(value)
  }

  async setCachedPartial(value: Record<string, unknown>): Promise<void> {
    const current = await this.getCached()
    const next = { ...current, ...value }
    this.cache = next
    if (!this.memoryOnly) await this.persist(next)
  }

  private async persist(value: Record<string, unknown>): Promise<void> {
    this.chain = this.chain
      .then(async () => {
        if (!encryptionAvailable()) return
        await ensureDir(dirname(this.path))
        const encrypted = safeStorage.encryptString(JSON.stringify(value))
        await writeFileAtomic(this.path, encrypted)
        await restrictPathPermissions(this.path, false)
      })
      .catch((error) => log.error('Failed to write encrypted auth cache', error))
    await this.chain
  }
}

export function createAuthCacheFactory(): CacheFactory {
  const memoryOnly = !encryptionAvailable()
  if (memoryOnly) log.warn('OS encryption unavailable: Microsoft session will not persist on disk')
  const dir = authCacheDir()
  return ({ cacheName }) => new EncryptedCache(join(dir, `${cacheName}.bin`), memoryOnly)
}

export async function clearAuthCache(): Promise<void> {
  const dir = authCacheDir()
  if (!(await pathExists(dir))) return
  try {
    await rm(dir, { recursive: true, force: true })
    log.info('Microsoft token cache cleared')
  } catch (error) {
    log.warn('Could not clear the Microsoft token cache', error)
  }
}
