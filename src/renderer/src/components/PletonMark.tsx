import { useId } from 'react'
import mark from '@shared/pleton-mark.json'

const gradients = {
  bg: { x1: 209.4, y1: 298.5, x2: 92, y2: 2 },
  aro: { x1: 247.5, y1: 209.9, x2: 50.5, y2: 167.1 },
  cupula: { x1: 241.8, y1: 94.2, x2: 132.6, y2: 85.7 },
  aleta: { x1: 205.4, y1: 188.3, x2: 217, y2: 196.8 }
} as const

export function PletonMark({ className }: { className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')

  return (
    <svg
      className={className ? `pleton-mark ${className}` : 'pleton-mark'}
      viewBox="0 0 312 298"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {Object.entries(gradients).map(([tone, gradient]) => (
          <linearGradient key={tone} id={`${uid}-${tone}`} gradientUnits="userSpaceOnUse" {...gradient}>
            <stop offset="0" style={{ stopColor: `var(--logo-${tone}-from)` }} />
            <stop offset="1" style={{ stopColor: `var(--logo-${tone}-to)` }} />
          </linearGradient>
        ))}
      </defs>
      {mark.map(({ tone, d }) => (
        <path key={tone} fill={`url(#${uid}-${tone})`} d={d} />
      ))}
    </svg>
  )
}
