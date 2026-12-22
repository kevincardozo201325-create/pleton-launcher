export function ThemeSwatch({ colors }: { colors: [string, string, string] }) {
  return <span className="theme-swatch" aria-hidden="true">{colors.map((color) => <i key={color} style={{ backgroundColor: color }} />)}</span>
}
