/* Reads pack.png from installed Java resource packs, data packs and shaders. */
import { stat } from 'fs/promises'
import { inflateRawSync } from 'zlib'
import { open, readAllEntries, readEntry } from '@xmcl/unzip'

const MAX_ICON_BYTES = 2 * 1024 * 1024
const cache = new Map<string, { signature: string; iconDataUrl: string | null }>()

function imageDataUrl(bytes: Buffer): string | null {
  let mime: string | null = null
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) mime = 'image/png'
  else if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) mime = 'image/jpeg'
  else if (bytes.length >= 6 && /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('ascii'))) mime = 'image/gif'
  else if (bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP') mime = 'image/webp'
  return mime ? `data:${mime};base64,${bytes.toString('base64')}` : null
}

export async function readPackIcon(path: string): Promise<string | null> {
  if (!/\.zip$/i.test(path)) return null
  const info = await stat(path).catch(() => null)
  if (!info?.isFile()) return null
  const signature = `${info.size}:${info.mtimeMs}`
  const cached = cache.get(path)
  if (cached?.signature === signature) return cached.iconDataUrl
  let iconDataUrl: string | null = null
  try {
    const zip = await open(path)
    try {
      const entries = await readAllEntries(zip)
      const candidates = entries
        .filter((entry) => {
          const name = entry.fileName.replace(/\\/g, '/').toLowerCase()
          return (
            !name.endsWith('/') &&
            (name === 'pack.png' || name.endsWith('/pack.png')) &&
            entry.uncompressedSize > 0 &&
            entry.uncompressedSize <= MAX_ICON_BYTES
          )
        })
        .sort((a, b) => a.fileName.split('/').length - b.fileName.split('/').length)
      for (const entry of candidates.slice(0, 3)) {
        try {
          const bytes =
            entry.compressionMethod === 0
              ? await readEntry(zip, entry)
              : entry.compressionMethod === 8
                ? inflateRawSync(
                    await readEntry(zip, entry, { decompress: false, decrypt: null, start: null, end: null }),
                    { maxOutputLength: MAX_ICON_BYTES }
                  )
                : null
          const icon = bytes && bytes.length === entry.uncompressedSize ? imageDataUrl(bytes) : null
          if (icon) {
            iconDataUrl = icon
            break
          }
        } catch {
          /* try next candidate */
        }
      }
    } finally {
      zip.close()
    }
  } catch {
    iconDataUrl = null
  }
  cache.set(path, { signature, iconDataUrl })
  return iconDataUrl
}
