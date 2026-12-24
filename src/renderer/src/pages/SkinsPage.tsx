import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import { AlertTriangle, ImageUp } from 'lucide-react'
import type { SkinProfile, SkinVariant } from '@shared/types'
import { MAX_SKIN_FILE_BYTES } from '@shared/catalog'
import { Avatar } from '../components/Avatar'
import { EmptyState } from '../components/EmptyState'
import { SkinCatalog } from '../components/SkinCatalog'
import { SkinPreview3D } from '../components/SkinPreview3D'
import { useApp } from '../store/app'
import { useT } from '../lib/useT'
import { errorCode, friendlyError } from '../lib/errors'
import { formatBytes } from '../lib/format'
import { findSkinPreset, type OnlineSkinSelection, type SkinPreset } from '../lib/skinCatalog'
import { SKIN_PARTS, type SkinPartId } from '../lib/skinParts'

interface UiError {
  code: string
  message: string
}

interface SelectedSkin {
  fileName: string
  dataUrl: string
  dataBase64: string
  width: number
  height: number
  sizeBytes: number
}

type UploadBase = {
  kind: 'upload'
  key: string
  fileName: string
  dataUrl: string
  dataBase64: string
  width: number
  height: number
  sizeBytes: number
}

type PresetBase = {
  kind: 'preset'
  key: string
  presetId: string
}

type SkinBase = UploadBase | PresetBase

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const ACCOUNT_ERROR_CODES = new Set([
  'MSA_SESSION_EXPIRED',
  'SKIN_ACCOUNT_REQUIRED',
  'MSA_NO_JAVA'
])

function uiError(code: string, message = ''): UiError {
  return { code, message }
}

function toUiError(error: unknown, fallbackCode: string): UiError {
  return uiError(errorCode(error) ?? fallbackCode, error instanceof Error ? error.message : '')
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(uiError('SKIN_FILE_INVALID'))
    reader.readAsDataURL(file)
  })
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(uiError('SKIN_COMPOSE_FAILED'))
    image.src = src
  })
}

async function prepareSkinFile(file: File): Promise<SelectedSkin> {
  if (file.size > MAX_SKIN_FILE_BYTES) throw uiError('SKIN_FILE_TOO_LARGE')
  if (file.size === 0) throw uiError('SKIN_FILE_INVALID')
  let buffer: ArrayBuffer
  try {
    buffer = await file.arrayBuffer()
  } catch {
    throw uiError('SKIN_FILE_INVALID')
  }
  const bytes = new Uint8Array(buffer)
  if (bytes.length < 33 || !PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) {
    throw uiError('SKIN_FILE_INVALID')
  }
  const view = new DataView(buffer)
  const chunkType = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15])
  if (view.getUint32(8) !== 13 || chunkType !== 'IHDR') {
    throw uiError('SKIN_FILE_INVALID')
  }
  const width = view.getUint32(16)
  const height = view.getUint32(20)
  if (width !== 64 || (height !== 64 && height !== 32)) {
    throw uiError('SKIN_DIMENSIONS_INVALID')
  }
  const raw = await readFileAsDataUrl(file)
  const comma = raw.indexOf(',')
  const dataBase64 = comma >= 0 ? raw.slice(comma + 1) : ''
  if (!dataBase64) throw uiError('SKIN_FILE_INVALID')
  const dataUrl = `data:image/png;base64,${dataBase64}`
  let image: HTMLImageElement
  try {
    image = await loadImage(dataUrl)
  } catch {
    throw uiError('SKIN_FILE_INVALID')
  }
  if (image.naturalWidth !== width || image.naturalHeight !== height) {
    throw uiError('SKIN_FILE_INVALID')
  }
  return {
    fileName: file.name || 'skin.png',
    dataUrl,
    dataBase64,
    width,
    height,
    sizeBytes: file.size
  }
}

function base64Size(dataBase64: string): number {
  const padding = dataBase64.endsWith('==') ? 2 : dataBase64.endsWith('=') ? 1 : 0
  return Math.floor((dataBase64.length * 3) / 4) - padding
}

function canvasSkin(canvas: HTMLCanvasElement, fileName: string): SelectedSkin {
  const dataUrl = canvas.toDataURL('image/png')
  const comma = dataUrl.indexOf(',')
  const dataBase64 = comma >= 0 ? dataUrl.slice(comma + 1) : ''
  if (!dataBase64) throw uiError('SKIN_COMPOSE_FAILED')
  const sizeBytes = base64Size(dataBase64)
  if (sizeBytes > MAX_SKIN_FILE_BYTES) throw uiError('SKIN_FILE_TOO_LARGE')
  return {
    fileName,
    dataUrl,
    dataBase64,
    width: canvas.width,
    height: canvas.height,
    sizeBytes
  }
}

async function presetToSkin(preset: SkinPreset): Promise<SelectedSkin> {
  const image = await loadImage(preset.asset)
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d')
  if (!context) throw uiError('SKIN_COMPOSE_FAILED')
  context.imageSmoothingEnabled = false
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0)
  return canvasSkin(canvas, `${preset.id}.png`)
}

async function bakePartsSkin(
  baseSrc: string,
  sourceSrc: string,
  parts: SkinPartId[],
  fileName: string
): Promise<SelectedSkin> {
  const [baseImage, sourceImage] = await Promise.all([loadImage(baseSrc), loadImage(sourceSrc)])
  if (baseImage.naturalWidth !== 64 || baseImage.naturalHeight !== 64) {
    throw uiError('SKIN_COMPOSE_FAILED')
  }
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const context = canvas.getContext('2d')
  if (!context) throw uiError('SKIN_COMPOSE_FAILED')
  context.imageSmoothingEnabled = false
  context.clearRect(0, 0, 64, 64)
  context.drawImage(baseImage, 0, 0)
  for (const part of SKIN_PARTS) {
    if (!parts.includes(part.id)) continue
    const [bx, by, bw, bh] = part.base
    context.clearRect(bx, by, bw, bh)
    context.drawImage(sourceImage, bx, by, bw, bh, bx, by, bw, bh)
    const [ox, oy, ow, oh] = part.overlay
    context.clearRect(ox, oy, ow, oh)
    if (sourceImage.naturalHeight >= 64) {
      context.drawImage(sourceImage, ox, oy, ow, oh, ox, oy, ow, oh)
    }
  }
  return canvasSkin(canvas, fileName)
}

function displaySkinUrl(url?: string | null): string | null {
  if (!url) return null
  return url.replace(/^http:\/\/(textures\.minecraft\.net\/)/i, 'https://$1')
}

export function SkinsPage() {
  const t = useT()
  const activeAccount = useApp((state) => state.activeAccount)
  const openModal = useApp((state) => state.openModal)
  const pushToast = useApp((state) => state.pushToast)

  const [profile, setProfile] = useState<SkinProfile | null>(null)
  const [profileError, setProfileError] = useState<unknown>(null)
  const [loadingProfile, setLoadingProfile] = useState(false)
  const [profileReloadKey, setProfileReloadKey] = useState(0)
  const [base, setBase] = useState<SkinBase | null>(null)
  const [presetSelected, setPresetSelected] = useState<{ key: string; skin: SelectedSkin } | null>(null)
  const [presetError, setPresetError] = useState<{ key: string; error: UiError } | null>(null)
  const [variant, setVariant] = useState<SkinVariant>(() => activeAccount?.skinVariant ?? 'classic')
  const [fileError, setFileError] = useState<UiError | null>(null)
  const [applyError, setApplyError] = useState<unknown>(null)
  const [applying, setApplying] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [currentSkinDataUrl, setCurrentSkinDataUrl] = useState<string | null>(null)
  const [catalogResetKey, setCatalogResetKey] = useState(0)
  const [partsPreviewRequest, setPartsPreviewRequest] = useState<{
    sourceUrl: string
    parts: SkinPartId[]
  } | null>(null)
  const [partsPreview, setPartsPreview] = useState<string | null>(null)
  const partsPreviewRequestRef = useRef(0)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const classicRef = useRef<HTMLButtonElement | null>(null)
  const slimRef = useRef<HTMLButtonElement | null>(null)
  const variantEditedRef = useRef(false)
  const profileRequestRef = useRef(0)
  const fileRequestRef = useRef(0)

  const activeId = activeAccount?.id
  const activeType = activeAccount?.type
  const accountUpdatedAt = activeAccount?.lastUsedAt ?? ''
  const isMicrosoft = activeType === 'microsoft'
  const currentSkinUrl = displaySkinUrl(profile ? profile.skinUrl : activeAccount?.skinUrl)

  useEffect(() => {
    fileRequestRef.current += 1
    setProfile(null)
    setProfileError(null)
    setBase(null)
    setPresetSelected(null)
    setPresetError(null)
    setFileError(null)
    setApplyError(null)
    setApplying(false)
    setDragging(false)
    setCurrentSkinDataUrl(null)
    setPartsPreviewRequest(null)
    setPartsPreview(null)
    setCatalogResetKey((value) => value + 1)
    setVariant(activeAccount?.skinVariant ?? 'classic')
    variantEditedRef.current = false
    // Reset only when another account becomes active; skin updates keep the same id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, activeType])

  useEffect(() => {
    if (!isMicrosoft || !activeId) {
      setProfile(null)
      setProfileError(null)
      setLoadingProfile(false)
      return
    }
    let cancelled = false
    const requestId = ++profileRequestRef.current
    setLoadingProfile(true)
    setProfileError(null)
    window.pleton.skins
      .profile()
      .then((result) => {
        if (cancelled || requestId !== profileRequestRef.current) return
        setProfile(result)
        if (!variantEditedRef.current) {
          setVariant(result.variant ?? 'classic')
        }
      })
      .catch((error: unknown) => {
        if (!cancelled && requestId === profileRequestRef.current) setProfileError(error)
      })
      .finally(() => {
        if (!cancelled && requestId === profileRequestRef.current) setLoadingProfile(false)
      })
    return () => {
      cancelled = true
      if (profileRequestRef.current === requestId) profileRequestRef.current += 1
    }
    // activeAccount.skinVariant is intentionally read as a fallback only; retries use profileReloadKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMicrosoft, activeId, profileReloadKey, accountUpdatedAt])

  useEffect(() => {
    if (!isMicrosoft || !currentSkinUrl) {
      setCurrentSkinDataUrl(null)
      return
    }
    let cancelled = false
    window.pleton.skins
      .readTexture(currentSkinUrl)
      .then((file) => {
        if (!cancelled) setCurrentSkinDataUrl(`data:image/png;base64,${file.dataBase64}`)
      })
      .catch(() => {
        if (!cancelled) setCurrentSkinDataUrl(null)
      })
    return () => {
      cancelled = true
    }
  }, [isMicrosoft, activeId, currentSkinUrl, profileReloadKey])

  useEffect(() => {
    if (!base || base.kind !== 'preset') {
      setPresetSelected(null)
      setPresetError(null)
      return
    }
    const preset = findSkinPreset(base.presetId)
    if (!preset) {
      setPresetSelected(null)
      setPresetError({ key: base.key, error: uiError('SKIN_COMPOSE_FAILED') })
      return
    }
    let cancelled = false
    setPresetError(null)
    void presetToSkin(preset)
      .then((skin) => {
        if (!cancelled) setPresetSelected({ key: base.key, skin })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setPresetSelected(null)
        setPresetError({ key: base.key, error: toUiError(error, 'SKIN_COMPOSE_FAILED') })
      })
    return () => {
      cancelled = true
    }
  }, [base])

  const activePreset = base?.kind === 'preset' ? findSkinPreset(base.presetId) : null
  const baseIsLegacy = base?.kind === 'upload' && base.height < 64

  useEffect(() => {
    const requestId = ++partsPreviewRequestRef.current
    if (!partsPreviewRequest) {
      setPartsPreview(null)
      return
    }
    const baseSrc = base
      ? base.kind === 'upload'
        ? base.dataUrl
        : activePreset?.asset ?? null
      : currentSkinDataUrl
    if (!baseSrc || baseIsLegacy) {
      setPartsPreview(null)
      return
    }
    let cancelled = false
    void bakePartsSkin(baseSrc, partsPreviewRequest.sourceUrl, partsPreviewRequest.parts, 'preview.png')
      .then((skin) => {
        if (!cancelled && requestId === partsPreviewRequestRef.current) setPartsPreview(skin.dataUrl)
      })
      .catch(() => {
        if (!cancelled && requestId === partsPreviewRequestRef.current) setPartsPreview(null)
      })
    return () => {
      cancelled = true
    }
  }, [partsPreviewRequest, base, activePreset, baseIsLegacy, currentSkinDataUrl])

  const handlePartsPreview = useCallback(
    (selection: { sourceUrl: string; parts: SkinPartId[] } | null) => {
      setPartsPreviewRequest(selection)
    },
    []
  )
  const selectedOnlineKey =
    base?.kind === 'upload' && base.key.startsWith('online:') ? base.key.slice('online:'.length) : null
  const selected: SelectedSkin | null = base
    ? base.kind === 'upload'
      ? {
          fileName: base.fileName,
          dataUrl: base.dataUrl,
          dataBase64: base.dataBase64,
          width: base.width,
          height: base.height,
          sizeBytes: base.sizeBytes
        }
      : presetSelected && presetSelected.key === base.key
        ? presetSelected.skin
        : null
    : null
  const selectionError =
    base?.kind === 'preset' && presetError?.key === base.key ? presetError.error : null

  const selectVariant = (next: SkinVariant, focus = false) => {
    if (applying) return
    setVariant(next)
    variantEditedRef.current = true
    setApplyError(null)
    if (focus) {
      const target = next === 'slim' ? slimRef.current : classicRef.current
      target?.focus()
    }
  }

  const handleFile = async (file: File) => {
    if (applying) return
    const requestId = ++fileRequestRef.current
    setFileError(null)
    setApplyError(null)
    try {
      const prepared = await prepareSkinFile(file)
      if (requestId !== fileRequestRef.current) return
      setBase({
        kind: 'upload',
        key: `upload:${requestId}`,
        fileName: prepared.fileName,
        dataUrl: prepared.dataUrl,
        dataBase64: prepared.dataBase64,
        width: prepared.width,
        height: prepared.height,
        sizeBytes: prepared.sizeBytes
      })
    } catch (error) {
      if (requestId !== fileRequestRef.current) return
      setBase(null)
      setFileError(toUiError(error, 'SKIN_FILE_INVALID'))
    }
  }

  const handlePickPreset = (preset: SkinPreset) => {
    if (applying) return
    fileRequestRef.current += 1
    setApplyError(null)
    setFileError(null)
    setPresetError(null)
    setBase({ kind: 'preset', key: `preset:${preset.id}`, presetId: preset.id })
    setVariant(preset.variant)
    variantEditedRef.current = true
  }

  const handlePickOnlineSkin = (skin: OnlineSkinSelection) => {
    if (applying) return
    fileRequestRef.current += 1
    setApplyError(null)
    setFileError(null)
    const safeName =
      skin.name
        .replace(/[^A-Za-z0-9._ -]/g, '_')
        .trim()
        .slice(0, 60) || 'skin'
    setBase({
      kind: 'upload',
      key: `online:${skin.id}`,
      fileName: `${safeName}.png`,
      dataUrl: skin.dataUrl,
      dataBase64: skin.dataBase64,
      width: skin.width,
      height: skin.height,
      sizeBytes: skin.sizeBytes
    })
    setVariant(skin.variant)
    variantEditedRef.current = true
  }

  const onFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) void handleFile(file)
  }

  const onDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    setDragging(false)
    if (applying) return
    const file = event.dataTransfer.files?.[0]
    if (file) void handleFile(file)
  }

  const clearSelection = () => {
    if (applying) return
    fileRequestRef.current += 1
    setBase(null)
    setFileError(null)
    setApplyError(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const applySkin = async () => {
    if (!selected || applying) return
    const accountId = activeAccount?.id
    setApplying(true)
    setApplyError(null)
    try {
      const result = await window.pleton.skins.update({
        fileName: selected.fileName,
        dataBase64: selected.dataBase64,
        variant
      })
      if (useApp.getState().activeAccount?.id !== accountId) return
      profileRequestRef.current += 1
      fileRequestRef.current += 1
      setLoadingProfile(false)
      setProfile(result)
      setProfileError(null)
      setBase(null)
      setPresetSelected(null)
      setPresetError(null)
      setFileError(null)
      setCatalogResetKey((value) => value + 1)
      setVariant(result.variant ?? variant)
      variantEditedRef.current = false
      pushToast({
        kind: 'success',
        title: t('skins.appliedTitle'),
        message: t('skins.appliedBody', { name: result.name })
      })
    } catch (error) {
      if (useApp.getState().activeAccount?.id === accountId) setApplyError(error)
    } finally {
      if (useApp.getState().activeAccount?.id === accountId) setApplying(false)
    }
  }

  if (!activeAccount || activeAccount.type !== 'microsoft') {
    const offline = activeAccount?.type === 'offline'
    return (
      <div className="page skin-page">
        <h1 className="sr-only">{t('skins.title')}</h1>
        <EmptyState
          title={offline ? t('skins.offlineTitle', { name: activeAccount.name }) : t('skins.noAccountTitle')}
          body={offline ? t('skins.offlineBody') : t('skins.noAccountBody')}
          action={
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => openModal({ type: 'account' })}
            >
              {t('skins.openAccounts')}
            </button>
          }
        />
      </div>
    )
  }

  const currentSkinSource = currentSkinDataUrl ?? currentSkinUrl
  const presetName = activePreset ? t(`skins.catalog.presets.${activePreset.id}.name`) : ''
  const baseName = base
    ? base.kind === 'upload'
      ? base.fileName
      : presetName
    : activeAccount.name
  const previewBaseSrc =
    base?.kind === 'upload'
      ? base.dataUrl
      : base?.kind === 'preset'
        ? activePreset?.asset ?? null
        : currentSkinSource
  const previewSource = partsPreview ?? selected?.dataUrl ?? previewBaseSrc
  const previewName = base ? baseName : activeAccount.name
  const previewHeadAlt = t('skins.skinHeadAlt', { name: previewName })
  const currentVariant = profile ? profile.variant : (activeAccount.skinVariant ?? null)
  const shownVariant = base ? variant : currentVariant
  const variantLabel = (value: SkinVariant) => (value === 'slim' ? t('skins.slim') : t('skins.classic'))
  const displayWidth = selected?.width ?? (base?.kind === 'upload' ? base.width : 64)
  const displayHeight = selected?.height ?? (base?.kind === 'upload' ? base.height : 64)
  const displaySize = selected?.sizeBytes ?? null

  const handleAddSkinParts = async (sourceUrl: string, parts: SkinPartId[]) => {
    if (applying || baseIsLegacy || parts.length === 0) return
    const accountId = activeAccount?.id
    setApplying(true)
    setApplyError(null)
    try {
      const baseSrc = base
        ? base.kind === 'upload'
          ? base.dataUrl
          : activePreset?.asset ?? null
        : currentSkinDataUrl
      if (!baseSrc) throw uiError('SKIN_COMPOSE_FAILED')
      const sourceName =
        base?.kind === 'upload'
          ? base.fileName
          : `${base?.kind === 'preset' ? activePreset?.id ?? 'skin' : activeAccount.name}.png`
      const stem = sourceName.replace(/\.png$/i, '') || 'skin'
      const baked = await bakePartsSkin(baseSrc, sourceUrl, parts, `${stem}-parts.png`)
      if (useApp.getState().activeAccount?.id !== accountId) return
      const result = await window.pleton.skins.update({
        fileName: baked.fileName,
        dataBase64: baked.dataBase64,
        variant
      })
      if (useApp.getState().activeAccount?.id !== accountId) return
      profileRequestRef.current += 1
      fileRequestRef.current += 1
      setLoadingProfile(false)
      setProfile(result)
      setProfileError(null)
      setBase(null)
      setPresetSelected(null)
      setPresetError(null)
      setFileError(null)
      setPartsPreviewRequest(null)
      setPartsPreview(null)
      setCatalogResetKey((value) => value + 1)
      setVariant(result.variant ?? variant)
      variantEditedRef.current = false
      pushToast({
        kind: 'success',
        title: t('skins.catalog.partsAddedTitle'),
        message: t('skins.catalog.partsAddedBody')
      })
    } catch (error) {
      if (useApp.getState().activeAccount?.id === accountId) {
        setApplyError(toUiError(error, 'SKIN_COMPOSE_FAILED'))
      }
    } finally {
      if (useApp.getState().activeAccount?.id === accountId) setApplying(false)
    }
  }

  const renderErrorNotice = (error: unknown, title: string | null, allowRetry: boolean) => {
    if (!error) return null
    const code = errorCode(error)
    const accountIssue = code ? ACCOUNT_ERROR_CODES.has(code) : false
    return (
      <div className="notice danger skin-notice" role="alert">
        <AlertTriangle size={16} />
        <div className="grow">
          {title ? <strong>{title}</strong> : null}
          <span>{friendlyError(error, t)}</span>
          {accountIssue || allowRetry ? (
            <div className="skin-notice-actions">
              {accountIssue ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => openModal({ type: 'account' })}
                >
                  {code === 'MSA_SESSION_EXPIRED' ? t('skins.signInAgain') : t('skins.openAccounts')}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setProfileReloadKey((value) => value + 1)}
                >
                  {t('common.retry')}
                </button>
              )}
            </div>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div
      className="page skin-page"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault()
        setDragging(false)
      }}
    >
      <h1 className="sr-only">{t('skins.title')}</h1>
      <div className="skin-workspace">
        <aside className="skin-editor">
          <section className="panel skin-panel skin-preview-panel">
            <div className="skin-panel-head">
              <h2>{base ? t('skins.previewTitle') : t('skins.currentTitle')}</h2>
              {!base && shownVariant ? (
                <span className="skin-model-fact">
                  {t('skins.modelLabel')} <strong>{variantLabel(shownVariant)}</strong>
                </span>
              ) : null}
            </div>

            <div className="skin-showcase skin-showcase-3d">
              <SkinPreview3D
                src={previewSource}
                variant={variant}
                name={previewName}
                alt={previewHeadAlt}
              />
              <span className="skin-viewer-hint">{t('skins.previewDragHint')}</span>
            </div>

            {base ? (
              <dl className="skin-facts">
                <div>
                  <dt>{base.kind === 'upload' ? t('skins.fileLabel') : t('skins.selectedSkinLabel')}</dt>
                  <dd title={baseName}>{baseName}</dd>
                </div>
                <div>
                  <dt>{t('skins.modelLabel')}</dt>
                  <dd>{variantLabel(variant)}</dd>
                </div>
                <div>
                  <dt>{t('skins.dimensionsLabel')}</dt>
                  <dd>{t('skins.dimensions', { width: displayWidth, height: displayHeight })}</dd>
                </div>
                <div>
                  <dt>{t('skins.fileSize')}</dt>
                  <dd>{displaySize !== null ? formatBytes(displaySize) : '…'}</dd>
                </div>
              </dl>
            ) : (
              <div className="skin-account-note">
                <Avatar name={activeAccount.name} skinUrl={currentSkinUrl} size={32} />
                <div>
                  <strong>{activeAccount.name}</strong>
                  <span>
                    {loadingProfile ? t('skins.loadingProfile') : t('skins.accountLabel')}
                  </span>
                </div>
              </div>
            )}

            {profileError ? renderErrorNotice(profileError, t('skins.profileErrorTitle'), true) : null}
            {applyError ? renderErrorNotice(applyError, null, false) : null}
            {selectionError ? renderErrorNotice(selectionError, null, false) : null}

            <div className="field">
              <span className="label" id="skin-model-label">
                {t('skins.modelLabel')}
              </span>
              <div
                className="segmented skin-model-segment"
                role="radiogroup"
                aria-labelledby="skin-model-label"
                onKeyDown={(event) => {
                  if (applying || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
                  event.preventDefault()
                  selectVariant(variant === 'classic' ? 'slim' : 'classic', true)
                }}
              >
                <button
                  ref={classicRef}
                  type="button"
                  role="radio"
                  aria-checked={variant === 'classic'}
                  tabIndex={variant === 'classic' ? 0 : -1}
                  className={`segment ${variant === 'classic' ? 'active' : ''}`}
                  disabled={applying}
                  onClick={() => selectVariant('classic')}
                >
                  {t('skins.classic')}
                </button>
                <button
                  ref={slimRef}
                  type="button"
                  role="radio"
                  aria-checked={variant === 'slim'}
                  tabIndex={variant === 'slim' ? 0 : -1}
                  className={`segment ${variant === 'slim' ? 'active' : ''}`}
                  disabled={applying}
                  onClick={() => selectVariant('slim')}
                >
                  {t('skins.slim')}
                </button>
              </div>
              <span className="hint">
                {variant === 'slim' ? t('skins.slimHint') : t('skins.classicHint')}
              </span>
            </div>

            <div className="skin-apply">
              <div className="skin-apply-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!selected || applying}
                  onClick={() => void applySkin()}
                >
                  {applying ? <span className="spinner sm" /> : null}
                  {applying ? t('skins.applying') : t('skins.apply')}
                </button>
                {base ? (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={applying}
                    onClick={clearSelection}
                  >
                    {t('skins.clearSelection')}
                  </button>
                ) : null}
              </div>
              <p className="hint">{t('skins.applyHint', { name: activeAccount.name })}</p>
            </div>
          </section>
        </aside>

        <div className="skin-browse">
          <section className="panel skin-panel skin-upload-panel" aria-labelledby="skin-upload-title">
            <div className="skin-panel-head">
              <h2 id="skin-upload-title">{t('skins.uploadTitle')}</h2>
              <span className="skin-model-fact">{t('skins.fileHint')}</span>
            </div>
            <div className="field">
              <button
                type="button"
                className={`skin-drop ${dragging ? 'dragging' : ''}`}
                disabled={applying}
                onClick={() => fileInputRef.current?.click()}
                onDragEnter={(event) => {
                  event.preventDefault()
                  if (!applying) setDragging(true)
                }}
                onDragOver={(event) => {
                  event.preventDefault()
                  if (!applying) setDragging(true)
                }}
                onDragLeave={(event) => {
                  const next = event.relatedTarget
                  if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
                    setDragging(false)
                  }
                }}
                onDrop={onDrop}
              >
                <ImageUp size={20} />
                <span>
                  <strong>{base?.kind === 'upload' ? t('skins.changeFile') : t('skins.chooseFile')}</strong>
                  <small>{t('skins.dropHint')}</small>
                </span>
              </button>
              <input
                ref={fileInputRef}
                className="sr-only"
                type="file"
                accept="image/png,.png"
                tabIndex={-1}
                aria-hidden="true"
                onChange={onFileInput}
              />
              {fileError ? (
                <p className="error-text" role="alert">
                  {friendlyError(fileError, t)}
                </p>
              ) : null}
            </div>
          </section>

          <SkinCatalog
            selectedPresetId={base?.kind === 'preset' ? base.presetId : null}
            selectedOnlineKey={selectedOnlineKey}
            basePreviewSrc={base ? previewBaseSrc : currentSkinDataUrl}
            baseIsLegacy={baseIsLegacy}
            disabled={applying}
            resetKey={catalogResetKey}
            onSelectPreset={handlePickPreset}
            onSelectOnlineSkin={handlePickOnlineSkin}
            onPartsPreview={handlePartsPreview}
            onAddSkinParts={(sourceUrl, parts) => {
              void handleAddSkinParts(sourceUrl, parts)
            }}
          />
        </div>
      </div>
    </div>
  )
}
