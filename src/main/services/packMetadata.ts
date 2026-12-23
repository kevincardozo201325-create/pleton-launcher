/* Resolves Modrinth project metadata for an installed archive by its SHA1 hash. */
import { stat } from 'fs/promises'
import { MODRINTH_API } from '../../shared/catalog'
import { hashFile } from '../util/fs'
import { fetchJson } from '../util/http'

export interface ModrinthPackMetadata {
  title: string
  description?: string
  iconUrl?: string
  versionNumber?: string
}

const cache = new Map<string, { signature: string; value: Promise<ModrinthPackMetadata | null> }>()

export async function lookupModrinthFileMetadata(path: string): Promise<ModrinthPackMetadata | null> {
  if (!/\.zip$/i.test(path)) return null
  const info = await stat(path).catch(() => null)
  if (!info?.isFile()) return null
  const signature = `${info.size}:${info.mtimeMs}`
  const cached = cache.get(path)
  if (cached?.signature === signature) return cached.value
  const value = (async (): Promise<ModrinthPackMetadata | null> => {
    try {
      const sha1 = await hashFile(path, 'sha1').catch(() => null)
      if (!sha1) return null
      const version = await fetchJson<{ project_id?: string; version_number?: string }>(
        `${MODRINTH_API}/version_file/${sha1}?algorithm=sha1`,
        { timeoutMs: 5000, retries: 0 }
      ).catch(() => null)
      if (!version?.project_id) return null
      const project = await fetchJson<{ title?: string; description?: string; icon_url?: string | null }>(
        `${MODRINTH_API}/project/${version.project_id}`,
        { timeoutMs: 5000, retries: 0 }
      ).catch(() => null)
      if (!project?.title) return null
      return {
        title: project.title,
        description: project.description || undefined,
        iconUrl: project.icon_url || undefined,
        versionNumber: version.version_number || undefined
      }
    } catch {
      return null
    }
  })()
  cache.set(path, { signature, value })
  return value
}
