/* OS-encrypted secret storage (CurseForge API key) using Electron safeStorage. */
import { safeStorage } from 'electron'
import { readFile } from 'fs/promises'
import { join } from 'path'
import { configDir } from '../paths'
import { pathExists, writeFileAtomic } from '../util/fs'
import { log } from '../util/logger'

const secretsPath = (): string => join(configDir(), 'secrets.bin')

let cache: Record<string, string> | null = null
let memoryOnly = false

function encryptionAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable()
  } catch {
    return false
  }
}

async function load(): Promise<Record<string, string>> {
  if (cache) return cache
  if (!encryptionAvailable()) {
    memoryOnly = true
    cache = {}
    return cache
  }
  try {
    if (!(await pathExists(secretsPath()))) {
      cache = {}
      return cache
    }
    const encrypted = await readFile(secretsPath())
    const parsed = JSON.parse(safeStorage.decryptString(encrypted)) as Record<string, unknown>
    cache = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string') cache[key] = value
    }
    return cache
  } catch (error) {
    log.warn('Could not read encrypted secrets store', error)
    cache = {}
    return cache
  }
}

async function persist(): Promise<void> {
  if (!cache) return
  if (memoryOnly || !encryptionAvailable()) {
    memoryOnly = true
    return
  }
  const encrypted = safeStorage.encryptString(JSON.stringify(cache))
  await writeFileAtomic(secretsPath(), encrypted)
}

export async function getSecret(name: string): Promise<string | null> {
  const data = await load()
  return data[name] ?? null
}

export async function setSecret(name: string, value: string): Promise<void> {
  const data = await load()
  if (!encryptionAvailable()) {
    memoryOnly = true
    data[name] = value
    log.warn('OS encryption is unavailable; the secret is kept in memory for this session only')
    return
  }
  data[name] = value
  await persist()
}

export async function deleteSecret(name: string): Promise<void> {
  const data = await load()
  delete data[name]
  if (await pathExists(secretsPath())) await persist()
}

export function secretsEncryptionAvailable(): boolean {
  return encryptionAvailable()
}
