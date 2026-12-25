import type { WorldTime } from './world'
import day from '../assets/world/day.webp'
import sunrise from '../assets/world/sunrise.webp'
import sunset from '../assets/world/sunset.webp'
import night from '../assets/world/night.webp'

/** Picture that fills the home hero for each part of the day. */
const IMAGES: Record<WorldTime, string> = {
  morning: sunrise,
  afternoon: day,
  dusk: sunset,
  night
}

export function worldImageForTime(time: WorldTime): string {
  return IMAGES[time]
}
