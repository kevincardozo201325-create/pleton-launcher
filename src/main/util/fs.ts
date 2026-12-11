import { createHash } from 'crypto'
import { createReadStream } from 'fs'
import { constants } from 'fs'
import { access, copyFile, cp, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'fs/promises'
import { dirname, isAbsolute, join, normalize, relative, resolve, sep } from 'path'

export async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path, constants.F_OK)
    return true
  } catch {
    return false
  }
}

export async function ensureDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true })
}

export async function readJson<T>(path: string, fallback: T): Promise<T> {
  try {
    const content = await readFile(path, 'utf8')
    return JSON.parse(content) as T
  } catch {
    return fallback
  }
}

let writeCounter = 0

export async function writeJsonAtomic(path: string, value: unknown): Promise<void> {
  await ensureDir(dirname(path))
  const tmp = `${path}.${process.pid}.${Date.now()}.${writeCounter++}.tmp`
  await writeFile(tmp, JSON.stringify(value, null, 2), 'utf8')
  try {
    await rename(tmp, path)
  } catch {
    // Windows can fail to replace an open file. Retry once after removing the target.
    await rm(path, { force: true }).catch(() => undefined)
    await rename(tmp, path)
  }
}

export async function writeFileAtomic(path: string, data: Buffer | string): Promise<void> {
  await ensureDir(dirname(path))
  const tmp = `${path}.${process.pid}.${Date.now()}.${writeCounter++}.tmp`
  await writeFile(tmp, data)
  try {
    await rename(tmp, path)
  } catch {
    await rm(path, { force: true }).catch(() => undefined)
    await rename(tmp, path)
  }
}

export async function hashFile(path: string, algorithm: 'sha1' | 'sha256' | 'sha512'): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    const hash = createHash(algorithm)
    const stream = createReadStream(path)
    stream.on('error', reject)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolvePromise(hash.digest('hex')))
  })
}

export function safeFileName(input: string, fallback = 'file'): string {
  const base = input.split(/[/\\]/).pop() ?? fallback
  const cleaned = base
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\.+$/g, '')
    .trim()
  return cleaned.length > 0 ? cleaned.slice(0, 180) : fallback
}

export function isInside(parent: string, child: string): boolean {
  const rel = relative(resolve(parent), resolve(child))
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

export function safeJoin(parent: string, child: string): string {
  const normalized = normalize(child).replace(/^([/\\])+/, '')
  const target = resolve(parent, normalized)
  if (!isInside(parent, target)) throw new Error(`Unsafe path: ${child}`)
  return target
}

export function normalizeArchivePath(entry: string): string {
  const normalized = entry.replace(/\\/g, '/').replace(/^\/+/, '')
  const segments = normalized.split('/')
  if (segments.some((segment) => segment === '..' || segment === '.')) {
    throw new Error(`Unsafe archive entry: ${entry}`)
  }
  return segments.filter(Boolean).join(sep)
}

export async function copyDirectory(source: string, destination: string): Promise<void> {
  await ensureDir(dirname(destination))
  await cp(source, destination, { recursive: true, force: true, errorOnExist: false })
}

export async function copyFileEnsured(source: string, destination: string): Promise<void> {
  await ensureDir(dirname(destination))
  await copyFile(source, destination)
}

export async function moveDirectory(source: string, destination: string): Promise<void> {
  await ensureDir(dirname(destination))
  try {
    await rename(source, destination)
  } catch {
    await cp(source, destination, { recursive: true, force: false, errorOnExist: false })
    await rm(source, { recursive: true, force: true })
  }
}

export async function directorySize(path: string): Promise<number> {
  let total = 0
  try {
    const entries = await readdir(path, { withFileTypes: true })
    for (const entry of entries) {
      const full = join(path, entry.name)
      if (entry.isDirectory()) total += await directorySize(full)
      else if (entry.isFile()) {
        try {
          total += (await stat(full)).size
        } catch {
          /* file disappeared */
        }
      }
    }
  } catch {
    /* missing directory */
  }
  return total
}

export async function listDirectories(path: string): Promise<string[]> {
  try {
    const entries = await readdir(path, { withFileTypes: true })
    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  } catch {
    return []
  }
}

export async function listFiles(path: string): Promise<string[]> {
  try {
    const entries = await readdir(path, { withFileTypes: true })
    return entries.filter((entry) => entry.isFile()).map((entry) => entry.name)
  } catch {
    return []
  }
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

export function uniqueFileName(existing: Set<string>, desired: string): string {
  if (!existing.has(desired)) return desired
  const dot = desired.lastIndexOf('.')
  const stem = dot > 0 ? desired.slice(0, dot) : desired
  const ext = dot > 0 ? desired.slice(dot) : ''
  let index = 1
  while (existing.has(`${stem} (${index})${ext}`)) index++
  return `${stem} (${index})${ext}`
}
