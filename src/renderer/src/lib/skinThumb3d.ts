import * as skinview3d from 'skinview3d'
import type { SkinVariant } from '@shared/types'

const THUMB_WIDTH = 192
const THUMB_HEIGHT = 240

export interface SkinThumbRequest {
  src: string
  overlaySrc: string | null
  view: 'front' | 'back'
  variant: SkinVariant
}

let viewer: skinview3d.SkinViewer | null = null
let chain: Promise<unknown> = Promise.resolve()
const cache = new Map<string, Promise<string>>()

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('IMAGE_LOAD_FAILED'))
    image.src = src
  })
}

async function composeTexture(src: string, overlaySrc: string | null): Promise<string> {
  const [base, overlay] = await Promise.all([
    loadImage(src),
    overlaySrc ? loadImage(overlaySrc) : Promise.resolve(null)
  ])
  if (base.naturalWidth < 64 || base.naturalHeight < 64) throw new Error('SKIN_INVALID')
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const context = canvas.getContext('2d')
  if (!context) throw new Error('CANVAS_UNAVAILABLE')
  context.imageSmoothingEnabled = false
  context.clearRect(0, 0, 64, 64)
  context.drawImage(base, 0, 0)
  if (overlay && overlay.naturalWidth >= 64 && overlay.naturalHeight >= 64) {
    context.drawImage(overlay, 0, 0)
  }
  return canvas.toDataURL('image/png')
}

function getViewer(): skinview3d.SkinViewer {
  if (viewer && !viewer.disposed) return viewer
  const canvas = document.createElement('canvas')
  viewer = new skinview3d.SkinViewer({
    canvas,
    width: THUMB_WIDTH,
    height: THUMB_HEIGHT,
    fov: 50,
    zoom: 0.86,
    enableControls: false,
    preserveDrawingBuffer: true,
    pixelRatio: 1,
    renderPaused: true
  })
  viewer.autoRotate = false
  return viewer
}

async function renderThumb(request: SkinThumbRequest): Promise<string> {
  const texture = await composeTexture(request.src, request.overlaySrc)
  const current = getViewer()
  await current.loadSkin(texture, { model: request.variant === 'slim' ? 'slim' : 'default' })
  current.playerObject.rotation.y = request.view === 'back' ? 3.75 : 0.62
  current.render()
  return current.canvas.toDataURL('image/png')
}

/** Renders a cosmetic on top of a skin in 3D. Jobs share one offscreen viewer and run in order. */
export function requestSkinThumb(request: SkinThumbRequest): Promise<string> {
  const key = [request.src, request.overlaySrc ?? '', request.view, request.variant].join('|')
  const existing = cache.get(key)
  if (existing) return existing
  const job = chain.then(() => renderThumb(request))
  chain = job.catch(() => undefined)
  cache.set(key, job)
  return job
}
