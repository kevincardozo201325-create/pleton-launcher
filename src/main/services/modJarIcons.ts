import { open, readAllEntries, readEntry } from '@xmcl/unzip'
import { inflateRawSync } from 'zlib'
import { strFromU8, unzipSync } from 'fflate'

type ZipFile = Awaited<ReturnType<typeof open>>
type Entry = Awaited<ReturnType<typeof readAllEntries>>[number]

const METADATA_FILES = new Set([
  'fabric.mod.json', 'quilt.mod.json', 'META-INF/mods.toml',
  'META-INF/neoforge.mods.toml', 'mcmod.info', 'META-INF/MANIFEST.MF'
])
const MAX_METADATA_BYTES = 512 * 1024
const MAX_ICON_BYTES = 2 * 1024 * 1024
const MAX_NESTED_JAR_BYTES = 16 * 1024 * 1024

async function readSmallEntry(zip: ZipFile, entry: Entry, limit: number): Promise<Buffer> {
  if (entry.uncompressedSize > limit || entry.compressedSize > limit + 65536) {
    throw new Error('Mod entry is too large')
  }
  if (entry.compressionMethod === 0) return readEntry(zip, entry)
  if (entry.compressionMethod !== 8) throw new Error('Unsupported mod compression')
  // Read the compressed bytes directly so image reads also finish on Windows.
  const compressed = await readEntry(zip, entry, { decompress: false, decrypt: null, start: null, end: null })
  const bytes = inflateRawSync(compressed, { maxOutputLength: limit })
  if (bytes.length !== entry.uncompressedSize) throw new Error('Invalid mod entry size')
  return bytes
}

function normalizeEntry(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.?\/+/, '').toLowerCase()
}

function imageDataUrl(bytes: Buffer): string | null {
  let mime: string | null = null
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) mime = 'image/png'
  else if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) mime = 'image/jpeg'
  else if (bytes.length >= 6 && /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('ascii'))) mime = 'image/gif'
  else if (bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP') mime = 'image/webp'
  return mime ? `data:${mime};base64,${bytes.toString('base64')}` : null
}

function iconPriority(path: string, modId: string | null): number {
  const name = path.split('/').pop() ?? ''
  if (!/^(?:mod[_-]?)?(?:icon|logo)(?:[_-]?\d+)?\.(?:png|jpe?g|webp|gif)$/.test(name) && name !== 'pack.png') return 0
  if (modId && path.startsWith(`assets/${modId.toLowerCase()}/`)) return 3
  if (!path.includes('/')) return name === 'pack.png' ? 1 : 2
  return 0
}

function collectNestedIds(bytes: Buffer): string[] {
  const ids: string[] = []
  try {
    const files = unzipSync(bytes, {
      filter: (file) => file.name === 'fabric.mod.json' || file.name === 'quilt.mod.json'
    })
    for (const name of ['fabric.mod.json', 'quilt.mod.json']) {
      const data = files[name]
      if (!data) continue
      try {
        const parsed = JSON.parse(strFromU8(data)) as {
          id?: unknown
          provides?: unknown
          quilt_loader?: { id?: unknown; provides?: unknown }
        }
        const loader = name === 'quilt.mod.json' ? parsed.quilt_loader : parsed
        if (typeof loader?.id === 'string' && loader.id) ids.push(loader.id)
        const provides = loader?.provides
        if (Array.isArray(provides)) {
          for (const entry of provides) {
            if (typeof entry === 'string' && entry) ids.push(entry)
            else if (entry && typeof entry === 'object' && typeof (entry as { id?: unknown }).id === 'string') {
              ids.push((entry as { id: string }).id)
            }
          }
        }
      } catch {
        /* ignore unreadable nested metadata */
      }
    }
  } catch {
    /* ignore unreadable nested jar */
  }
  return ids
}

/** Reads only the metadata and icon entries, even for large mod archives. */
export async function readModJarContents<T extends { modId: string | null; iconPath?: string | null }>(
  path: string,
  parse: (files: Record<string, Uint8Array>) => T
): Promise<{ metadata: T; iconDataUrl: string | null; nestedIds: string[] }> {
  const zip = await open(path)
  try {
    const entries = await readAllEntries(zip)
    const files: Record<string, Uint8Array> = {}
    for (const entry of entries) {
      if (METADATA_FILES.has(entry.fileName) && entry.uncompressedSize <= MAX_METADATA_BYTES) {
        files[entry.fileName] = await readSmallEntry(zip, entry, MAX_METADATA_BYTES).catch(() => new Uint8Array())
      }
    }
    const metadata = parse(files)
    const nestedIds: string[] = []
    for (const entry of entries) {
      if (entry.fileName.endsWith('/') || entry.uncompressedSize <= 0) continue
      if (entry.uncompressedSize > MAX_NESTED_JAR_BYTES) continue
      if (!/^meta-inf\/jars\/.+\.jar$/.test(normalizeEntry(entry.fileName))) continue
      const bytes = await readSmallEntry(zip, entry, MAX_NESTED_JAR_BYTES).catch(() => null)
      if (bytes) nestedIds.push(...collectNestedIds(bytes))
    }
    const declared = metadata.iconPath ? normalizeEntry(metadata.iconPath) : null
    const candidates = entries
      .filter((entry) => !entry.fileName.endsWith('/') && entry.uncompressedSize > 0 && entry.uncompressedSize <= MAX_ICON_BYTES)
      .map((entry) => {
        const name = normalizeEntry(entry.fileName)
        return { entry, priority: declared === name ? 4 : iconPriority(name, metadata.modId) }
      })
      .filter((candidate) => candidate.priority > 0)
      .sort((a, b) => b.priority - a.priority || a.entry.fileName.localeCompare(b.entry.fileName))
    for (const candidate of candidates.slice(0, 5)) {
      const bytes = await readSmallEntry(zip, candidate.entry, MAX_ICON_BYTES).catch(() => null)
      const iconDataUrl = bytes && imageDataUrl(bytes)
      if (iconDataUrl) return { metadata, iconDataUrl, nestedIds }
    }
    return { metadata, iconDataUrl: null, nestedIds }
  } finally {
    zip.close()
  }
}
