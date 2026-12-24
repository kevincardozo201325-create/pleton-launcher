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

import festiveHatAsset from '../assets/skins/cosmetics/festive-hat.png'
import royalCrownAsset from '../assets/skins/cosmetics/royal-crown.png'
import nekoEarsAsset from '../assets/skins/cosmetics/neko-ears.png'
import shadesAsset from '../assets/skins/cosmetics/shades.png'
import faceMaskAsset from '../assets/skins/cosmetics/face-mask.png'
import strawHatAsset from '../assets/skins/cosmetics/straw-hat.png'
import hoodieAsset from '../assets/skins/cosmetics/hoodie.png'
import scarfAsset from '../assets/skins/cosmetics/scarf.png'
import necktieAsset from '../assets/skins/cosmetics/necktie.png'
import backpackAsset from '../assets/skins/cosmetics/backpack.png'
import armorAsset from '../assets/skins/cosmetics/armor.png'
import glovesAsset from '../assets/skins/cosmetics/gloves.png'
import bootsAsset from '../assets/skins/cosmetics/boots.png'

export type SkinPresetCategory = 'default' | 'themed'

export interface SkinPreset {
  id: string
  asset: string
  variant: SkinVariant
  category: SkinPresetCategory
  keywords: string[]
}

export type SkinCosmeticCategory = 'head' | 'body' | 'hands' | 'legs'

export interface SkinCosmetic {
  id: string
  asset: string
  category: SkinCosmeticCategory
  previewView?: 'front' | 'back'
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
    id: 'festive-hat',
    asset: festiveHatAsset,
    category: 'head',
    keywords: ['navidad', 'navideno', 'santa', 'papa noel', 'christmas', 'invierno', 'winter', 'gorro', 'hat', 'laby']
  },
  {
    id: 'royal-crown',
    asset: royalCrownAsset,
    category: 'head',
    keywords: ['corona', 'rey', 'reina', 'crown', 'king', 'queen', 'laby']
  },
  {
    id: 'neko-ears',
    asset: nekoEarsAsset,
    category: 'head',
    keywords: ['gato', 'orejas', 'cat', 'ears', 'gatito', 'kitten', 'laby']
  },
  {
    id: 'shades',
    asset: shadesAsset,
    category: 'head',
    keywords: ['gafas', 'sol', 'sunglasses', 'shades', 'lentes', 'laby']
  },
  {
    id: 'face-mask',
    asset: faceMaskAsset,
    category: 'head',
    keywords: ['mascarilla', 'mascara', 'mask', 'face mask', 'laby']
  },
  {
    id: 'straw-hat',
    asset: strawHatAsset,
    category: 'head',
    keywords: ['sombrero', 'pirata', 'paja', 'hat', 'pirate', 'straw', 'laby']
  },
  {
    id: 'hoodie',
    asset: hoodieAsset,
    category: 'body',
    keywords: ['sudadera', 'capucha', 'hoodie', 'cuerpo', 'body', 'ropa', 'clothes', 'laby']
  },
  {
    id: 'scarf',
    asset: scarfAsset,
    category: 'body',
    keywords: ['bufanda', 'invierno', 'scarf', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'necktie',
    asset: necktieAsset,
    category: 'body',
    keywords: ['corbata', 'camisa', 'traje', 'tie', 'shirt', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'backpack',
    asset: backpackAsset,
    category: 'body',
    previewView: 'back',
    keywords: ['mochila', 'espalda', 'backpack', 'bag', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'armor',
    asset: armorAsset,
    category: 'body',
    keywords: ['armadura', 'pechera', 'armor', 'chestplate', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'gloves',
    asset: glovesAsset,
    category: 'hands',
    keywords: ['guantes', 'manos', 'brazos', 'gloves', 'hands', 'arms', 'laby']
  },
  {
    id: 'boots',
    asset: bootsAsset,
    category: 'legs',
    keywords: ['botas', 'pies', 'piernas', 'boots', 'feet', 'legs', 'laby']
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
