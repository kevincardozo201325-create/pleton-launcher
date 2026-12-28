// Pure logic for Aleta, the optional launcher mascot (see branding/mascot/MASCOT.md).

export type MascotMood =
  | 'idle' | 'ready' | 'downloading' | 'success' | 'error' | 'empty' | 'playing'
  | 'surprised' | 'sleep' | 'sad' | 'laugh' | 'thanks' | 'focused'

/** Position as a fraction of the free area, so it survives window resizes. */
export interface MascotSpot { x: number; y: number }

export const MASCOT_SIZE = 72
export const MASCOT_STORAGE_KEY = 'pleton.mascot'
export const MASCOT_RESET_EVENT = 'pleton:mascot-reset'

// Keep it off the sidebar and the title bar.
const LEFT = 80
const TOP = 58
const EDGE = 12

// Where it shows up on each screen until the player drags it elsewhere.
const DEFAULT_SPOTS: Record<string, MascotSpot> = {
  home: { x: 1, y: 1 },
  discover: { x: 0, y: 1 },
  project: { x: 1, y: 0.55 },
  enchantments: { x: 1, y: 1 },
  profiles: { x: 0, y: 1 },
  skins: { x: 1, y: 1 },
  instance: { x: 1, y: 0.35 },
  downloads: { x: 0.5, y: 1 },
  settings: { x: 1, y: 0.08 }
}

export function defaultSpot(screen: string): MascotSpot {
  return DEFAULT_SPOTS[screen] ?? { x: 1, y: 1 }
}

const clamp = (value: number): number => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1)

export function spotToPixels(spot: MascotSpot, width: number, height: number): { left: number; top: number } {
  const freeX = Math.max(0, width - LEFT - EDGE - MASCOT_SIZE)
  const freeY = Math.max(0, height - TOP - EDGE - MASCOT_SIZE)
  return { left: Math.round(LEFT + clamp(spot.x) * freeX), top: Math.round(TOP + clamp(spot.y) * freeY) }
}

export function pixelsToSpot(left: number, top: number, width: number, height: number): MascotSpot {
  const freeX = Math.max(1, width - LEFT - EDGE - MASCOT_SIZE)
  const freeY = Math.max(1, height - TOP - EDGE - MASCOT_SIZE)
  return { x: clamp((left - LEFT) / freeX), y: clamp((top - TOP) / freeY) }
}

export function parseSpots(raw: string | null): Record<string, MascotSpot> {
  try {
    const data: unknown = JSON.parse(raw ?? '{}')
    if (!data || typeof data !== 'object') return {}
    const spots: Record<string, MascotSpot> = {}
    for (const [screen, value] of Object.entries(data)) {
      const spot = value as Partial<MascotSpot> | null
      if (spot && typeof spot.x === 'number' && typeof spot.y === 'number') {
        spots[screen] = { x: clamp(spot.x), y: clamp(spot.y) }
      }
    }
    return spots
  } catch {
    return {}
  }
}

export interface MoodInput {
  dragging: boolean
  /** Short reaction (success, error, wink...) that wins over the background state. */
  flash: MascotMood | null
  gameRunning: boolean
  downloads: ReadonlyArray<{ status: string }>
  online: boolean
  updateAvailable: boolean
  screen: string
}

export function mascotMood(input: MoodInput): MascotMood {
  if (input.dragging) return 'surprised'
  if (input.flash) return input.flash
  if (input.gameRunning) return 'playing'
  const has = (...states: string[]): boolean => input.downloads.some((item) => states.includes(item.status))
  if (has('verifying')) return 'focused'
  if (has('queued', 'downloading', 'installing')) return 'downloading'
  if (has('paused')) return 'sleep'
  if (!input.online) return 'sad'
  if (input.updateAvailable) return 'surprised'
  if (input.screen === 'downloads' && input.downloads.length === 0) return 'empty'
  return 'idle'
}
