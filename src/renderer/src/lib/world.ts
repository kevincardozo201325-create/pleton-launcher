/**
 * A small voxel ray caster. Every instance id is used as a seed, so each
 * instance gets its own piece of world: terrain, trees, water, light and sky.
 * It runs on the CPU in short slices and needs no GPU, worker or image files.
 */

const SIZE_X = 176
const SIZE_Z = 176
const SIZE_Y = 48
const SEA = 12
const TILE = 16

const AIR = 0
const GRASS = 1
const DIRT = 2
const STONE = 3
const SAND = 4
const WATER = 5
const LOG = 6
const LEAVES = 7
const SNOW = 8
const PLANKS = 9
const ROOF = 10
const WINDOW = 11
const LAVA = 12
const GLOW = 13
const CACTUS = 14
const PATH = 15
const PLANT = 16
const FLOWER_A = 17
const FLOWER_B = 18
const OBSIDIAN = 19
const COBBLE = 20
const BAND_A = 21
const BAND_B = 22
const TORCH = 23
const BLOCKS = 24

type Rgb = [number, number, number]

interface Biome {
  /** Straight up, and at the horizon. The horizon colour is also the fog. */
  zenith: Rgb
  horizon: Rgb
  sun: Rgb
  ambient: Rgb
  sunDirection: Rgb
  fog: number
  clouds: number
  stars: number
  water: Rgb
  ground: number
  below: number
  tree: 'oak' | 'cherry' | 'spruce' | 'cactus' | 'fungus' | 'pillar'
  trees: number
  plants: number
  house: boolean
  hills: number
  liquid: number
  exposure: number
  colors: Partial<Record<number, Rgb>>
}

const BASE: Record<number, Rgb> = {
  [GRASS]: [104, 152, 66], [DIRT]: [134, 96, 67], [STONE]: [126, 128, 132], [SAND]: [219, 207, 160],
  [WATER]: [40, 92, 150], [LOG]: [96, 74, 46], [LEAVES]: [72, 120, 46], [SNOW]: [240, 246, 252],
  [PLANKS]: [170, 134, 82], [ROOF]: [92, 60, 36], [WINDOW]: [255, 206, 120], [LAVA]: [255, 122, 28],
  [GLOW]: [255, 208, 128], [CACTUS]: [74, 126, 52], [PATH]: [156, 128, 78], [PLANT]: [104, 164, 58],
  [FLOWER_A]: [236, 74, 66], [FLOWER_B]: [250, 212, 66], [OBSIDIAN]: [34, 24, 52], [COBBLE]: [120, 120, 122],
  [BAND_A]: [180, 108, 74], [BAND_B]: [226, 186, 140], [TORCH]: [255, 214, 130]
}

const toHex = (color: Rgb): string =>
  `#${color.map((part) => part.toString(16).padStart(2, '0')).join('')}`

/** Base block colours, shared with the boot scene. */
export const WORLD_PALETTE = {
  grass: toHex(BASE[GRASS]),
  dirt: toHex(BASE[DIRT]),
  stone: toHex(BASE[STONE]),
  water: toHex(BASE[WATER]),
  log: toHex(BASE[LOG]),
  leaves: toHex(BASE[LEAVES])
} as const

const BIOMES: Biome[] = [
  { // Plains, clear morning
    zenith: [58, 124, 214], horizon: [186, 218, 244], sun: [1.3, 1.16, 0.92], ambient: [0.44, 0.52, 0.66], sunDirection: [-0.62, 0.62, -0.3],
    fog: 0.0075, clouds: 0.85, stars: 0, water: [34, 104, 168], ground: GRASS, below: DIRT, tree: 'oak', trees: 0.011, plants: 0.2, house: true, hills: 1, liquid: WATER, exposure: 0.66, colors: {}
  },
  { // Cherry grove at golden hour
    zenith: [88, 126, 204], horizon: [255, 208, 186], sun: [1.42, 1.04, 0.74], ambient: [0.48, 0.46, 0.62], sunDirection: [-0.72, 0.4, 0.2],
    fog: 0.0085, clouds: 0.7, stars: 0, water: [70, 118, 176], ground: GRASS, below: DIRT, tree: 'cherry', trees: 0.013, plants: 0.24, house: true, hills: 1.25, liquid: WATER, exposure: 0.7,
    colors: { [LEAVES]: [244, 156, 196], [LOG]: [66, 40, 48], [GRASS]: [128, 178, 82], [FLOWER_A]: [250, 170, 206], [FLOWER_B]: [255, 214, 232], [PLANKS]: [226, 170, 164], [ROOF]: [92, 44, 58] }
  },
  { // Snowy taiga, blue evening
    zenith: [28, 48, 104], horizon: [176, 176, 212], sun: [0.92, 0.82, 0.86], ambient: [0.42, 0.5, 0.74], sunDirection: [0.66, 0.4, 0.1],
    fog: 0.0095, clouds: 0.3, stars: 0.5, water: [44, 84, 134], ground: SNOW, below: DIRT, tree: 'spruce', trees: 0.02, plants: 0, house: true, hills: 1.5, liquid: WATER, exposure: 0.74,
    colors: { [LEAVES]: [48, 88, 72], [LOG]: [70, 50, 34], [PLANKS]: [122, 88, 54], [ROOF]: [222, 232, 244] }
  },
  { // Badlands at sunset
    zenith: [96, 92, 156], horizon: [255, 178, 116], sun: [1.5, 0.98, 0.62], ambient: [0.5, 0.42, 0.52], sunDirection: [0.7, 0.36, 0.14],
    fog: 0.0075, clouds: 0.5, stars: 0, water: [64, 108, 148], ground: SAND, below: BAND_A, tree: 'cactus', trees: 0.006, plants: 0.02, house: false, hills: 2, liquid: WATER, exposure: 0.72,
    colors: { [SAND]: [196, 122, 76], [STONE]: [160, 92, 68], [PLANT]: [150, 112, 60] }
  },
  { // Crimson forest
    zenith: [34, 6, 8], horizon: [104, 38, 30], sun: [0.2, 0.1, 0.08], ambient: [0.62, 0.42, 0.46], sunDirection: [-0.3, 0.9, -0.2],
    fog: 0.013, clouds: 0, stars: 0, water: [255, 122, 28], ground: GRASS, below: STONE, tree: 'fungus', trees: 0.013, plants: 0.14, house: false, hills: 1.5, liquid: LAVA, exposure: 0.8,
    colors: { [GRASS]: [122, 58, 58], [STONE]: [104, 54, 54], [DIRT]: [104, 40, 40], [LOG]: [110, 46, 72], [LEAVES]: [146, 52, 52], [PLANT]: [168, 78, 70], [FLOWER_A]: [206, 52, 44], [FLOWER_B]: [226, 120, 50], [SAND]: [92, 60, 52] }
  },
  { // The End
    zenith: [10, 6, 20], horizon: [58, 38, 88], sun: [0.86, 0.78, 1.02], ambient: [0.42, 0.36, 0.56], sunDirection: [-0.5, 0.62, -0.42],
    fog: 0.009, clouds: 0, stars: 1, water: [24, 14, 44], ground: SAND, below: SAND, tree: 'pillar', trees: 0.0022, plants: 0, house: false, hills: 1.1, liquid: AIR, exposure: 0.62,
    colors: { [SAND]: [224, 226, 168], [STONE]: [206, 208, 150], [GLOW]: [226, 160, 255] }
  }
]

export type WorldTime = 'morning' | 'afternoon' | 'dusk' | 'night'

/** Sky and light for each part of the day. */
const TIMES: Record<WorldTime, { zenith: Rgb; horizon: Rgb; sun: Rgb; ambient: Rgb; stars: number; exposure: number }> = {
  morning: { zenith: [64, 136, 222], horizon: [204, 228, 246], sun: [1.3, 1.16, 0.94], ambient: [0.46, 0.54, 0.68], stars: 0, exposure: 0.68 },
  afternoon: { zenith: [48, 108, 206], horizon: [255, 214, 168], sun: [1.44, 1.08, 0.76], ambient: [0.5, 0.46, 0.58], stars: 0, exposure: 0.72 },
  dusk: { zenith: [44, 46, 112], horizon: [255, 138, 92], sun: [1.36, 0.74, 0.48], ambient: [0.42, 0.36, 0.52], stars: 0.4, exposure: 0.78 },
  night: { zenith: [7, 11, 34], horizon: [32, 46, 92], sun: [0.46, 0.56, 0.94], ambient: [0.24, 0.3, 0.48], stars: 0.9, exposure: 1.05 }
}

/** Morning 6-12, afternoon 12-18, dusk 18-21, night 21-6. */
export function worldTimeForHour(hour: number): WorldTime {
  if (hour >= 6 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 18) return 'afternoon'
  if (hour >= 18 && hour < 21) return 'dusk'
  return 'night'
}

function withTime(biome: Biome, time?: WorldTime): Biome {
  if (!time) return biome
  const preset = TIMES[time]
  // The End and the crimson forest keep their own sky; only light shifts.
  if (biome.clouds === 0) {
    const factor = time === 'night' ? 0.72 : time === 'dusk' ? 0.88 : time === 'afternoon' ? 1.04 : 1
    return { ...biome, exposure: biome.exposure * factor }
  }
  return {
    ...biome,
    zenith: preset.zenith,
    horizon: preset.horizon,
    sun: preset.sun,
    ambient: preset.ambient,
    stars: preset.stars,
    exposure: preset.exposure,
    clouds: Math.max(biome.clouds, 0.35)
  }
}

function hashSeed(seed: string): number {
  let hash = 2166136261
  for (let index = 0; index < seed.length; index += 1) hash = Math.imul(hash ^ seed.charCodeAt(index), 16777619)
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507)
  return (hash ^ (hash >>> 13)) >>> 0
}

function random(seed: number, x: number, y: number): number {
  let value = Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1274126177, 2246822519) ^ seed
  value = Math.imul(value ^ (value >>> 13), 1274126177)
  value = Math.imul(value ^ (value >>> 15), 2246822519)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296
}

function valueNoise(seed: number, x: number, z: number): number {
  const cellX = Math.floor(x)
  const cellZ = Math.floor(z)
  const partX = x - cellX
  const partZ = z - cellZ
  const easeX = partX * partX * (3 - 2 * partX)
  const easeZ = partZ * partZ * (3 - 2 * partZ)
  const top = random(seed, cellX, cellZ) * (1 - easeX) + random(seed, cellX + 1, cellZ) * easeX
  const bottom = random(seed, cellX, cellZ + 1) * (1 - easeX) + random(seed, cellX + 1, cellZ + 1) * easeX
  return top * (1 - easeZ) + bottom * easeZ
}

const clamp = (value: number, low: number, high: number) => (value < low ? low : value > high ? high : value)
const at = (x: number, y: number, z: number) => (y * SIZE_Z + z) * SIZE_X + x

interface World {
  biome: Biome
  seed: number
  blocks: Uint8Array
  /** Highest non-empty block of every column, so rays can skip open air. */
  tops: Uint8Array
  light: Uint8Array
  textures: Float32Array
  camera: Rgb
}

/** 16 × 16 pixel textures: r, g, b and opacity. Slot = block × 2, +1 for the side face. */
function buildTextures(biome: Biome, seed: number): Float32Array {
  const textures = new Float32Array(BLOCKS * 2 * TILE * TILE * 4)
  for (let block = 1; block < BLOCKS; block += 1) {
    for (let side = 0; side < 2; side += 1) {
      for (let y = 0; y < TILE; y += 1) {
        for (let x = 0; x < TILE; x += 1) {
          const salt = seed + block * 97 + side * 13
          const grain = random(salt, x, y)
          const patch = random(salt + 5, x >> 1, y >> 1)
          let color = biome.colors[block] ?? BASE[block]
          let shade = 0.86 + grain * 0.18 + patch * 0.1
          let alpha = 1
          if ((block === GRASS || block === SNOW) && side) {
            const fringe = 3 + Math.floor(random(salt, x, 99) * 3)
            if (y >= fringe) color = biome.colors[DIRT] ?? BASE[DIRT]
          } else if (block === STONE || block === COBBLE) {
            const crack = random(salt + 9, (x + (y >> 2) * 3) >> 2, y >> 2)
            shade = 0.8 + crack * 0.22 + grain * 0.1
            if (block === COBBLE && ((x + (y >> 2) * 3) % 5 === 0 || y % 5 === 0)) shade *= 0.72
          } else if (block === LOG && side) {
            shade = 0.74 + random(salt, x, y >> 3) * 0.34 + grain * 0.08
          } else if (block === LOG) {
            shade = 1.1 + (Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) % 3 < 1.2 ? -0.14 : 0.18)
          } else if (block === PLANKS || block === ROOF) {
            shade = 0.86 + random(salt, x >> 2, y) * 0.16
            if (y % 4 === 3) shade *= 0.68
            if ((x + (y >> 2) * 7) % 16 === 0) shade *= 0.76
          } else if (block === WINDOW) {
            const frame = x < 1 || x > 14 || y < 1 || y > 14 || x === 7 || x === 8 || y === 7
            if (frame) color = BASE[ROOF]
            shade = frame ? 0.9 : 1.05
          } else if (block === LEAVES) {
            shade = 0.62 + grain * 0.5 + patch * 0.12
            alpha = grain < 0.2 ? 0 : 1
          } else if (block === CACTUS) {
            shade = (x % 4 === 0 ? 0.7 : 0.94) + grain * 0.12
          } else if (block === PLANT || block === FLOWER_A || block === FLOWER_B) {
            const flower = block !== PLANT
            const blade = random(salt, x, 3)
            const height = flower ? 9 : 5 + blade * 10
            const stem = flower ? Math.abs(x - 7.5) < 1 : blade > 0.42
            const fromGround = TILE - 1 - y
            const bloom = flower && Math.hypot(x - 7.5, fromGround - 10) < 3.1
            alpha = bloom || (stem && fromGround < height) ? 1 : 0
            if (!bloom) {
              color = biome.colors[PLANT] ?? BASE[PLANT]
              shade = 0.62 + (fromGround / TILE) * 0.55
            } else if (Math.hypot(x - 7.5, fromGround - 10) < 1.2) color = [255, 226, 110]
          } else if (block === TORCH) {
            const fromGround = TILE - 1 - y
            alpha = Math.abs(x - 7.5) < 1.5 && fromGround < 11 ? 1 : 0
            if (fromGround < 8) color = [122, 90, 52]
          } else if (block === LAVA || block === GLOW) {
            shade = 0.72 + patch * 0.42 + grain * 0.12
          } else if (block === OBSIDIAN) {
            shade = 0.7 + grain * 0.8
          }
          const slot = ((block * 2 + side) * TILE * TILE + y * TILE + x) * 4
          textures[slot] = Math.pow((color[0] * shade) / 255, 2.2)
          textures[slot + 1] = Math.pow((color[1] * shade) / 255, 2.2)
          textures[slot + 2] = Math.pow((color[2] * shade) / 255, 2.2)
          textures[slot + 3] = alpha
        }
      }
    }
  }
  return textures
}

const isSprite = (block: number) => (block >= PLANT && block <= FLOWER_B) || block === TORCH
const isOpen = (block: number) => block === AIR || isSprite(block)
const blocksLight = (block: number) => !isOpen(block) && block !== WATER && block !== LEAVES
const glows = (block: number) => block === LAVA || block === GLOW || block === WINDOW || block === TORCH

function buildWorld(id: string, time?: WorldTime): World {
  const seed = hashSeed(id)
  const biome = withTime(BIOMES[seed % BIOMES.length], time)
  const blocks = new Uint8Array(SIZE_X * SIZE_Y * SIZE_Z)
  const heights = new Uint8Array(SIZE_X * SIZE_Z)
  const set = (x: number, y: number, z: number, block: number, replace = true) => {
    if (x < 0 || y < 0 || z < 0 || x >= SIZE_X || y >= SIZE_Y || z >= SIZE_Z) return
    const index = at(x, y, z)
    if (replace || isOpen(blocks[index])) blocks[index] = block
  }

  const middle = SIZE_X / 2
  for (let z = 0; z < SIZE_Z; z += 1) {
    for (let x = 0; x < SIZE_X; x += 1) {
      const broad = valueNoise(seed, x / 34, z / 34)
      const detail = valueNoise(seed + 7, x / 13, z / 13)
      const fine = valueNoise(seed + 13, x / 6, z / 6)
      // The land opens towards the middle and rises at the sides and far away.
      const side = Math.abs(x - middle) / middle
      const far = clamp((z - 46) / 90, 0, 1)
      const rise = (side * side * 9 + far * 15) * biome.hills * (0.35 + broad * 0.9)
      let height = SEA - 4.4 + broad * 7 + detail * 3 + fine * 1.2 + rise
      if (biome.hills > 1.8 && height > SEA + 5) height = SEA + 5 + Math.floor((height - SEA - 5) / 4) * 4.5
      const surface = clamp(Math.round(height), 3, SIZE_Y - 14)
      heights[z * SIZE_X + x] = surface
      const shore = biome.liquid !== AIR && surface <= SEA
      for (let y = Math.max(0, surface - 14); y <= surface; y += 1) {
        const depth = surface - y
        let block = depth === 0 ? biome.ground : depth < 3 ? biome.below : STONE
        if (shore && depth < 2) block = SAND
        else if (biome.hills > 1.8 && depth > 0) block = (y + Math.floor(detail * 1.6)) % 5 < 2 ? BAND_A : y % 7 === 3 ? BAND_B : STONE
        blocks[at(x, y, z)] = block
      }
      if (biome.liquid !== AIR) for (let y = surface + 1; y <= SEA; y += 1) blocks[at(x, y, z)] = biome.liquid
    }
  }
  const ground = (x: number, z: number) => heights[clamp(z, 0, SIZE_Z - 1) * SIZE_X + clamp(x, 0, SIZE_X - 1)]

  // One cabin with lit windows, on the driest spot to one side of the view.
  let house: { x: number; z: number; y: number } | null = null
  if (biome.house) {
    let best = -99
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const x = Math.round(middle + (seed % 2 ? -1 : 1) * (9 + random(seed, attempt, 71) * 9))
      const z = 24 + Math.floor(random(seed, attempt, 72) * 16)
      const level = ground(x + 3, z + 3)
      const uneven = Math.abs(ground(x, z) - level) + Math.abs(ground(x + 7, z) - level) + Math.abs(ground(x + 7, z + 6) - level)
      const score = (level > SEA ? 8 : -20) - uneven * 2
      if (score > best) { best = score; house = { x, z, y: Math.max(level, SEA + 1) } }
    }
  }
  if (house) {
    const { x: left, y: floor, z: front } = house
    for (let z = -1; z <= 7; z += 1) for (let x = -1; x <= 8; x += 1) {
      for (let y = floor - 5; y <= floor; y += 1) set(left + x, y, front + z, y === floor && (x < 0 || x > 7 || z < 0 || z > 6) ? biome.ground : COBBLE, y === floor)
      for (let y = floor + 1; y < floor + 11; y += 1) set(left + x, y, front + z, AIR)
      heights[(front + z) * SIZE_X + left + x] = floor
    }
    for (let y = 1; y <= 4; y += 1) for (let z = 0; z <= 6; z += 1) for (let x = 0; x <= 7; x += 1) {
      const wallX = x === 0 || x === 7
      const wallZ = z === 0 || z === 6
      if (!wallX && !wallZ) continue
      let block = wallX && wallZ ? LOG : PLANKS
      if (y === 1 && block === PLANKS) block = COBBLE
      if ((y === 2 || y === 3) && ((wallZ && (x === 2 || x === 5)) || (wallX && z === 3))) block = WINDOW
      set(left + x, floor + y, front + z, block)
    }
    for (let step = 0; step <= 4; step += 1) for (let x = -1; x <= 8; x += 1) {
      const span = 4 - step
      set(left + x, floor + 4 + step, front + 3 - span, ROOF)
      set(left + x, floor + 4 + step, front + 3 + span, ROOF)
      if (x === 0 || x === 7) for (let z = 3 - span + 1; z < 3 + span; z += 1) set(left + x, floor + 4 + step, front + z, PLANKS)
    }
    for (let y = 5; y <= 9; y += 1) set(left + 6, floor + y, front + 5, COBBLE)
    set(left + 3, floor + 1, front - 1, TORCH)
    set(left + 4, floor + 2, front, LOG)
    set(left + 4, floor + 1, front, LOG)
    for (let z = front - 1; z > front - 14; z -= 1) for (let x = 0; x < 2; x += 1) {
      const level = ground(left + 3 + x, z)
      if (level > SEA) set(left + 3 + x, level, z, PATH)
    }
  }

  const free = (x: number, z: number, margin: number) =>
    !house || x < house.x - margin || x > house.x + 7 + margin || z < 0 || z > house.z + 7 + margin || (z < house.z - margin && Math.abs(x - house.x - 3) > 3)

  const blob = (x: number, y: number, z: number, radius: number, flat: number, block: number) => {
    const reach = Math.ceil(radius)
    for (let dy = -reach; dy <= reach; dy += 1) for (let dz = -reach; dz <= reach; dz += 1) for (let dx = -reach; dx <= reach; dx += 1) {
      const distance = Math.sqrt(dx * dx + dz * dz + dy * dy * flat)
      if (distance <= radius - random(seed + dy, x + dx, z + dz) * 0.9) set(x + dx, y + dy, z + dz, block, false)
    }
  }

  for (let z = 14; z < SIZE_Z - 3; z += 1) for (let x = 3; x < SIZE_X - 3; x += 1) {
    const level = ground(x, z)
    if ((biome.liquid !== AIR && level <= SEA) || !free(x, z, 4)) continue
    const chance = random(seed + 31, x, z)
    const size = random(seed + 37, x, z)
    // Keep the centre of the frame open, where the Play button sits.
    const open = Math.abs(x - middle) < 7 + z * 0.12 && z < 56
    if (chance < biome.trees * (open ? 0.12 : 1)) {
      const base = level + 1
      if (biome.tree === 'oak' || biome.tree === 'cherry') {
        const tall = 4 + Math.floor(size * 3)
        for (let y = 0; y < tall; y += 1) set(x, base + y, z, LOG)
        if (biome.tree === 'oak') {
          blob(x, base + tall, z, 2.9, 1.3, LEAVES)
        } else {
          blob(x, base + tall, z, 3.7, 2.6, LEAVES)
          blob(x + (size > 0.5 ? 2 : -2), base + tall + 1, z + 1, 2.8, 2.2, LEAVES)
        }
      } else if (biome.tree === 'spruce') {
        const tall = 7 + Math.floor(size * 6)
        for (let y = 0; y < tall; y += 1) set(x, base + y, z, LOG)
        for (let y = 2; y <= tall + 1; y += 1) {
          const part = (tall + 1 - y) / tall
          const radius = part * 3.2 + ((tall - y) % 2 ? 0.9 : 0.1)
          for (let dz = -4; dz <= 4; dz += 1) for (let dx = -4; dx <= 4; dx += 1) {
            if (Math.abs(dx) + Math.abs(dz) * 0.98 <= radius + 0.2) set(x + dx, base + y, z + dz, LEAVES, false)
          }
        }
        for (let dz = -3; dz <= 3; dz += 1) for (let dx = -3; dx <= 3; dx += 1) for (let y = tall + 3; y > 1; y -= 1) {
          const px = clamp(x + dx, 0, SIZE_X - 1)
          const pz = clamp(z + dz, 0, SIZE_Z - 1)
          if (blocks[at(px, base + y, pz)] !== LEAVES) continue
          if (random(seed + 3, px, pz) > 0.45) blocks[at(px, base + y, pz)] = SNOW
          break
        }
      } else if (biome.tree === 'cactus') {
        for (let y = 0; y < 2 + size * 3; y += 1) set(x, base + y, z, CACTUS)
      } else if (biome.tree === 'fungus') {
        const tall = 5 + Math.floor(size * 6)
        for (let y = 0; y < tall; y += 1) set(x, base + y, z, LOG)
        for (let layer = 0; layer < 3; layer += 1) {
          const radius = 3 - layer
          for (let dz = -radius; dz <= radius; dz += 1) for (let dx = -radius; dx <= radius; dx += 1) {
            if (Math.abs(dx) === radius && Math.abs(dz) === radius && radius > 1) continue
            const lamp = random(seed + layer, x + dx, z + dz) > 0.9
            set(x + dx, base + tall - 1 + layer, z + dz, lamp ? GLOW : LEAVES, false)
          }
        }
      } else if (z > 34) {
        const tall = 12 + Math.floor(size * 14)
        const radius = size > 0.5 ? 3 : 2
        for (let dz = -radius; dz <= radius; dz += 1) for (let dx = -radius; dx <= radius; dx += 1) {
          if (Math.hypot(dx, dz) > radius + 0.3) continue
          for (let y = -3; y < Math.min(tall, SIZE_Y - base - 3); y += 1) set(x + dx, base + y, z + dz, OBSIDIAN)
        }
        const crown = Math.min(tall, SIZE_Y - base - 3)
        set(x, base + crown, z, GLOW)
        set(x, base + crown + 1, z, GLOW)
      }
    } else if (chance > 1 - biome.plants && blocks[at(x, level, z)] === biome.ground) {
      set(x, level + 1, z, size > 0.93 ? FLOWER_A : size > 0.86 ? FLOWER_B : PLANT, false)
    }
  }

  const tops = new Uint8Array(SIZE_X * SIZE_Z)
  const light = new Uint8Array(blocks.length)
  let queue: number[] = []
  for (let z = 0; z < SIZE_Z; z += 1) for (let x = 0; x < SIZE_X; x += 1) {
    for (let y = SIZE_Y - 1; y > 0; y -= 1) if (blocks[at(x, y, z)]) { tops[z * SIZE_X + x] = y; break }
    for (let y = tops[z * SIZE_X + x]; y > 0; y -= 1) {
      const index = at(x, y, z)
      if (glows(blocks[index])) { light[index] = 12; queue.push(index) }
    }
  }
  // Light spreads one block at a time and loses one level per block.
  const steps = [1, -1, SIZE_X, -SIZE_X, SIZE_X * SIZE_Z, -SIZE_X * SIZE_Z]
  while (queue.length) {
    const next: number[] = []
    for (const index of queue) {
      const level = light[index] - 1
      if (level <= 0) continue
      for (const step of steps) {
        const neighbour = index + step
        if (neighbour < 0 || neighbour >= light.length || light[neighbour] >= level || blocksLight(blocks[neighbour])) continue
        light[neighbour] = level
        next.push(neighbour)
      }
    }
    queue = next
  }

  let clear = SEA
  for (let z = 0; z < 16; z += 1) for (let x = middle - 8; x < middle + 8; x += 1) clear = Math.max(clear, ground(x, z))
  return { biome, seed, blocks, tops, light, textures: buildTextures(biome, seed), camera: [middle + 0.5, clear + 6.4, 1.5] }
}

const MAX_DISTANCE = 210

/** Mutable result of the last trace. Reused so that a frame allocates nothing per ray. */
const hit = { distance: 0, block: 0, index: 0, x: 0, y: 0, z: 0, axis: 0, sign: 0, u: 0, v: 0, slot: 0 }

function trace(world: World, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, limit: number, skipLiquid: boolean): boolean {
  const { blocks, tops, textures } = world
  let x = Math.floor(ox)
  let y = Math.floor(oy)
  let z = Math.floor(oz)
  const stepX = dx > 0 ? 1 : -1
  const stepY = dy > 0 ? 1 : -1
  const stepZ = dz > 0 ? 1 : -1
  const deltaX = Math.abs(1 / (dx || 1e-9))
  const deltaY = Math.abs(1 / (dy || 1e-9))
  const deltaZ = Math.abs(1 / (dz || 1e-9))
  let nextX = (dx > 0 ? x + 1 - ox : ox - x) * deltaX
  let nextY = (dy > 0 ? y + 1 - oy : oy - y) * deltaY
  let nextZ = (dz > 0 ? z + 1 - oz : oz - z) * deltaZ
  let distance = 0
  let axis = 1
  while (distance < limit) {
    if (x < 0 || z < 0 || x >= SIZE_X || z >= SIZE_Z || y < 0) return false
    if (y >= SIZE_Y) {
      if (dy >= 0) return false
    } else if (y > tops[z * SIZE_X + x]) {
      // Open air: jump straight to the next column, or down to its highest block.
      const leave = Math.min(nextX, nextZ)
      const drop = dy < 0 ? (oy - tops[z * SIZE_X + x] - 1) * deltaY : Infinity
      const target = Math.min(leave, drop)
      if (target > nextY) {
        const skip = Math.floor((target - nextY) / deltaY)
        nextY += skip * deltaY
        y += skip * stepY
      }
    } else {
      const index = at(x, y, z)
      const block = blocks[index]
      if (block !== AIR && !(skipLiquid && block === WATER)) {
        if (isSprite(block)) {
          // Two crossed planes, as the game draws grass and flowers.
          const leave = Math.min(nextX, nextY, nextZ)
          for (let plane = 0; plane < 2; plane += 1) {
            const slope = plane ? dx + dz : dx - dz
            const offset = plane ? x + z + 1 - ox - oz : x - z - ox + oz
            const when = offset / (slope || 1e-9)
            if (when < distance || when > leave) continue
            const u = clamp(Math.floor((ox + dx * when - x) * TILE), 0, 15)
            const v = clamp(Math.floor((y + 1 - oy - dy * when) * TILE), 0, 15)
            const slot = (block * 2 * TILE * TILE + v * TILE + u) * 4
            if (!textures[slot + 3]) continue
            hit.distance = when; hit.block = block; hit.index = index; hit.x = x; hit.y = y; hit.z = z; hit.axis = 3; hit.slot = slot
            return true
          }
        } else {
          let when = distance
          if ((block === WATER || block === LAVA) && blocks[index + SIZE_X * SIZE_Z] !== block) {
            // Liquids stop a little below the edge of the block.
            const surface = (oy - (y + 0.88)) * deltaY
            if (dy < 0 && surface > distance) {
              if (surface > Math.min(nextX, nextZ, nextY)) when = -1
              else { when = surface; axis = 1 }
            }
          }
          if (when >= 0) {
            const px = ox + dx * when - x
            const py = oy + dy * when - y
            const pz = oz + dz * when - z
            const u = axis === 0 ? pz : px
            const v = axis === 1 ? pz : 1 - py
            const tu = clamp(Math.floor(u * TILE), 0, 15)
            const tv = clamp(Math.floor(v * TILE), 0, 15)
            const slot = ((block * 2 + (axis === 1 ? 0 : 1)) * TILE * TILE + tv * TILE + tu) * 4
            if (textures[slot + 3] > 0) {
              hit.distance = when; hit.block = block; hit.index = index; hit.x = x; hit.y = y; hit.z = z
              hit.axis = axis; hit.sign = axis === 0 ? -stepX : axis === 1 ? -stepY : -stepZ
              hit.u = u; hit.v = v; hit.slot = slot
              return true
            }
          }
        }
      }
    }
    if (nextX < nextY && nextX < nextZ) { distance = nextX; nextX += deltaX; x += stepX; axis = 0 }
    else if (nextY < nextZ) { distance = nextY; nextY += deltaY; y += stepY; axis = 1 }
    else { distance = nextZ; nextZ += deltaZ; z += stepZ; axis = 2 }
  }
  return false
}

const linear = (color: Rgb): Rgb => [Math.pow(color[0] / 255, 2.2), Math.pow(color[1] / 255, 2.2), Math.pow(color[2] / 255, 2.2)]

function* render(id: string, width: number, height: number, view: number, target: ImageData, time?: WorldTime): Generator<void> {
  const world = buildWorld(id, time)
  yield
  const { biome, blocks, light, textures, camera, seed } = world
  const zenith = linear(biome.zenith)
  const horizon = linear(biome.horizon)
  const deep = linear(biome.water)
  const length = Math.hypot(...biome.sunDirection)
  const [sunX, sunY, sunZ] = biome.sunDirection.map((part) => part / length)
  // The visible sun sits in front of the camera, on the side the light comes from.
  const discX = Math.sign(sunX) * 0.27
  const out = new Float32Array(3)

  const sky = (dx: number, dy: number, dz: number) => {
    const up = Math.pow(clamp(dy, 0, 1), 0.55)
    for (let channel = 0; channel < 3; channel += 1) out[channel] = horizon[channel] * (1 - up) + zenith[channel] * up
    if (biome.stars && dy > 0.03) {
      const star = random(seed, Math.floor((dx / dz) * 260), Math.floor((dy / dz) * 260))
      if (star > 0.9965) for (let channel = 0; channel < 3; channel += 1) out[channel] += (star - 0.9965) * 210 * biome.stars
    }
    if (biome.clouds || biome.stars) {
      const sideways = dx / dz - discX
      const upward = dy / dz - 0.26
      const spread = Math.hypot(sideways, upward)
      const glow = Math.exp(-spread * 5.5) * 0.55 + Math.exp(-spread * 1.8) * 0.16
      const disc = dz > 0 && Math.max(Math.abs(sideways), Math.abs(upward)) < 0.034 ? 2.4 : 0
      out[0] += biome.sun[0] * (glow + disc); out[1] += biome.sun[1] * (glow * 0.82 + disc); out[2] += biome.sun[2] * (glow * 0.62 + disc)
    }
    if (biome.clouds && dy > 0.025) {
      const reach = 44 / dy
      const cover = valueNoise(seed + 91, Math.floor((camera[0] + dx * reach) / 11) * 0.62, Math.floor((camera[2] + dz * reach) / 11) * 0.62)
      if (cover > 0.6) {
        const alpha = biome.clouds * 0.8 * Math.exp(-reach * 0.0026)
        for (let channel = 0; channel < 3; channel += 1) out[channel] = out[channel] * (1 - alpha) + (0.62 + biome.sun[channel] * 0.32) * alpha * (0.5 + horizon[channel] * 0.5) + out[channel] * alpha * 0.12
      }
    }
  }

  const solid = (x: number, y: number, z: number) => {
    if (x < 0 || y < 0 || z < 0 || x >= SIZE_X || y >= SIZE_Y || z >= SIZE_Z) return 0
    const block = blocks[at(x, y, z)]
    return isOpen(block) || block === WATER ? 0 : 1
  }

  /** Lights the surface in `hit` and writes linear colour to `out`. */
  const surface = (ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) => {
    const { distance, block, index, x, y, z, axis, sign, u, v, slot } = hit
    const red = textures[slot]
    const green = textures[slot + 1]
    const blue = textures[slot + 2]
    if (glows(block) && (block !== TORCH || red > 0.6)) {
      const power = block === LAVA ? 1.7 : block === WINDOW ? 1.25 : 1.9
      out[0] = red * power; out[1] = green * power; out[2] = blue * power
    } else {
      let occlusion = 1
      let facing = 0.72
      let bounce = 0.8
      let level = light[index]
      if (axis < 3) {
        const nx = axis === 0 ? sign : 0
        const ny = axis === 1 ? sign : 0
        const nz = axis === 2 ? sign : 0
        facing = Math.max(0, nx * sunX + ny * sunY + nz * sunZ)
        bounce = axis === 1 ? (sign > 0 ? 1 : 0.5) : axis === 0 ? 0.72 : 0.82
        const cx = x + nx
        const cy = y + ny
        const cz = z + nz
        if (cx >= 0 && cy >= 0 && cz >= 0 && cx < SIZE_X && cy < SIZE_Y && cz < SIZE_Z) level = light[at(cx, cy, cz)]
        // Darken each corner by its three neighbours, then blend across the face.
        const ax = axis === 0 ? 0 : 1
        const az = axis === 0 ? 1 : 0
        const by = axis === 1 ? 0 : 1
        const bz = axis === 1 ? 1 : 0
        const vertical = axis === 1 ? v : 1 - v
        const left = solid(cx - ax, cy, cz - az)
        const right = solid(cx + ax, cy, cz + az)
        const low = solid(cx, cy - by, cz - bz)
        const high = solid(cx, cy + by, cz + bz)
        const corner = (a: number, b: number, c: number) => (a && b ? 3 : a + b + c)
        const ll = corner(left, low, solid(cx - ax, cy - by, cz - az - bz))
        const rl = corner(right, low, solid(cx + ax, cy - by, cz + az - bz))
        const lh = corner(left, high, solid(cx - ax, cy + by, cz - az + bz))
        const rh = corner(right, high, solid(cx + ax, cy + by, cz + az + bz))
        occlusion = 1 - ((ll * (1 - u) + rl * u) * (1 - vertical) + (lh * (1 - u) + rh * u) * vertical) * 0.2
      }
      if (facing > 0.01 && sunY > 0) {
        const px = ox + dx * distance + (axis === 0 ? sign * 0.002 : 0)
        const py = oy + dy * distance + (axis === 1 ? sign * 0.002 : 0.002)
        const pz = oz + dz * distance + (axis === 2 ? sign * 0.002 : 0)
        if (trace(world, px, py, pz, sunX, sunY, sunZ, 46, true) && hit.distance > 0.02) facing *= 0.06
      }
      const lamp = Math.pow(level / 12, 1.7) * 1.5
      out[0] = red * (biome.ambient[0] * bounce * occlusion + biome.sun[0] * facing * 1.25 + lamp * 1.25 * occlusion)
      out[1] = green * (biome.ambient[1] * bounce * occlusion + biome.sun[1] * facing * 1.25 + lamp * 0.78 * occlusion)
      out[2] = blue * (biome.ambient[2] * bounce * occlusion + biome.sun[2] * facing * 1.25 + lamp * 0.36 * occlusion)
    }
    const fog = 1 - Math.exp(-Math.pow(distance * biome.fog, 1.7))
    out[0] += (horizon[0] - out[0]) * fog
    out[1] += (horizon[1] - out[1]) * fog
    out[2] += (horizon[2] - out[2]) * fog
  }

  const exposure = biome.exposure
  const scale = Math.tan((view * Math.PI) / 360) / (width / 2)
  const pitch = width > height ? -0.075 : -0.13
  const pitchCos = Math.cos(pitch)
  const pitchSin = Math.sin(pitch)
  const samples = [[0.25, 0.375], [0.75, 0.125], [0.375, 0.875], [0.875, 0.625]]
  const data = target.data
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      let red = 0
      let green = 0
      let blue = 0
      for (const [shiftX, shiftY] of samples) {
        const viewX = (column + shiftX - width / 2) * scale
        const viewY = (height / 2 - row - shiftY) * scale
        let dx = viewX
        let dy = viewY * pitchCos + pitchSin
        let dz = pitchCos - viewY * pitchSin
        const norm = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz)
        dx *= norm; dy *= norm; dz *= norm
        if (!trace(world, camera[0], camera[1], camera[2], dx, dy, dz, MAX_DISTANCE, false)) sky(dx, Math.max(dy, 0), dz)
        else if (hit.block === WATER) {
          const far = hit.distance
          const px = camera[0] + dx * far
          const py = camera[1] + dy * far
          const pz = camera[2] + dz * far
          const ripple = (random(seed, Math.floor(px * 4), Math.floor(pz * 4)) - 0.5) * 0.05
          const fresnel = 0.12 + 0.88 * Math.pow(1 - clamp(-dy, 0, 1), 4)
          if (trace(world, px, py + 0.01, pz, dx + ripple, -dy, dz, 90, true)) surface(px, py + 0.01, pz, dx + ripple, -dy, dz)
          else sky(dx + ripple, -dy, dz)
          const fog = 1 - Math.exp(-Math.pow(far * biome.fog, 1.7))
          for (let channel = 0; channel < 3; channel += 1) {
            const colour = deep[channel] * (0.6 + ripple * 3) * (1 - fresnel) + out[channel] * fresnel
            out[channel] = colour + (horizon[channel] - colour) * fog
          }
        } else surface(camera[0], camera[1], camera[2], dx, dy, dz)
        // Filmic curve per sample, so bright edges stay smooth.
        const film = (value: number) => clamp((value * (2.51 * value + 0.03)) / (value * (2.43 * value + 0.59) + 0.14), 0, 1)
        red += film(out[0] * exposure); green += film(out[1] * exposure); blue += film(out[2] * exposure)
      }
      const index = (row * width + column) * 4
      data[index] = Math.pow(red / 4, 1 / 2.2) * 255
      data[index + 1] = Math.pow(green / 4, 1 / 2.2) * 255
      data[index + 2] = Math.pow(blue / 4, 1 / 2.2) * 255
      data[index + 3] = 255
    }
    yield
  }
}

const finished = new Map<string, HTMLCanvasElement>()
const pending = new Map<string, Promise<HTMLCanvasElement>>()

// A message is not held back like a repeated zero timeout, and input still goes first.
const channel = new MessageChannel()
let resume: (() => void) | undefined
channel.port1.onmessage = () => resume?.()
const pause = () => new Promise<void>((resolve) => { resume = resolve; channel.port2.postMessage(null) })

async function renderInSlices(id: string, width: number, height: number, view: number, time?: WorldTime): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return canvas
  const image = context.createImageData(width, height)
  const work = render(id, width, height, view, image, time)
  let started = performance.now()
  while (!work.next().done) {
    if (performance.now() - started < 10) continue
    await pause()
    started = performance.now()
  }
  context.putImageData(image, 0, 0)
  return canvas
}

export type WorldView = 'wide' | 'cover'
const VIEWS: Record<WorldView, [number, number, number]> = { wide: [1280, 470, 74], cover: [264, 340, 46] }

const keyFor = (id: string, view: WorldView, time?: WorldTime) => `${view}:${time ?? 'auto'}:${id}`

export function readyWorld(id: string, view: WorldView, time?: WorldTime): HTMLCanvasElement | undefined {
  return finished.get(keyFor(id, view, time))
}

// Finished pictures are kept on disk, so an instance is rendered once and not on every start.
// Raise the version when the renderer changes.
const STORE = 'worlds-v2'
let database: Promise<IDBDatabase | null> | undefined

function openStore(): Promise<IDBDatabase | null> {
  database ??= new Promise((resolve) => {
    const request = indexedDB.open(`pleton-${STORE}`, 1)
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE) }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
  })
  return database
}

async function readStored(key: string): Promise<HTMLCanvasElement | null> {
  const db = await openStore()
  if (!db) return null
  const blob = await new Promise<Blob | undefined>((resolve) => {
    const request = db.transaction(STORE).objectStore(STORE).get(key)
    request.onsuccess = () => resolve(request.result as Blob | undefined)
    request.onerror = () => resolve(undefined)
  })
  if (!blob) return null
  const picture = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = picture.width
  canvas.height = picture.height
  canvas.getContext('2d')?.drawImage(picture, 0, 0)
  picture.close()
  return canvas
}

async function store(key: string, canvas: HTMLCanvasElement): Promise<void> {
  const db = await openStore()
  const blob = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, 'image/webp', 0.92) })
  if (db && blob) db.transaction(STORE, 'readwrite').objectStore(STORE).put(blob, key)
}

// One render at a time. The large view goes first because it is the one people are waiting for.
const waiting: Array<{ view: WorldView; run: () => Promise<void> }> = []
let working = false

async function work(): Promise<void> {
  if (working) return
  working = true
  await pause()
  while (waiting.length > 0) {
    const large = waiting.findIndex((job) => job.view === 'wide')
    await waiting.splice(Math.max(0, large), 1)[0]?.run()
  }
  working = false
}

/** Renders a view once per id and time. Later calls reuse the picture. */
export function loadWorld(id: string, view: WorldView, time?: WorldTime): Promise<HTMLCanvasElement> {
  const key = keyFor(id, view, time)
  const existing = pending.get(key)
  if (existing) return existing
  const [width, height, angle] = VIEWS[view]
  const job = readStored(key).catch(() => null).then((stored) => stored ?? new Promise<HTMLCanvasElement>((resolve, reject) => {
    waiting.push({
      view,
      run: () => renderInSlices(id, width, height, angle, time).then((canvas) => {
        resolve(canvas)
        void store(key, canvas).catch(() => undefined)
      }, reject)
    })
    void work()
  })).then((canvas) => {
    finished.set(key, canvas)
    return canvas
  })
  pending.set(key, job)
  return job
}

/** For tools and tests: renders without a DOM. */
export function renderPixels(id: string, width: number, height: number, view: number, time?: WorldTime): Uint8ClampedArray {
  const image = { data: new Uint8ClampedArray(width * height * 4) } as unknown as ImageData
  for (const _ of render(id, width, height, view, image, time)) void _
  return image.data
}
