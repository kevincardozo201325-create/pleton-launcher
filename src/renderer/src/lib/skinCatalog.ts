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

import nekoEarsAsset from '../assets/skins/cosmetics/neko-ears.png'
import shadesAsset from '../assets/skins/cosmetics/shades.png'
import faceMaskAsset from '../assets/skins/cosmetics/face-mask.png'
import eyepatchAsset from '../assets/skins/cosmetics/eyepatch.png'
import pumpkinHeadAsset from '../assets/skins/cosmetics/pumpkin-head.png'
import gasMaskAsset from '../assets/skins/cosmetics/gas-mask.png'
import hoodieAsset from '../assets/skins/cosmetics/hoodie.png'
import scarfAsset from '../assets/skins/cosmetics/scarf.png'
import necktieAsset from '../assets/skins/cosmetics/necktie.png'
import backpackAsset from '../assets/skins/cosmetics/backpack.png'
import armorAsset from '../assets/skins/cosmetics/armor.png'
import suitAsset from '../assets/skins/cosmetics/suit.png'
import labCoatAsset from '../assets/skins/cosmetics/lab-coat.png'
import leatherJacketAsset from '../assets/skins/cosmetics/leather-jacket.png'
import stripedShirtAsset from '../assets/skins/cosmetics/striped-shirt.png'
import sweaterAsset from '../assets/skins/cosmetics/sweater.png'
import capeAsset from '../assets/skins/cosmetics/cape.png'
import wingsAsset from '../assets/skins/cosmetics/wings.png'
import overallsAsset from '../assets/skins/cosmetics/overalls.png'
import jerseyAsset from '../assets/skins/cosmetics/jersey.png'
import glovesAsset from '../assets/skins/cosmetics/gloves.png'
import gauntletsAsset from '../assets/skins/cosmetics/gauntlets.png'
import wristbandsAsset from '../assets/skins/cosmetics/wristbands.png'
import bootsAsset from '../assets/skins/cosmetics/boots.png'
import sneakersAsset from '../assets/skins/cosmetics/sneakers.png'
import pantsAsset from '../assets/skins/cosmetics/pants.png'

export type SkinPresetCategory = 'default' | 'themed'

export interface SkinPreset {
  id: string
  asset: string
  variant: SkinVariant
  category: SkinPresetCategory
  keywords: string[]
}

export type SkinCosmeticSection = 'headwear' | 'top' | 'trousers' | 'shoes' | 'accessories'

export interface SkinCosmetic {
  id: string
  asset: string
  section: SkinCosmeticSection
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
    id: 'neko-ears',
    asset: nekoEarsAsset,
    section: 'headwear',
    keywords: ['gato', 'orejas', 'cat', 'ears', 'gatito', 'kitten', 'laby']
  },
  {
    id: 'shades',
    asset: shadesAsset,
    section: 'headwear',
    keywords: ['gafas', 'sol', 'sunglasses', 'shades', 'lentes', 'laby']
  },
  {
    id: 'face-mask',
    asset: faceMaskAsset,
    section: 'headwear',
    keywords: ['mascarilla', 'mascara', 'mask', 'face mask', 'laby']
  },
  {
    id: 'eyepatch',
    asset: eyepatchAsset,
    section: 'headwear',
    keywords: ['parche', 'ojo', 'eyepatch', 'pirata', 'laby']
  },
  {
    id: 'pumpkin-head',
    asset: pumpkinHeadAsset,
    section: 'headwear',
    keywords: ['calabaza', 'halloween', 'pumpkin', 'laby']
  },
  {
    id: 'gas-mask',
    asset: gasMaskAsset,
    section: 'headwear',
    keywords: ['mascara', 'gas', 'gas mask', 'filtro', 'laby']
  },
  {
    id: 'hoodie',
    asset: hoodieAsset,
    section: 'top',
    keywords: ['sudadera', 'capucha', 'hoodie', 'cuerpo', 'body', 'ropa', 'clothes', 'laby']
  },
  {
    id: 'scarf',
    asset: scarfAsset,
    section: 'accessories',
    keywords: ['bufanda', 'invierno', 'scarf', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'necktie',
    asset: necktieAsset,
    section: 'top',
    keywords: ['corbata', 'camisa', 'traje', 'tie', 'shirt', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'backpack',
    asset: backpackAsset,
    section: 'accessories',
    previewView: 'back',
    keywords: ['mochila', 'espalda', 'backpack', 'bag', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'armor',
    asset: armorAsset,
    section: 'top',
    keywords: ['armadura', 'pechera', 'armor', 'chestplate', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'suit',
    asset: suitAsset,
    section: 'top',
    keywords: ['traje', 'pajarita', 'suit', 'tuxedo', 'formal', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'lab-coat',
    asset: labCoatAsset,
    section: 'top',
    keywords: ['bata', 'laboratorio', 'lab coat', 'cientifico', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'leather-jacket',
    asset: leatherJacketAsset,
    section: 'top',
    keywords: ['chaqueta', 'cuero', 'leather', 'jacket', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'striped-shirt',
    asset: stripedShirtAsset,
    section: 'top',
    keywords: ['camiseta', 'rayas', 'striped', 'shirt', 'marinero', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'sweater',
    asset: sweaterAsset,
    section: 'top',
    keywords: ['jersey', 'navidad', 'sweater', 'invierno', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'cape',
    asset: capeAsset,
    section: 'accessories',
    previewView: 'back',
    keywords: ['capa', 'heroe', 'cape', 'vampiro', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'wings',
    asset: wingsAsset,
    section: 'accessories',
    previewView: 'back',
    keywords: ['alas', 'angel', 'wings', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'overalls',
    asset: overallsAsset,
    section: 'top',
    keywords: ['peto', 'vaquero', 'overalls', 'granjero', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'jersey',
    asset: jerseyAsset,
    section: 'top',
    keywords: ['camiseta', 'deportiva', 'jersey', 'baloncesto', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'gloves',
    asset: glovesAsset,
    section: 'accessories',
    keywords: ['guantes', 'manos', 'brazos', 'gloves', 'hands', 'arms', 'laby']
  },
  {
    id: 'gauntlets',
    asset: gauntletsAsset,
    section: 'accessories',
    keywords: ['guanteletes', 'armadura', 'gauntlets', 'caballero', 'manos', 'laby']
  },
  {
    id: 'wristbands',
    asset: wristbandsAsset,
    section: 'accessories',
    keywords: ['munequeras', 'deporte', 'wristbands', 'brazos', 'laby']
  },
  {
    id: 'boots',
    asset: bootsAsset,
    section: 'shoes',
    keywords: ['botas', 'pies', 'piernas', 'boots', 'feet', 'legs', 'laby']
  },
  {
    id: 'sneakers',
    asset: sneakersAsset,
    section: 'shoes',
    keywords: ['zapatillas', 'deportivas', 'sneakers', 'pies', 'laby']
  },
  {
    id: 'pants',
    asset: pantsAsset,
    section: 'trousers',
    keywords: ['pantalon', 'vaquero', 'jeans', 'pants', 'piernas', 'laby']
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
