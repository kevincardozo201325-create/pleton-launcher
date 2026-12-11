import logoMark from '../assets/pleton-mark.svg'

export function PletonMark({ className }: { className?: string }) {
  return <img className={className} src={logoMark} alt="" aria-hidden="true" draggable={false} />
}
