import { useLayoutEffect, useRef, useState } from 'react'
import mark from '@shared/pleton-mark.json'
import { BOOT_STAGE_IDS, useApp } from '../store/app'
import '../styles/boot-world.css'

/** The mark drawing is 312×298. Its first shape is the plate behind it, which this scene leaves out. */
const MARK = { width: 312, height: 298 }
/** How far the world reaches, in cells, once each stage is done. */
const REACH = [6, 11, 16, 23, 31]
/** Cells per second, so a quick start still reads as a world loading. */
const GROWTH = 26
/** Seconds: the cells become the mark, the name rests, and the screen opens. */
const SHAPE = 0.4
const REST = 0.3
const OPEN = 1

const clamp = (value: number): number => Math.max(0, Math.min(1, value))
const between = (value: number, from: number, to: number): number => clamp((value - from) / (to - from))
const mix = (from: number, to: number, amount: number): number => from + (to - from) * amount
const easeOut = (t: number): number => 1 - (1 - t) ** 3
const easeInOut = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)
const overshoot = (t: number): number => 1 + 2.8 * (t - 1) ** 3 + 1.8 * (t - 1) ** 2
/** Always the same value for the same seed, so a cell keeps its look between frames. */
const noise = (seed: number): number => {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return value - Math.floor(value)
}

interface Cell { column: number; row: number; inMark: boolean; distance: number; seed: number }
interface Scene { width: number; height: number; x: number; y: number; size: number; cell: number }

/** Everything is measured from the window, so the scene survives a resize. */
function measure(): Scene {
  const width = window.innerWidth
  const height = window.innerHeight
  const size = Math.min(520, height * 0.56, width * 0.4)
  return { width, height, x: width / 2, y: height * 0.45, size, cell: size / 40 }
}

/** The grid around the middle, with the cells that fall inside the mark. */
function buildCells(paths: Path2D[]): Cell[] {
  const half = REACH[REACH.length - 1] + 3
  const sample = 3
  const side = half * 2 * sample
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = side
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  if (!pen) return []
  const scale = (40 * sample) / MARK.width
  pen.setTransform(scale, 0, 0, scale, side / 2 - (MARK.width / 2) * scale, side / 2 - (MARK.height / 2) * scale)
  for (const path of paths) pen.fill(path)
  const pixels = pen.getImageData(0, 0, side, side).data
  const cells: Cell[] = []
  for (let row = -half; row < half; row++) {
    for (let column = -half; column < half; column++) {
      let covered = 0
      for (let v = 0; v < sample; v++) {
        for (let u = 0; u < sample; u++) {
          const at = ((row + half) * sample + v) * side + (column + half) * sample + u
          if (pixels[at * 4 + 3] > 128) covered++
        }
      }
      const seed = noise(column * 131 + row * 17)
      cells.push({
        column,
        row,
        inMark: covered >= 5,
        // Square rings with a ragged edge, like the map Minecraft draws while a world generates.
        distance: Math.max(Math.abs(column + 0.5), Math.abs(row + 0.5)) + seed * 3.5 - 1.75,
        seed
      })
    }
  }
  return cells
}

/**
 * The loading scene: a world generates from the middle, one ring per real boot stage, and its cells
 * draw the PLETON mark. When the launcher is ready the mark flies to the title bar and the scene opens.
 *
 * It sits over the app and never delays it: `ready` does not wait for it, and a click or a key ends it.
 * Only the «Animaciones» setting turns it off. It plays with Windows animation effects off, by request.
 */
export function BootWorld() {
  const [over, setOver] = useState(() => document.documentElement.dataset.animations === 'off')
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useLayoutEffect(() => {
    if (over) return
    const root = document.documentElement
    const canvas = canvasRef.current
    const pen = canvas?.getContext('2d')
    if (!canvas || !pen) {
      setOver(true)
      return
    }

    const paths = mark.filter(({ tone }) => tone !== 'bg').map(({ d }) => new Path2D(d))
    const cells = buildCells(paths)
    let scene = measure()
    let front = 0
    let clock = 0
    /** Seconds since the world was complete; null while it still grows. */
    let ending: number | null = null
    let last = performance.now()
    let frame = 0
    let guard: number | undefined
    root.dataset.boot = 'loading'

    const end = (): void => setOver(true)

    const resize = (): void => {
      scene = measure()
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(scene.width * ratio)
      canvas.height = Math.round(scene.height * ratio)
      pen.setTransform(ratio, 0, 0, ratio, 0, 0)
    }

    const drawMark = (x: number, y: number, size: number, color: string, alpha: number): void => {
      const scale = size / MARK.width
      pen.save()
      pen.globalAlpha = alpha
      pen.fillStyle = color
      pen.translate(x - (MARK.width / 2) * scale, y - (MARK.height / 2) * scale)
      pen.scale(scale, scale)
      for (const path of paths) pen.fill(path)
      pen.restore()
    }

    const draw = (now: number): void => {
      frame = requestAnimationFrame(draw)
      // A long frame (the first render of Inicio) pauses the scene instead of skipping part of it.
      const step = Math.min(0.05, (now - last) / 1000)
      last = now
      const { ready, bootStages, bootFailures } = useApp.getState()
      pen.clearRect(0, 0, scene.width, scene.height)

      // A failed stage shows its message and buttons with nothing on top.
      const failed = !ready && bootFailures.length > 0
      root.dataset.boot = failed ? 'failed' : ready ? 'opening' : 'loading'
      if (failed) return

      clock += step
      if (ready) guard ??= window.setTimeout(end, 8000)
      const done = BOOT_STAGE_IDS.filter((id) => bootStages[id] === 'done' || bootStages[id] === 'skipped').length
      const goal = ready ? REACH[REACH.length - 1] : done === 0 ? 3 : REACH[Math.min(done, REACH.length) - 1]
      front = Math.min(goal, front + step * GROWTH)
      if (ready && front >= goal) ending = (ending ?? -step) + step

      const dark = root.classList.contains('dark')
      const ground = dark ? '#000000' : '#ffffff'
      const ink = dark ? '#ffffff' : '#000000'
      /** 0 is the ground of the theme and 1 its ink. */
      const shade = (level: number): string => {
        const value = Math.round(255 * (dark ? level : 1 - level))
        return `rgb(${value},${value},${value})`
      }
      const { x, y, size, cell } = scene
      const time = ending ?? 0
      const shaped = easeInOut(between(time, 0, SHAPE))
      const opening = between(time, SHAPE + REST, SHAPE + REST + OPEN)

      if (opening === 0) {
        // Once the app is mounted underneath, the scene has to cover it.
        if (ready) {
          pen.fillStyle = ground
          pen.fillRect(0, 0, scene.width, scene.height)
        }
        for (const item of cells) {
          const born = clamp((front - item.distance) / 1.6)
          if (born <= 0) continue
          const settled = clamp((front - item.distance) / 6)
          const target = item.inMark ? 1 : 0.055
          const flicker = [0.16, 0.28, 0.42, 0.6][Math.floor(noise(item.seed * 999 + Math.floor(clock * 6)) * 4)]
          let level = settled < 1 && ending === null ? mix(flicker, target, settled ** 2) : target
          if (ending !== null && settled < 1) level = mix(mix(flicker, target, settled ** 2), target, shaped)
          pen.globalAlpha = item.inMark ? 1 - between(time, SHAPE * 0.6, SHAPE) : 1 - shaped
          if (pen.globalAlpha === 0) continue
          const side = (cell - 1.5) * overshoot(born)
          pen.fillStyle = shade(level)
          pen.fillRect(x + (item.column + 0.5) * cell - side / 2, y + (item.row + 0.5) * cell - side / 2, side, side)
        }
        pen.globalAlpha = 1
      } else {
        // The scene breaks into blocks from the middle outwards and leaves the launcher in view.
        const block = cell * 4
        const far = Math.hypot(Math.max(x, scene.width - x), Math.max(y, scene.height - y)) + block
        for (let row = Math.floor(-y / block); row * block + y < scene.height; row++) {
          for (let column = Math.floor(-x / block); column * block + x < scene.width; column++) {
            const middleX = x + (column + 0.5) * block
            const middleY = y + (row + 0.5) * block
            const start = (Math.hypot(middleX - x, middleY - y) / far) * 0.6 + noise(column * 57 + row * 13) * 0.1
            const gone = between(opening, start, start + 0.3)
            if (gone === 1) continue
            const side = block * (1 - easeInOut(gone))
            pen.fillStyle = ground
            pen.fillRect(middleX - side / 2 - 0.6, middleY - side / 2 - 0.6, side + 1.2, side + 1.2)
            if (gone > 0) {
              pen.globalAlpha = 0.35 * (1 - gone)
              pen.strokeStyle = ink
              pen.lineWidth = 1
              pen.strokeRect(middleX - side / 2, middleY - side / 2, side, side)
              pen.globalAlpha = 1
            }
          }
        }
      }

      if (time > 0) {
        const flight = easeInOut(between(opening, 0, 0.82))
        const seat = document.querySelector('.titlebar .brand-mark')?.getBoundingClientRect()
        const landX = seat ? seat.left + seat.width / 2 : 34
        const landY = seat ? seat.top + seat.height / 2 : 27
        const beat = 1 + Math.sin(between(time, SHAPE * 0.7, SHAPE + REST) * Math.PI) * 0.05
        drawMark(
          mix(x, landX, flight),
          mix(y, landY, flight) + Math.sin(flight * Math.PI) * scene.height * 0.08,
          mix(size * beat, seat?.width ?? 27, flight),
          ink,
          shaped
        )
        const name = easeOut(between(time, SHAPE * 0.6, SHAPE + 0.15)) * (1 - between(opening, 0, 0.18))
        if (name > 0) {
          pen.globalAlpha = name
          pen.fillStyle = ink
          pen.font = `800 ${Math.round(size * 0.104)}px 'DM Sans Variable', 'Segoe UI', sans-serif`
          pen.textAlign = 'center'
          pen.textBaseline = 'middle'
          pen.fillText('PLETON', x, y + size * 0.6)
          pen.globalAlpha = 1
        }
      }
      if (opening >= 1) end()
    }

    const skip = (): void => {
      if (useApp.getState().ready) end()
    }

    resize()
    frame = requestAnimationFrame(draw)
    window.addEventListener('resize', resize)
    window.addEventListener('pointerdown', skip)
    window.addEventListener('keydown', skip)
    // A graphics driver reset empties the canvas: leave the launcher in view.
    canvas.addEventListener('contextlost', end)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(guard)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointerdown', skip)
      window.removeEventListener('keydown', skip)
      canvas.removeEventListener('contextlost', end)
      delete root.dataset.boot
    }
  }, [over])

  return over ? null : <canvas ref={canvasRef} className="boot-world" aria-hidden="true" />
}
