import type { SkinVariant } from '@shared/types'
import steveAsset from '../assets/skins/presets/steve.png'
import alexAsset from '../assets/skins/presets/alex.png'
import ariAsset from '../assets/skins/presets/ari.png'
import efeAsset from '../assets/skins/presets/efe.png'
import kaiAsset from '../assets/skins/presets/kai.png'
import makenaAsset from '../assets/skins/presets/makena.png'
import noorAsset from '../assets/skins/presets/noor.png'
import sunnyAsset from '../assets/skins/presets/sunny.png'
import zuriAsset from '../assets/skins/presets/zuri.png'
import elfAsset from '../assets/skins/presets/elf.png'
import penguinAsset from '../assets/skins/presets/penguin.png'
import foxAsset from '../assets/skins/presets/fox.png'

export type SkinPresetCategory = 'default' | 'themed'

export interface SkinPreset {
  id: string
  asset: string
  variant: SkinVariant
  category: SkinPresetCategory
  keywords: string[]
}

export const SKIN_PRESETS: SkinPreset[] = [
  {
    id: 'steve',
    asset: steveAsset,
    variant: 'classic',
    category: 'default',
    keywords: ['steve', 'clasico', 'classic', 'turquesa', 'teal', 'camiseta', 'shirt']
  },
  {
    id: 'alex',
    asset: alexAsset,
    variant: 'slim',
    category: 'default',
    keywords: ['alex', 'delgado', 'slim', 'naranja', 'orange', 'sudadera', 'hoodie']
  },
  {
    id: 'ari',
    asset: ariAsset,
    variant: 'classic',
    category: 'default',
    keywords: ['ari', 'pelirrojo', 'auburn', 'chaqueta', 'jacket', 'azul', 'blue']
  },
  {
    id: 'efe',
    asset: efeAsset,
    variant: 'slim',
    category: 'default',
    keywords: ['efe', 'morado', 'purple', 'rizos', 'curls', 'cardigan', 'dorado', 'gold']
  },
  {
    id: 'kai',
    asset: kaiAsset,
    variant: 'classic',
    category: 'default',
    keywords: ['kai', 'rubio', 'blond', 'azul', 'blue', 'deportiva', 'sport']
  },
  {
    id: 'makena',
    asset: makenaAsset,
    variant: 'slim',
    category: 'default',
    keywords: ['makena', 'negro', 'black', 'amarillo', 'yellow', 'sueter', 'sweater']
  },
  {
    id: 'noor',
    asset: noorAsset,
    variant: 'slim',
    category: 'default',
    keywords: ['noor', 'delgado', 'slim', 'castaño', 'brown', 'coral', 'camiseta', 'shirt']
  },
  {
    id: 'sunny',
    asset: sunnyAsset,
    variant: 'classic',
    category: 'default',
    keywords: ['sunny', 'negro', 'black', 'cuadros', 'plaid', 'overol', 'overalls', 'azul', 'blue']
  },
  {
    id: 'zuri',
    asset: zuriAsset,
    variant: 'classic',
    category: 'default',
    keywords: ['zuri', 'rizos', 'curls', 'verde', 'green', 'deportiva', 'sport']
  },
  {
    id: 'elf',
    asset: elfAsset,
    variant: 'slim',
    category: 'themed',
    keywords: ['elfo', 'elf', 'navidad', 'christmas', 'verde', 'green', 'rojo', 'red', 'tunica', 'tunic']
  },
  {
    id: 'penguin',
    asset: penguinAsset,
    variant: 'classic',
    category: 'themed',
    keywords: ['pinguino', 'penguin', 'invierno', 'winter', 'animal', 'hielo', 'ice']
  },
  {
    id: 'fox',
    asset: foxAsset,
    variant: 'classic',
    category: 'themed',
    keywords: ['zorro', 'fox', 'animal', 'naranja', 'orange', 'bosque', 'forest']
  }
]

export interface OnlineSkinSelection {
  id: string
  name: string
  dataBase64: string
  dataUrl: string
  width: number
  height: number
  sizeBytes: number
  variant: SkinVariant
}

export function findSkinPreset(id: string | null | undefined): SkinPreset | null {
  if (!id) return null
  return SKIN_PRESETS.find((preset) => preset.id === id) ?? null
}
