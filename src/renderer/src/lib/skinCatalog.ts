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

import santaHatAsset from '../assets/skins/cosmetics/santa-hat.png'
import partyHatAsset from '../assets/skins/cosmetics/party-hat.png'
import crownAsset from '../assets/skins/cosmetics/crown.png'
import headphonesAsset from '../assets/skins/cosmetics/headphones.png'
import sunglassesAsset from '../assets/skins/cosmetics/sunglasses.png'
import mustacheAsset from '../assets/skins/cosmetics/mustache.png'
import catEarsAsset from '../assets/skins/cosmetics/cat-ears.png'

export type SkinPresetCategory = 'default' | 'themed'

export interface SkinPreset {
  id: string
  asset: string
  variant: SkinVariant
  category: SkinPresetCategory
  keywords: string[]
}

export interface SkinCosmetic {
  id: string
  asset: string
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

export const SKIN_COSMETICS: SkinCosmetic[] = [
  {
    id: 'santa-hat',
    asset: santaHatAsset,
    keywords: ['navidad', 'navideno', 'santa', 'papa noel', 'christmas', 'invierno', 'winter', 'gorro', 'hat']
  },
  {
    id: 'party-hat',
    asset: partyHatAsset,
    keywords: ['fiesta', 'cumpleanos', 'party', 'birthday', 'gorro', 'hat']
  },
  {
    id: 'crown',
    asset: crownAsset,
    keywords: ['corona', 'rey', 'reina', 'crown', 'king', 'queen']
  },
  {
    id: 'headphones',
    asset: headphonesAsset,
    keywords: ['auriculares', 'musica', 'headphones', 'music', 'cascos', 'audio']
  },
  {
    id: 'sunglasses',
    asset: sunglassesAsset,
    keywords: ['gafas', 'sol', 'sunglasses', 'shades', 'lentes']
  },
  {
    id: 'mustache',
    asset: mustacheAsset,
    keywords: ['bigote', 'mustache', 'moustache']
  },
  {
    id: 'cat-ears',
    asset: catEarsAsset,
    keywords: ['gato', 'orejas', 'cat', 'ears', 'gatito', 'kitten']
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

export function findSkinCosmetic(id: string | null | undefined): SkinCosmetic | null {
  if (!id) return null
  return SKIN_COSMETICS.find((cosmetic) => cosmetic.id === id) ?? null
}
