import { randomUUID } from 'crypto'
import { readFile, rm, stat } from 'fs/promises'
import { basename, extname, join } from 'path'
import type { CustomFont, CustomFontFormat } from '../../shared/types'
import { configDir } from '../paths'
import { AppError } from '../util/errors'
import { readJson, writeFileAtomic, writeJsonAtomic } from '../util/fs'

const MAX_FONT_BYTES = 10 * 1024 * 1024
const FORMATS: CustomFontFormat[] = ['ttf', 'otf', 'woff', 'woff2']
const ID_PATTERN = /^custom:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const MIME: Record<CustomFontFormat, string> = {
  ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2'
}

function fontDirectory(): string {
  return join(configDir(), 'fonts')
}

function fontIndex(): string {
  return join(fontDirectory(), 'index.json')
}

function fontFile(font: CustomFont): string {
  return join(fontDirectory(), `${font.id.slice('custom:'.length)}.${font.format}`)
}

function matchesFormat(bytes: Buffer, format: CustomFontFormat): boolean {
  if (bytes.length < 12) return false
  const signature = bytes.subarray(0, 4).toString('latin1')
  if (format === 'ttf') return bytes.readUInt32BE(0) === 0x00010000 || signature === 'true'
  return signature === ({ otf: 'OTTO', woff: 'wOFF', woff2: 'wOF2' })[format]
}

class CustomFontService {
  private pending: Promise<unknown> = Promise.resolve()

  private change<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.pending.then(operation, operation)
    this.pending = next.catch(() => undefined)
    return next
  }

  async list(): Promise<CustomFont[]> {
    const entries = await readJson<unknown>(fontIndex(), [])
    if (!Array.isArray(entries)) return []
    return entries.filter((entry): entry is CustomFont =>
      !!entry && typeof entry.id === 'string' && ID_PATTERN.test(entry.id) &&
      typeof entry.name === 'string' && FORMATS.includes(entry.format)
    )
  }

  async importFile(path: string): Promise<CustomFont> {
    const format = extname(path).slice(1).toLowerCase() as CustomFontFormat
    if (!FORMATS.includes(format)) throw new AppError('FONT_INVALID', 'Unsupported font format.')
    const info = await stat(path)
    if (!info.isFile() || info.size > MAX_FONT_BYTES) {
      throw new AppError('FONT_INVALID', 'Font files must be 10 MB or smaller.')
    }
    const bytes = await readFile(path)
    if (bytes.length > MAX_FONT_BYTES || !matchesFormat(bytes, format)) {
      throw new AppError('FONT_INVALID', 'Invalid font file.')
    }
    return this.change(async () => {
      const font: CustomFont = {
        id: `custom:${randomUUID()}`,
        name: basename(path, extname(path)).trim().slice(0, 80) || 'Custom font',
        format
      }
      const entries = await this.list()
      await writeFileAtomic(fontFile(font), bytes)
      try {
        await writeJsonAtomic(fontIndex(), [...entries, font])
      } catch (error) {
        await rm(fontFile(font), { force: true }).catch(() => undefined)
        throw error
      }
      return font
    })
  }

  async read(id: CustomFont['id']): Promise<string> {
    const font = (await this.list()).find((entry) => entry.id === id)
    if (!font) throw new AppError('FONT_NOT_FOUND', 'Font not found.')
    const bytes = await readFile(fontFile(font))
    return `data:${MIME[font.format]};base64,${bytes.toString('base64')}`
  }

  async remove(id: CustomFont['id']): Promise<void> {
    return this.change(async () => {
      const entries = await this.list()
      const font = entries.find((entry) => entry.id === id)
      if (!font) return
      await writeJsonAtomic(fontIndex(), entries.filter((entry) => entry.id !== id))
      await rm(fontFile(font), { force: true }).catch(() => undefined)
    })
  }
}

export const customFontService = new CustomFontService()
