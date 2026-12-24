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
import pirateHatAsset from '../assets/skins/cosmetics/pirate-hat.png'
import topHatAsset from '../assets/skins/cosmetics/top-hat.png'
import wizardHatAsset from '../assets/skins/cosmetics/wizard-hat.png'
import flowerCrownAsset from '../assets/skins/cosmetics/flower-crown.png'
import headphonesAsset from '../assets/skins/cosmetics/headphones.png'
import haloAsset from '../assets/skins/cosmetics/halo.png'
import bunnyEarsAsset from '../assets/skins/cosmetics/bunny-ears.png'
import vikingHelmetAsset from '../assets/skins/cosmetics/viking-helmet.png'
import eyepatchAsset from '../assets/skins/cosmetics/eyepatch.png'
import beanieAsset from '../assets/skins/cosmetics/beanie.png'
import cowboyHatAsset from '../assets/skins/cosmetics/cowboy-hat.png'
import devilHornsAsset from '../assets/skins/cosmetics/devil-horns.png'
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
    keywords: ['sombrero', 'paja', 'straw', 'hat', 'granjero', 'verano', 'laby']
  },
  {
    id: 'pirate-hat',
    asset: pirateHatAsset,
    category: 'head',
    keywords: ['sombrero', 'pirata', 'hat', 'pirate', 'tricornio', 'calavera', 'laby']
  },
  {
    id: 'top-hat',
    asset: topHatAsset,
    category: 'head',
    keywords: ['sombrero', 'copa', 'top hat', 'magia', 'elegante', 'laby']
  },
  {
    id: 'wizard-hat',
    asset: wizardHatAsset,
    category: 'head',
    keywords: ['sombrero', 'mago', 'wizard', 'brujo', 'magia', 'laby']
  },
  {
    id: 'flower-crown',
    asset: flowerCrownAsset,
    category: 'head',
    keywords: ['corona', 'flores', 'flower crown', 'primavera', 'laby']
  },
  {
    id: 'headphones',
    asset: headphonesAsset,
    category: 'head',
    keywords: ['auriculares', 'cascos', 'headphones', 'musica', 'laby']
  },
  {
    id: 'halo',
    asset: haloAsset,
    category: 'head',
    keywords: ['aureola', 'halo', 'angel', 'laby']
  },
  {
    id: 'bunny-ears',
    asset: bunnyEarsAsset,
    category: 'head',
    keywords: ['orejas', 'conejo', 'bunny', 'ears', 'laby']
  },
  {
    id: 'viking-helmet',
    asset: vikingHelmetAsset,
    category: 'head',
    keywords: ['casco', 'vikingo', 'helmet', 'viking', 'guerrero', 'laby']
  },
  {
    id: 'eyepatch',
    asset: eyepatchAsset,
    category: 'head',
    keywords: ['parche', 'ojo', 'eyepatch', 'pirata', 'laby']
  },
  {
    id: 'beanie',
    asset: beanieAsset,
    category: 'head',
    keywords: ['gorro', 'invierno', 'beanie', 'lana', 'laby']
  },
  {
    id: 'cowboy-hat',
    asset: cowboyHatAsset,
    category: 'head',
    keywords: ['sombrero', 'vaquero', 'cowboy', 'oeste', 'hat', 'laby']
  },
  {
    id: 'devil-horns',
    asset: devilHornsAsset,
    category: 'head',
    keywords: ['cuernos', 'diablo', 'horns', 'devil', 'laby']
  },
  {
    id: 'pumpkin-head',
    asset: pumpkinHeadAsset,
    category: 'head',
    keywords: ['calabaza', 'halloween', 'pumpkin', 'laby']
  },
  {
    id: 'gas-mask',
    asset: gasMaskAsset,
    category: 'head',
    keywords: ['mascara', 'gas', 'gas mask', 'filtro', 'laby']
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
    id: 'suit',
    asset: suitAsset,
    category: 'body',
    keywords: ['traje', 'pajarita', 'suit', 'tuxedo', 'formal', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'lab-coat',
    asset: labCoatAsset,
    category: 'body',
    keywords: ['bata', 'laboratorio', 'lab coat', 'cientifico', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'leather-jacket',
    asset: leatherJacketAsset,
    category: 'body',
    keywords: ['chaqueta', 'cuero', 'leather', 'jacket', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'striped-shirt',
    asset: stripedShirtAsset,
    category: 'body',
    keywords: ['camiseta', 'rayas', 'striped', 'shirt', 'marinero', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'sweater',
    asset: sweaterAsset,
    category: 'body',
    keywords: ['jersey', 'navidad', 'sweater', 'invierno', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'cape',
    asset: capeAsset,
    category: 'body',
    previewView: 'back',
    keywords: ['capa', 'heroe', 'cape', 'vampiro', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'wings',
    asset: wingsAsset,
    category: 'body',
    previewView: 'back',
    keywords: ['alas', 'angel', 'wings', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'overalls',
    asset: overallsAsset,
    category: 'body',
    keywords: ['peto', 'vaquero', 'overalls', 'granjero', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'jersey',
    asset: jerseyAsset,
    category: 'body',
    keywords: ['camiseta', 'deportiva', 'jersey', 'baloncesto', 'cuerpo', 'body', 'laby']
  },
  {
    id: 'gloves',
    asset: glovesAsset,
    category: 'hands',
    keywords: ['guantes', 'manos', 'brazos', 'gloves', 'hands', 'arms', 'laby']
  },
  {
    id: 'gauntlets',
    asset: gauntletsAsset,
    category: 'hands',
    keywords: ['guanteletes', 'armadura', 'gauntlets', 'caballero', 'manos', 'laby']
  },
  {
    id: 'wristbands',
    asset: wristbandsAsset,
    category: 'hands',
    keywords: ['munequeras', 'deporte', 'wristbands', 'brazos', 'laby']
  },
  {
    id: 'boots',
    asset: bootsAsset,
    category: 'legs',
    keywords: ['botas', 'pies', 'piernas', 'boots', 'feet', 'legs', 'laby']
  },
  {
    id: 'sneakers',
    asset: sneakersAsset,
    category: 'legs',
    keywords: ['zapatillas', 'deportivas', 'sneakers', 'pies', 'laby']
  },
  {
    id: 'pants',
    asset: pantsAsset,
    category: 'legs',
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
