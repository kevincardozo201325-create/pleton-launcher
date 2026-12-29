// Pure logic for Aleta, the optional launcher mascot (see branding/mascot/MASCOT.md).

export type MascotMood =
  | 'idle' | 'ready' | 'downloading' | 'success' | 'error' | 'empty' | 'playing'
  | 'surprised' | 'sleep' | 'sad' | 'laugh' | 'thanks' | 'focused'

export interface MoodInput {
  /** The pointer is on top of it. */
  hovered: boolean
  /** Short reaction (success, error, laugh...) that wins over the background state. */
  flash: MascotMood | null
  gameRunning: boolean
  downloads: ReadonlyArray<{ status: string }>
  online: boolean
  updateAvailable: boolean
  /** It sits in an empty state. */
  empty: boolean
}

export function mascotMood(input: MoodInput): MascotMood {
  if (input.flash) return input.flash
  if (input.gameRunning) return 'playing'
  const has = (...states: string[]): boolean => input.downloads.some((item) => states.includes(item.status))
  if (has('verifying')) return 'focused'
  if (has('queued', 'downloading', 'installing')) return 'downloading'
  if (has('paused')) return 'sleep'
  if (!input.online) return 'sad'
  if (input.hovered) return 'ready'
  if (input.updateAvailable) return 'surprised'
  return input.empty ? 'empty' : 'idle'
}

/** How far the eyes travel, in the 64×64 units of the drawing. */
const REACH = { x: 3.5, y: 3 }

/** Where the eyes look for a pointer at (dx, dy) pixels from the middle of Aleta. */
export function eyeOffset(dx: number, dy: number): { x: number; y: number } {
  const distance = Math.hypot(dx, dy)
  if (distance === 0) return { x: 0, y: 0 }
  // Full reach from 160 px away, so small moves near it still read.
  const pull = Math.min(1, distance / 160)
  return { x: (dx / distance) * REACH.x * pull, y: (dy / distance) * REACH.y * pull }
}
