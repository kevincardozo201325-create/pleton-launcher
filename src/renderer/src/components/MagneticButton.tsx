import type { ButtonHTMLAttributes, PointerEvent } from 'react'

export function MagneticButton({ children, className = '', onPointerMove, onPointerLeave, onBlur, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const reset = (button: HTMLButtonElement) => {
    button.classList.remove('is-attracting')
    button.style.removeProperty('--mag-x')
    button.style.removeProperty('--mag-y')
  }
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    onPointerMove?.(event)
    if (event.pointerType !== 'mouse' || props.disabled || document.documentElement.dataset.animations === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const button = event.currentTarget
    const rect = button.getBoundingClientRect()
    const translation = getComputedStyle(button).translate.split(' ').map((part) => parseFloat(part) || 0)
    const centerX = rect.left + rect.width / 2 - (translation[0] || 0)
    const centerY = rect.top + rect.height / 2 - (translation[1] || 0)
    const clamp = (value: number) => Math.max(-1, Math.min(1, value))
    button.classList.add('is-attracting')
    button.style.setProperty('--mag-x', `${clamp((event.clientX - centerX) / (rect.width / 2)) * 7}px`)
    button.style.setProperty('--mag-y', `${clamp((event.clientY - centerY) / (rect.height / 2)) * 5}px`)
  }
  return <button {...props} className={`magnetic-button ${className}`} onPointerMove={move}
    onPointerLeave={(event) => { reset(event.currentTarget); onPointerLeave?.(event) }}
    onBlur={(event) => { reset(event.currentTarget); onBlur?.(event) }}>
    <span className="magnetic-content">{children}</span>
  </button>
}
