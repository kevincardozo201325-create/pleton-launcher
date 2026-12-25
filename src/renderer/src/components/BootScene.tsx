import type { CSSProperties } from 'react'
import { WORLD_PALETTE } from '../lib/world'

/**
 * A small chunk of block terrain that builds itself while PLETON starts.
 * Shapes and colours come from the same voxel world used on the home screen
 * (lib/world.ts), so the boot screen belongs to the same product.
 */

const CUBE_W = 30
const CUBE_H = 15
const CUBE_V = 24
const ORIGIN_X = 95
const ORIGIN_Y = 62

type BlockKind = keyof typeof WORLD_PALETTE

interface Block {
  x: number
  z: number
  y: number
  kind: BlockKind
}

const BLOCKS: Block[] = [
  // Bottom layer: dirt and stone.
  { x: 0, z: 0, y: 0, kind: 'dirt' },
  { x: 1, z: 0, y: 0, kind: 'stone' },
  { x: 2, z: 0, y: 0, kind: 'dirt' },
  { x: 0, z: 1, y: 0, kind: 'dirt' },
  { x: 1, z: 1, y: 0, kind: 'dirt' },
  { x: 2, z: 1, y: 0, kind: 'stone' },
  // Surface: grass, a pond and a small tree.
  { x: 0, z: 0, y: 1, kind: 'grass' },
  { x: 1, z: 0, y: 1, kind: 'grass' },
  { x: 2, z: 0, y: 1, kind: 'grass' },
  { x: 0, z: 1, y: 1, kind: 'water' },
  { x: 1, z: 1, y: 1, kind: 'grass' },
  { x: 2, z: 1, y: 1, kind: 'grass' },
  { x: 1, z: 1, y: 2, kind: 'log' },
  { x: 1, z: 1, y: 3, kind: 'leaves' }
]

// Painter order for isometric cubes: back columns first, lower blocks first.
const ORDERED = [...BLOCKS].sort((a, b) => a.x + a.z - (b.x + b.z) || a.y - b.y)

function shade(hex: string, amount: number): string {
  const value = Number.parseInt(hex.slice(1), 16)
  const red = Math.round(((value >> 16) & 255) * amount)
  const green = Math.round(((value >> 8) & 255) * amount)
  const blue = Math.round((value & 255) * amount)
  return `rgb(${red} ${green} ${blue})`
}

/** `live` starts the short build animation; false keeps the resting picture. */
export function BootScene({ live }: { live: boolean }) {
  return (
    <svg
      className="boot-scene"
      data-live={live ? 'true' : 'false'}
      viewBox="0 0 220 156"
      aria-hidden="true"
      focusable="false"
    >
      {ORDERED.map((block, index) => {
        const cx = ORIGIN_X + (block.x - block.z) * CUBE_W
        const cy = ORIGIN_Y + (block.x + block.z) * CUBE_H - block.y * CUBE_V
        const color = WORLD_PALETTE[block.kind]
        const top = `${cx},${cy - CUBE_H} ${cx + CUBE_W},${cy} ${cx},${cy + CUBE_H} ${cx - CUBE_W},${cy}`
        const left = `${cx - CUBE_W},${cy} ${cx},${cy + CUBE_H} ${cx},${cy + CUBE_H + CUBE_V} ${cx - CUBE_W},${cy + CUBE_V}`
        const right = `${cx},${cy + CUBE_H} ${cx + CUBE_W},${cy} ${cx + CUBE_W},${cy + CUBE_V} ${cx},${cy + CUBE_H + CUBE_V}`
        return (
          <g
            key={`${block.x}-${block.z}-${block.y}`}
            className="boot-block"
            style={{ '--boot-index': index } as CSSProperties}
          >
            <polygon points={top} fill={color} />
            <polygon points={left} fill={shade(color, 0.78)} />
            <polygon points={right} fill={shade(color, 0.58)} />
          </g>
        )
      })}
    </svg>
  )
}
