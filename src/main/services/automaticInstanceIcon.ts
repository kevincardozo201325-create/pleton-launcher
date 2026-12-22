import { readdir, stat } from 'fs/promises'
import { join } from 'path'
import { MODRINTH_API, USER_AGENT } from '../../shared/catalog'
import type { InstalledModMeta, ProviderId } from '../../shared/types'
import { profileDir, profileFilePath, profileGameDir } from '../paths'
import { hashFile, pathExists, readJson, writeJsonAtomic } from '../util/fs'
import { fetchJson } from '../util/http'
import { log } from '../util/logger'
import { modsByIds, type CurseforgeRawMod } from './providers/curseforge'

const CACHE_LIFETIME = 6 * 60 * 60 * 1000
const RETRY_DELAY = 5 * 60 * 1000
const MAX_IMAGE_BYTES = 2 * 1024 * 1024

type ProjectRef = { provider: ProviderId; projectId: string }
type CachedFile = { signature: string; project: ProjectRef | null }
type IconCache = {
  fingerprint: string
  checkedAt: number
  files: Record<string, CachedFile>
  winner: string | null
  image: string | null
  imageUrl: string | null
}
type ProjectInfo = { id: string; project_type: string; downloads: number; icon_url: string | null }
type Job = { root: string; id: string; allowCurseForge: boolean; onChanged: () => void }

const pending = new Map<string, Job>()
const running = new Set<string>()
const retryAfter = new Map<string, number>()
let timer: ReturnType<typeof setTimeout> | undefined

function cachePath(root: string, id: string): string {
  return join(profileDir(root, id), 'automatic-icon.json')
}

export async function readAutomaticIcon(root: string, id: string): Promise<string | null> {
  const cache = await readJson<IconCache | null>(cachePath(root, id), null)
  return cache?.image ?? null
}

async function mapInBatches<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const result: R[] = []
  for (let i = 0; i < items.length; i += size) {
    result.push(...await Promise.all(items.slice(i, i + size).map(fn)))
  }
  return result
}

async function imageData(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(15000)
  })
  const mime = response.headers.get('content-type')?.split(';')[0].toLowerCase()
  if (!response.ok || !mime || !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mime)) {
    throw new Error('No se pudo descargar el icono del mod.')
  }
  if (Number(response.headers.get('content-length') ?? 0) > MAX_IMAGE_BYTES) throw new Error('Icono demasiado grande.')
  const reader = response.body?.getReader()
  if (!reader) throw new Error('El icono está vacío.')
  const chunks: Buffer[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_IMAGE_BYTES) throw new Error('Icono demasiado grande.')
      chunks.push(Buffer.from(value))
    }
  } finally {
    await reader.cancel().catch(() => undefined)
  }
  if (!size) throw new Error('El icono está vacío.')
  return `data:${mime};base64,${Buffer.concat(chunks).toString('base64')}`
}

async function refresh(job: Job): Promise<boolean> {
  const { root, id } = job
  if (!(await pathExists(profileFilePath(root, id)))) return false
  const path = cachePath(root, id)
  const previous = await readJson<IconCache | null>(path, null)
  const modsPath = join(profileGameDir(root, id), 'mods')
  const entries = await readdir(modsPath, { withFileTypes: true }).catch(() => [])
  const names = entries.filter((entry) => entry.isFile() && /\.jar(?:\.disabled)?$/i.test(entry.name)).map((entry) => entry.name).sort()
  const signatures = await mapInBatches(names, 8, async (name) => {
    const info = await stat(join(modsPath, name)).catch(() => null)
    return [name, info ? `${info.size}:${info.mtimeMs}` : ''] as const
  })
  const sidecar = await readJson<Record<string, InstalledModMeta>>(join(modsPath, '.pleton-index.json'), {})
  const fingerprint = JSON.stringify(signatures.map(([name, signature]) => [name, signature, sidecar[name]?.provider, sidecar[name]?.projectId]))
  if (previous?.fingerprint === fingerprint && Date.now() - previous.checkedAt < CACHE_LIFETIME) return false

  const files: Record<string, CachedFile> = {}
  const unknown: string[] = []
  for (const [name, signature] of signatures) {
    const meta = sidecar[name]
    const cached = previous?.files?.[name]
    const project = meta?.projectId && (meta.provider === 'modrinth' || meta.provider === 'curseforge')
      ? { provider: meta.provider, projectId: meta.projectId }
      : cached?.signature === signature ? cached.project : null
    files[name] = { signature, project }
    if (!project && !(cached?.signature === signature && cached.project === null)) unknown.push(name)
  }

  try {
    // Imported mods may not have a PLETON index. Modrinth can identify them by file hash.
    const hashes = await mapInBatches(unknown, 3, async (name) => ({ name, hash: await hashFile(join(modsPath, name), 'sha1') }))
    for (let i = 0; i < hashes.length; i += 100) {
      const batch = hashes.slice(i, i + 100)
      const versions = await fetchJson<Record<string, { project_id: string }>>(`${MODRINTH_API}/version_files`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hashes: batch.map((item) => item.hash), algorithm: 'sha1' }),
        timeoutMs: 15000,
        retries: 0
      })
      for (const { name, hash } of batch) {
        if (versions[hash]?.project_id) files[name].project = { provider: 'modrinth', projectId: versions[hash].project_id }
      }
    }

    const refs = new Map<string, ProjectRef>()
    for (const file of Object.values(files)) {
      if (file.project) refs.set(`${file.project.provider}:${file.project.projectId}`, file.project)
    }
    const candidates: Array<{ key: string; downloads: number; url: string }> = []
    const modrinthIds = [...refs.values()].filter((ref) => ref.provider === 'modrinth').map((ref) => ref.projectId)
    for (let i = 0; i < modrinthIds.length; i += 100) {
      const ids = encodeURIComponent(JSON.stringify(modrinthIds.slice(i, i + 100)))
      const projects = await fetchJson<ProjectInfo[]>(`${MODRINTH_API}/projects?ids=${ids}`, { timeoutMs: 15000, retries: 0 })
      for (const project of projects) {
        if (project.project_type === 'mod' && project.icon_url) {
          candidates.push({ key: `modrinth:${project.id}`, downloads: project.downloads, url: project.icon_url })
        }
      }
    }
    const curseforgeIds = [...refs.values()].filter((ref) => ref.provider === 'curseforge').map((ref) => ref.projectId)
    let curseforgeMods: CurseforgeRawMod[] = []
    if (job.allowCurseForge && curseforgeIds.length) {
      // Previously installed projects can still use their saved details when CurseForge is unavailable.
      curseforgeMods = await modsByIds(curseforgeIds.map(Number)).catch(() => [])
    }
    const curseforgeById = new Map(curseforgeMods.map((mod) => [String(mod.id), mod]))
    const savedCurseforge = new Map(Object.values(sidecar)
      .filter((meta) => meta.provider === 'curseforge' && meta.projectId)
      .map((meta) => [meta.projectId, meta]))
    for (const projectId of curseforgeIds) {
      const current = curseforgeById.get(projectId)
      const saved = savedCurseforge.get(projectId)
      const url = current?.logo?.thumbnailUrl ?? current?.logo?.url ?? saved?.iconUrl
      const downloads = current?.downloadCount ?? saved?.downloads
      if (url && typeof downloads === 'number') {
        candidates.push({ key: `curseforge:${projectId}`, downloads, url })
      }
    }
    candidates.sort((a, b) => b.downloads - a.downloads || a.key.localeCompare(b.key))
    const winner = candidates[0] ?? null
    const image = winner ? (previous?.imageUrl === winner.url && previous.image ? previous.image : await imageData(winner.url)) : null
    const next: IconCache = { fingerprint, checkedAt: Date.now(), files, winner: winner?.key ?? null, image, imageUrl: winner?.url ?? null }
    if (!(await pathExists(profileFilePath(root, id)))) return false
    await writeJsonAtomic(path, next)
    return (previous?.image ?? null) !== image
  } catch (error) {
    // A removed mod must not remain the instance icon when the catalog is unavailable.
    if (previous?.image && previous.winner && !Object.values(files).some((file) =>
      file.project && `${file.project.provider}:${file.project.projectId}` === previous.winner
    )) {
      if (!(await pathExists(profileFilePath(root, id)))) return false
      await writeJsonAtomic(path, { fingerprint, checkedAt: 0, files, winner: null, image: null, imageUrl: null } satisfies IconCache)
      return true
    }
    throw error
  }
}

function pump(): void {
  timer = undefined
  for (const [key, job] of pending) {
    if (running.size >= 2) break
    if (running.has(key)) continue
    pending.delete(key)
    running.add(key)
    void refresh(job).then((changed) => {
      retryAfter.delete(key)
      if (changed) job.onChanged()
    }).catch((error: unknown) => {
      retryAfter.set(key, Date.now() + RETRY_DELAY)
      log.warn('No se pudo actualizar el icono automático', { id: job.id, error: String(error) })
      setTimeout(() => queueAutomaticIcon(job), RETRY_DELAY + 1000).unref()
    }).finally(() => {
      running.delete(key)
      pump()
    })
  }
}

export function queueAutomaticIcon(job: Job): void {
  const key = JSON.stringify([job.root, job.id])
  if ((retryAfter.get(key) ?? 0) > Date.now()) return
  pending.set(key, job)
  if (!timer) timer = setTimeout(pump, 1200)
}
