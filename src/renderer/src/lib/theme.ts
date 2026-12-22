import type { BuiltinFontId, ThemeId } from '@shared/types'

export const FONT_OPTIONS: Array<{ id: BuiltinFontId; label: string }> = [
  { id: 'pleton', label: 'PLETON' },
  { id: 'inter', label: 'Inter' },
  { id: 'segoe', label: 'Segoe UI' },
  { id: 'mono', label: 'Mono' },
  { id: 'space-grotesk', label: 'Space Grotesk' },
  { id: 'manrope', label: 'Manrope' },
  { id: 'outfit', label: 'Outfit' },
  { id: 'jetbrains-mono', label: 'JetBrains Mono' },
  { id: 'roboto-slab', label: 'Roboto Slab' }
]

export interface ThemeOption {
  id: ThemeId
  nameKey: string
  descriptionKey: string
  colors: [string, string, string]
}

export const THEME_OPTIONS: ThemeOption[] = [
  { id: 'aurora', nameKey: 'settings.themeAurora', descriptionKey: 'settings.themeDescAurora', colors: ['#0f1a15', '#68df56', '#8eea78'] },
  { id: 'nether', nameKey: 'settings.themeNether', descriptionKey: 'settings.themeDescNether', colors: ['#19120f', '#e4b57c', '#e5a06f'] },
  { id: 'sculk', nameKey: 'settings.themeSculk', descriptionKey: 'settings.themeDescSculk', colors: ['#0e181c', '#75c5db', '#71cbb9'] },
  { id: 'end', nameKey: 'settings.themeEnd', descriptionKey: 'settings.themeDescEnd', colors: ['#171420', '#bba9df', '#91a5d5'] },
  { id: 'monochrome', nameKey: 'settings.themeMonochrome', descriptionKey: 'settings.themeDescMonochrome', colors: ['#111111', '#f2f1ed', '#a8aaa9'] },
  { id: 'redstone', nameKey: 'settings.themeRedstone', descriptionKey: 'settings.themeDescRedstone', colors: ['#150d0d', '#f2bd88', '#d2665c'] },
  { id: 'copper', nameKey: 'settings.themeCopper', descriptionKey: 'settings.themeDescCopper', colors: ['#17110b', '#e2964b', '#bd7135'] }
]
