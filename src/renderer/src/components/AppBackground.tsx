import { useEffect, useState } from 'react'
import { useApp } from '../store/app'
import { ShaderBackground } from './ui/dithering-bugs'

type Rgb = [number, number, number]

/** Reads a `#rrggbb` token of the active theme. */
function token(name: string): Rgb {
  const hex = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as Rgb
}

const mix = (from: Rgb, to: Rgb, amount: number) =>
  from.map((channel, index) => channel + (to[index] - channel) * amount) as Rgb

/** The dark surfaces of the theme, warming up to a deep shade of its accent. */
function themeColors(): Rgb[] {
  const bg = token('--bg')
  const accent = token('--accent')
  return [bg, mix(bg, accent, 0.07), mix(bg, accent, 0.2), mix(bg, accent, 0.42)]
}

/** The animated ground of the app. It holds still while a game is open, so the GPU stays free for it. */
export function AppBackground() {
  const animations = useApp((state) => state.settings?.animations !== false)
  const playing = useApp((state) => state.game.running)
  const theme = useApp((state) => state.settings?.theme)
  const [colors, setColors] = useState(themeColors)
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  // App writes the theme on the root element in its own effect, which runs after this one.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setColors(themeColors()))
    return () => cancelAnimationFrame(frame)
  }, [theme])

  return (
    <div className="app-background" aria-hidden="true">
      <ShaderBackground paused={!animations || playing || reduced} colors={colors} />
    </div>
  )
}
