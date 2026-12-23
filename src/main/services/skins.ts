/* Minecraft Java skin validation and Mojang profile/skin API calls. */
import { randomBytes } from 'crypto'
import type {
  SkinCatalogFile,
  SkinCatalogItem,
  SkinCatalogQuery,
  SkinCatalogResult,
  SkinProfile,
  SkinVariant
} from '../../shared/types'
import { MAX_SKIN_FILE_BYTES, USER_AGENT } from '../../shared/catalog'
import { AppError, errorMessage } from '../util/errors'
import { fetchJson } from '../util/http'
import { log } from '../util/logger'

const PROFILE_ENDPOINT = 'https://api.minecraftservices.com/minecraft/profile'
const SKINS_ENDPOINT = 'https://api.minecraftservices.com/minecraft/profile/skins'
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const REQUEST_TIMEOUT_MS = 30_000
const MAX_BASE64_LENGTH = Math.ceil(MAX_SKIN_FILE_BYTES / 3) * 4 + 64

export interface ValidatedSkinUpload {
  fileName: string
  variant: SkinVariant
  data: Buffer
  width: number
  height: number
}

interface MinecraftSkin {
  id?: unknown
  state?: unknown
  url?: unknown
  variant?: unknown
}

interface MinecraftProfile {
  id?: unknown
  name?: unknown
  skins?: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function normalizeSkinUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  return trimmed.replace(/^http:\/\/(textures\.minecraft\.net\/)/i, 'https://$1')
}

function sanitizeFileName(value: unknown): string {
  const base = String(value || 'skin.png').split(/[\\/]/).pop() || 'skin.png'
  const cleaned = base.replace(/[^A-Za-z0-9._ -]/g, '_').trim().slice(0, 80) || 'skin'
  const stem = cleaned.replace(/\.png$/i, '').replace(/[. ]+$/g, '') || 'skin'
  return `${stem}.png`
}

function transportError(error: unknown, fallbackCode: string): AppError {
  if (error instanceof AppError) return error
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : ''
  const detail = `${errorMessage(error)} ${cause}`.trim()
  if (error instanceof Error && error.name === 'AbortError') {
    return new AppError('TIMEOUT', 'The request to Minecraft timed out.')
  }
  if (/abort|timed out|timeout/i.test(detail)) {
    return new AppError('TIMEOUT', 'The request to Minecraft timed out.')
  }
  if (/fetch failed|ENOTFOUND|ECONNRESET|ECONNREFUSED|EAI_AGAIN|network/i.test(detail)) {
    return new AppError('NETWORK', 'Could not reach the Minecraft services.')
  }
  return new AppError(fallbackCode, errorMessage(error))
}

async function apiError(response: Response, action: 'profile' | 'upload'): Promise<AppError> {
  let serverMessage = ''
  try {
    const text = await response.text()
    if (text) {
      try {
        const parsed: unknown = JSON.parse(text)
        if (isRecord(parsed)) {
          const candidate = parsed.errorMessage ?? parsed.error
          if (typeof candidate === 'string') serverMessage = candidate
        }
      } catch {
        serverMessage = text
      }
    }
  } catch {
    /* the status code is enough to classify the failure */
  }
  log.warn('Minecraft skin request failed', {
    action,
    status: response.status,
    serverMessage: serverMessage.slice(0, 180)
  })
  if (response.status === 401) {
    return new AppError('MSA_SESSION_EXPIRED', 'The Microsoft session has expired. Sign in again to continue.')
  }
  if (response.status === 429) {
    return new AppError('SKIN_RATE_LIMITED', 'Minecraft limited skin changes. Wait a few minutes and try again.')
  }
  if (action === 'profile' && (response.status === 403 || response.status === 404)) {
    return new AppError('MSA_NO_JAVA', 'This account no longer has access to Minecraft: Java Edition.')
  }
  if (action === 'profile') {
    return new AppError('SKIN_PROFILE_FAILED', serverMessage || 'Could not load the Minecraft profile.')
  }
  return new AppError('SKIN_UPLOAD_FAILED', serverMessage || 'Minecraft rejected or could not save the skin.')
}

function readProfile(raw: unknown): SkinProfile | null {
  if (!isRecord(raw)) return null
  const profile = raw as MinecraftProfile
  if (typeof profile.id !== 'string' || !profile.id || typeof profile.name !== 'string' || !profile.name) {
    return null
  }
  const skins = Array.isArray(profile.skins)
    ? profile.skins.filter((entry): entry is MinecraftSkin => isRecord(entry))
    : []
  const active = skins.find(
    (skin) => typeof skin.state === 'string' && skin.state.toUpperCase() === 'ACTIVE'
  ) ?? skins[0]
  const skinUrl = normalizeSkinUrl(active?.url) ?? null
  const rawVariant = typeof active?.variant === 'string' ? active.variant.toLowerCase() : ''
  const variant: SkinVariant | null = skinUrl ? (rawVariant === 'slim' ? 'slim' : 'classic') : null
  return { id: profile.id, name: profile.name, skinUrl, variant }
}

/** Reads the active skin URL and arm model from a Minecraft profile response. */
export function extractSkinInfo(profile: unknown): { skinUrl?: string; variant?: SkinVariant } {
  const parsed = readProfile(profile)
  if (!parsed) return {}
  return {
    skinUrl: parsed.skinUrl ?? undefined,
    variant: parsed.variant ?? undefined
  }
}

/** Validates the upload payload from the renderer before decoding or calling Mojang. */
export function validateSkinUpload(input: unknown): ValidatedSkinUpload {
  if (!isRecord(input)) {
    throw new AppError('SKIN_FILE_INVALID', 'The skin file is not valid.')
  }
  const variant = input.variant
  if (variant !== 'classic' && variant !== 'slim') {
    throw new AppError('SKIN_UPLOAD_FAILED', 'The selected skin model is not valid.')
  }
  if (typeof input.dataBase64 !== 'string' || !input.dataBase64.trim()) {
    throw new AppError('SKIN_FILE_INVALID', 'The skin file is empty or not a PNG.')
  }
  const compact = input.dataBase64.replace(/^data:image\/png;base64,/i, '').replace(/\s+/g, '')
  if (compact.length > MAX_BASE64_LENGTH) {
    throw new AppError('SKIN_FILE_TOO_LARGE', 'The skin file is too large.')
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) {
    throw new AppError('SKIN_FILE_INVALID', 'The skin file is not a valid PNG.')
  }
  const data = Buffer.from(compact, 'base64')
  if (!data.length) {
    throw new AppError('SKIN_FILE_INVALID', 'The skin file is empty or not a PNG.')
  }
  if (data.length > MAX_SKIN_FILE_BYTES) {
    throw new AppError('SKIN_FILE_TOO_LARGE', 'The skin file is too large.')
  }
  if (data.length < 33 || !data.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new AppError('SKIN_FILE_INVALID', 'The skin file is not a valid PNG.')
  }
  const chunkLength = data.readUInt32BE(8)
  const chunkType = data.subarray(12, 16).toString('ascii')
  if (chunkLength !== 13 || chunkType !== 'IHDR') {
    throw new AppError('SKIN_FILE_INVALID', 'The skin file is damaged or not a valid PNG.')
  }
  const width = data.readUInt32BE(16)
  const height = data.readUInt32BE(20)
  if (width !== 64 || (height !== 64 && height !== 32)) {
    throw new AppError('SKIN_DIMENSIONS_INVALID', 'Skins must be 64x64 or 64x32 pixels.')
  }
  return {
    fileName: sanitizeFileName(input.fileName),
    variant,
    data,
    width,
    height
  }
}

interface MultipartPart {
  name: string
  value: string | Buffer
  fileName?: string
  contentType?: string
}

function buildMultipart(boundary: string, parts: MultipartPart[]): Buffer {
  const chunks: Buffer[] = []
  for (const part of parts) {
    chunks.push(Buffer.from(`--${boundary}\r\n`, 'utf8'))
    const disposition = part.fileName
      ? `Content-Disposition: form-data; name="${part.name}"; filename="${part.fileName}"\r\n`
      : `Content-Disposition: form-data; name="${part.name}"\r\n`
    chunks.push(Buffer.from(disposition, 'utf8'))
    if (part.contentType) chunks.push(Buffer.from(`Content-Type: ${part.contentType}\r\n`, 'utf8'))
    chunks.push(Buffer.from('\r\n', 'utf8'))
    chunks.push(typeof part.value === 'string' ? Buffer.from(part.value, 'utf8') : part.value)
    chunks.push(Buffer.from('\r\n', 'utf8'))
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'))
  return Buffer.concat(chunks)
}

async function request(
  url: string,
  init: RequestInit,
  fallbackCode: string
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } catch (error) {
    throw transportError(error, fallbackCode)
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchSkinProfile(accessToken: string): Promise<SkinProfile> {
  const response = await request(
    PROFILE_ENDPOINT,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
        'User-Agent': USER_AGENT
      }
    },
    'SKIN_PROFILE_FAILED'
  )
  if (!response.ok) throw await apiError(response, 'profile')
  const body: unknown = await response.json().catch(() => null)
  const profile = readProfile(body)
  if (!profile) {
    throw new AppError('SKIN_PROFILE_FAILED', 'Minecraft returned an invalid profile response.')
  }
  return profile
}

export async function uploadValidatedSkin(
  accessToken: string,
  upload: ValidatedSkinUpload
): Promise<SkinProfile> {
  const boundary = `----PLETONBoundary${randomBytes(16).toString('hex')}`
  const body = buildMultipart(boundary, [
    { name: 'variant', value: upload.variant },
    { name: 'file', value: upload.data, fileName: upload.fileName, contentType: 'image/png' }
  ])
  const response = await request(
    SKINS_ENDPOINT,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'User-Agent': USER_AGENT
      },
      body
    },
    'SKIN_UPLOAD_FAILED'
  )
  if (!response.ok) throw await apiError(response, 'upload')
  const text = await response.text().catch(() => '')
  if (text.trim()) {
    try {
      const profile = readProfile(JSON.parse(text) as unknown)
      if (profile) return profile
    } catch {
      /* fall back to fetching the profile below */
    }
  }
  log.info('Skin upload response did not include a profile; refreshing it')
  return fetchSkinProfile(accessToken)
}

const CATALOG_API = 'https://mosaicary.com/api/skins'
const CATALOG_CREDIT = { text: 'Catalogue by Mosaicary', url: 'https://mosaicary.com/skins?from=pleton' }
const catalogFiles = new Map<string, SkinCatalogFile>()
const remoteSkinFiles = new Map<string, SkinCatalogFile>()

function catalogString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/** Lists public 64x64 skins from the Mosaicary catalogue. */
export async function fetchSkinCatalog(query: SkinCatalogQuery): Promise<SkinCatalogResult> {
  const input = isRecord(query) ? query : {}
  const params = new URLSearchParams()
  params.set('per', String(Math.min(Math.max(Number(input.per) || 24, 1), 48)))
  params.set('page', String(Math.max(Math.floor(Number(input.page) || 1), 1)))
  params.set('size', '64')
  params.set('sort', input.sort === 'new' || input.sort === 'downloads' ? input.sort : 'popular')
  params.set('from', 'pleton')
  const search = catalogString(input.query)
  if (search) params.set('q', search.slice(0, 80))
  if (input.arms === 'classic' || input.arms === 'slim') params.set('arms', input.arms)
  if (['girls', 'boys', 'characters', 'creatures'].includes(String(input.category))) {
    params.set('category', String(input.category))
  }
  const raw = await fetchJson<Record<string, unknown>>(`${CATALOG_API}?${params.toString()}`, {
    timeoutMs: 15_000
  }).catch((error: unknown) => {
    if (error instanceof AppError) throw error
    throw new AppError('NETWORK', 'Could not reach the skin catalogue.')
  })
  const items: SkinCatalogItem[] = []
  for (const entry of Array.isArray(raw.skins) ? raw.skins : []) {
    if (!isRecord(entry)) continue
    const id = catalogString(entry.id)
    const name = catalogString(entry.name)
    const picture = catalogString(entry.picture)
    if (!id || !/^[0-9A-Za-z]{12}$/.test(id) || !name || !picture) continue
    if (Number(entry.width) !== 64 || Number(entry.height) !== 64) continue
    items.push({
      id,
      name,
      by: catalogString(entry.by),
      picture,
      arms: entry.arms === 'slim' ? 'slim' : 'classic',
      license: catalogString(entry.license),
      page: catalogString(entry.page)
    })
  }
  return {
    items,
    page: Math.max(Math.floor(Number(raw.page) || 1), 1),
    pages: Math.max(Math.floor(Number(raw.pages) || 1), 1),
    total: Math.max(Math.floor(Number(raw.total) || items.length), 0),
    credit: CATALOG_CREDIT
  }
}

/** Downloads one catalogue skin as a validated 64x64 PNG. */
export async function downloadCatalogSkin(id: string): Promise<SkinCatalogFile> {
  if (typeof id !== 'string' || !/^[0-9A-Za-z]{12}$/.test(id)) {
    throw new AppError('SKIN_FILE_INVALID', 'The skin id is not valid.')
  }
  const cached = catalogFiles.get(id)
  if (cached) return cached
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(`${CATALOG_API}/${id}.png?from=pleton`, {
      headers: { Accept: 'image/png', 'User-Agent': USER_AGENT },
      signal: controller.signal
    })
  } catch (error) {
    throw transportError(error, 'SKIN_CATALOG_FILE_FAILED')
  } finally {
    clearTimeout(timer)
  }
  if (!response.ok) {
    if (response.status === 429) {
      throw new AppError('SKIN_RATE_LIMITED', 'The skin catalogue limited downloads. Wait a moment and try again.')
    }
    throw new AppError('SKIN_CATALOG_FILE_FAILED', `Could not download the skin (HTTP ${response.status}).`)
  }
  const data = Buffer.from(await response.arrayBuffer())
  if (data.length > MAX_SKIN_FILE_BYTES) {
    throw new AppError('SKIN_FILE_TOO_LARGE', 'The skin file is too large.')
  }
  if (data.length < 33 || !data.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new AppError('SKIN_FILE_INVALID', 'The downloaded skin is not a valid PNG.')
  }
  const width = data.readUInt32BE(16)
  const height = data.readUInt32BE(20)
  if (width !== 64 || height !== 64) {
    throw new AppError('SKIN_DIMENSIONS_INVALID', 'The online skin is not 64x64 pixels.')
  }
  const file: SkinCatalogFile = {
    dataBase64: data.toString('base64'),
    width,
    height,
    sizeBytes: data.length
  }
  catalogFiles.set(id, file)
  return file
}

/** Downloads the active Minecraft texture from Mojang so the renderer can preview and edit it. */
export async function fetchRemoteSkinTexture(url: string): Promise<SkinCatalogFile> {
  if (typeof url !== 'string' || !url) {
    throw new AppError('INVALID_URL', 'The skin URL is not valid.')
  }
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new AppError('INVALID_URL', 'The skin URL is not valid.')
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'textures.minecraft.net') {
    throw new AppError('INVALID_URL', 'Only Minecraft skin textures can be read.')
  }
  const cacheKey = parsed.toString()
  const cached = remoteSkinFiles.get(cacheKey)
  if (cached) return cached
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(cacheKey, {
      headers: { Accept: 'image/png', 'User-Agent': USER_AGENT },
      signal: controller.signal
    })
  } catch (error) {
    throw transportError(error, 'SKIN_PROFILE_FAILED')
  } finally {
    clearTimeout(timer)
  }
  if (!response.ok) {
    throw new AppError('SKIN_PROFILE_FAILED', `Could not load the current skin (HTTP ${response.status}).`)
  }
  const data = Buffer.from(await response.arrayBuffer())
  if (data.length > MAX_SKIN_FILE_BYTES) {
    throw new AppError('SKIN_FILE_TOO_LARGE', 'The skin file is too large.')
  }
  if (data.length < 33 || !data.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new AppError('SKIN_FILE_INVALID', 'The current skin is not a valid PNG.')
  }
  const width = data.readUInt32BE(16)
  const height = data.readUInt32BE(20)
  if (width !== 64 || (height !== 64 && height !== 32)) {
    throw new AppError('SKIN_DIMENSIONS_INVALID', 'The current skin has an unsupported size.')
  }
  const file: SkinCatalogFile = {
    dataBase64: data.toString('base64'),
    width,
    height,
    sizeBytes: data.length
  }
  remoteSkinFiles.set(cacheKey, file)
  return file
}
