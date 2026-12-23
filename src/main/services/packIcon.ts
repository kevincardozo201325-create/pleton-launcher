/* Reads pack.png and pack.mcmeta from installed Java resource packs, data packs and shaders. */
import { stat } from 'fs/promises'
import { inflateRawSync } from 'zlib'
import { open, readAllEntries, readEntry } from '@xmcl/unzip'

const MAX_ICON_BYTES = 2 * 1024 * 1024
const MAX_META_BYTES = 128 * 1024
const cache = new Map<string, { signature: string; info: PackArchiveInfo }>()

export interface PackArchiveInfo {
  iconDataUrl: string | null
  description?: string
}

type ZipFile = Awaited<ReturnType<typeof open>>
type ZipEntry = Awaited<ReturnType<typeof readAllEntries>>[number]

function imageDataUrl(bytes: Buffer): string | null {
  let mime: string | null = null
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) mime = 'image/png'
  else if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) mime = 'image/jpeg'
  else if (bytes.length >= 6 && /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('ascii'))) mime = 'image/gif'
  else if (bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP') mime = 'image/webp'
  return mime ? `data:${mime};base64,${bytes.toString('base64')}` : null
}

async function readSmallEntry(zip: ZipFile, entry: ZipEntry, limit: number): Promise<Buffer | null> {
  if (entry.uncompressedSize <= 0 || entry.uncompressedSize > limit) return null
  try {
    if (entry.compressionMethod === 0) return await readEntry(zip, entry)
    if (entry.compressionMethod !== 8) return null
    const compressed = await readEntry(zip, entry, { decompress: false, decrypt: null, start: null, end: null })
    const bytes = inflateRawSync(compressed, { maxOutputLength: limit })
    return bytes.length === entry.uncompressedSize ? bytes : null
  } catch {
    return null
  }
}

function plainText(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(plainText).filter(Boolean).join('')
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return [
      plainText(record.text),
      ...(Array.isArray(record.extra) ? record.extra.map(plainText) : [])
    ]
      .filter(Boolean)
      .join('')
  }
  return ''
}

function parseDescription(bytes: Buffer | null): string | undefined {
  if (!bytes) return undefined
  try {
    const parsed = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, '')) as { pack?: { description?: unknown } }
    const text = plainText(parsed?.pack?.description)
      .replace(/§./g, '')
      .replace(/\s+/g, ' ')
      .trim()
    return text ? text.slice(0, 240) : undefined
  } catch {
    return undefined
  }
}

export async function readPackInfo(path: string): Promise<PackArchiveInfo> {
  const empty: PackArchiveInfo = { iconDataUrl: null }
  if (!/\.zip$/i.test(path)) return empty
  const info = await stat(path).catch(() => null)
  if (!info?.isFile()) return empty
  const signature = `${info.size}:${info.mtimeMs}`
  const cached = cache.get(path)
  if (cached?.signature === signature) return cached.info
  let result: PackArchiveInfo = empty
  try {
    const zip = await open(path)
    try {
      const entries = await readAllEntries(zip)
      const normalized = (entry: ZipEntry): string => entry.fileName.replace(/\\/g, '/').toLowerCase()
      const metaEntry = entries.find((entry) => {
        const name = normalized(entry)
        return !name.endsWith('/') && (name === 'pack.mcmeta' || name.endsWith('/pack.mcmeta'))
      })
      const description = metaEntry ? parseDescription(await readSmallEntry(zip, metaEntry, MAX_META_BYTES)) : undefined
      const iconCandidates = entries
        .filter((entry) => {
          const name = normalized(entry)
          if (name.endsWith('/')) return false
          const base = name.split('/').pop() ?? ''
          if (!/^(pack|icon|logo)\.(png|jpe?g|webp|gif)$/.test(base)) return false
          return entry.uncompressedSize > 0 && entry.uncompressedSize <= MAX_ICON_BYTES
        })
        .sort((a, b) => {
          const aName = normalized(a)
          const bName = normalized(b)
          const rank = (name: string): number => (name === 'pack.png' ? 0 : name.startsWith('shaders/') ? 1 : name.split('/').length)
          return rank(aName) - rank(bName)
        })
      let iconDataUrl: string | null = null
      for (const entry of iconCandidates.slice(0, 4)) {
        const bytes = await readSmallEntry(zip, entry, MAX_ICON_BYTES)
        const icon = bytes ? imageDataUrl(bytes) : null
        if (icon) {
          iconDataUrl = icon
          break
        }
      }
      result = { iconDataUrl, ...(description ? { description } : {}) }
    } finally {
      zip.close()
    }
  } catch {
    result = empty
  }
  cache.set(path, { signature, info: result })
  return result
}
