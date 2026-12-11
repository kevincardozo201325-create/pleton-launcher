import type { ThemeId } from '@shared/types'

export interface ThemeOption {
  id: ThemeId
  nameKey: string
  descriptionKey: string
  gradient: string
}

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'aurora',
    nameKey: 'settings.themeAurora',
    descriptionKey: 'settings.themeDescAurora',
    gradient: 'linear-gradient(90deg, #10191c 0 30%, #77cdb0 30% 65%, #83b7d0 65% 100%)'
  },
  {
    id: 'nether',
    nameKey: 'settings.themeNether',
    descriptionKey: 'settings.themeDescNether',
    gradient: 'linear-gradient(90deg, #19120f 0 30%, #e5a06f 30% 65%, #d5b66e 65% 100%)'
  },
  {
    id: 'sculk',
    nameKey: 'settings.themeSculk',
    descriptionKey: 'settings.themeDescSculk',
    gradient: 'linear-gradient(90deg, #0e181c 0 30%, #71cbb9 30% 65%, #829ed5 65% 100%)'
  },
  {
    id: 'end',
    nameKey: 'settings.themeEnd',
    descriptionKey: 'settings.themeDescEnd',
    gradient: 'linear-gradient(90deg, #171420 0 30%, #bba9df 30% 65%, #91a5d5 65% 100%)'
  },
  {
    id: 'monochrome',
    nameKey: 'settings.themeMonochrome',
    descriptionKey: 'settings.themeDescMonochrome',
    gradient: 'linear-gradient(90deg, #111111 0 30%, #f2f1ed 30% 65%, #a8aaa9 65% 100%)'
  },
  {
    id: 'redstone',
    nameKey: 'settings.themeRedstone',
    descriptionKey: 'settings.themeDescRedstone',
    gradient: 'linear-gradient(90deg, #150d0d 0 30%, #d2665c 30% 65%, #8f423d 65% 100%)'
  },
  {
    id: 'copper',
    nameKey: 'settings.themeCopper',
    descriptionKey: 'settings.themeDescCopper',
    gradient: 'linear-gradient(90deg, #17110b 0 30%, #e2964b 30% 65%, #bd7135 65% 100%)'
  }
]
