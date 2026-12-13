const LADDER_RUNGS = Array.from({ length: 13 }, (_, index) => index)

const DUST_MOTES = [
  { x: 604, y: 86, delay: '0s' },
  { x: 748, y: 58, delay: '1.1s' },
  { x: 812, y: 126, delay: '2.3s' },
  { x: 914, y: 92, delay: '0.6s' },
  { x: 1056, y: 132, delay: '1.8s' }
]

function Ore({
  x,
  y,
  color,
  highlight
}: {
  x: number
  y: number
  color: string
  highlight: string
}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width="40" height="32" fill="#23352d" stroke="#09130f" strokeWidth="2" />
      <rect x="5" y="6" width="7" height="6" fill={color} />
      <rect x="18" y="16" width="9" height="5" fill={color} />
      <rect x="28" y="7" width="5" height="5" fill={highlight} />
      <rect x="12" y="25" width="5" height="3" fill={color} opacity="0.75" />
    </g>
  )
}

export function KrillionBackdrop() {
  return (
    <div className="krillion-scene" aria-hidden="true">
      <svg
        className="krillion-scene-art"
        viewBox="0 0 1200 180"
        preserveAspectRatio="xMaxYMid slice"
        shapeRendering="crispEdges"
      >
        <defs>
          <linearGradient id="krillion-cave" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#06100d" />
            <stop offset="0.58" stopColor="#0a1713" />
            <stop offset="1" stopColor="#102019" />
          </linearGradient>
          <linearGradient id="krillion-shaft-light" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#c9f6aa" stopOpacity="0.18" />
            <stop offset="0.65" stopColor="#6aad72" stopOpacity="0.05" />
            <stop offset="1" stopColor="#6aad72" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="krillion-lantern-glow">
            <stop offset="0" stopColor="#ffd27a" stopOpacity="0.48" />
            <stop offset="0.5" stopColor="#ffb84d" stopOpacity="0.16" />
            <stop offset="1" stopColor="#ffb84d" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="krillion-diamond-glow">
            <stop offset="0" stopColor="#74efe4" stopOpacity="0.3" />
            <stop offset="1" stopColor="#74efe4" stopOpacity="0" />
          </radialGradient>
          <pattern id="krillion-stone" width="48" height="40" patternUnits="userSpaceOnUse">
            <rect width="48" height="40" fill="#1a2a24" />
            <path d="M0 1H48M1 0V40" stroke="#091310" strokeWidth="2" />
            <rect x="7" y="7" width="14" height="3" fill="#24372f" />
            <rect x="29" y="26" width="10" height="3" fill="#14231d" />
          </pattern>
          <clipPath id="krillion-ladder-clip">
            <rect x="640" y="20" width="100" height="160" />
          </clipPath>
        </defs>

        <rect width="1200" height="180" fill="url(#krillion-cave)" />
        <rect width="1200" height="180" fill="url(#krillion-stone)" opacity="0.72" />
        <path d="M0 0h430l-28 30 24 40-40 30 42 38-46 42H0z" fill="#07110e" opacity="0.82" />
        <path d="M606 0h168v18h14v30h-12v28h14v30h-16v26h12v24h-14v24H610v-20h-14v-28h12v-28h-14V78h12V50h-10V24h10z" fill="#06100d" />
        <rect x="620" y="0" width="140" height="180" fill="url(#krillion-shaft-light)" className="krillion-shaft-light" />

        <g fill="#23352d" stroke="#09130f" strokeWidth="2">
          <rect x="588" y="0" width="22" height="26" />
          <rect x="580" y="26" width="28" height="24" />
          <rect x="586" y="50" width="22" height="30" />
          <rect x="576" y="80" width="30" height="26" />
          <rect x="584" y="106" width="24" height="30" />
          <rect x="574" y="136" width="32" height="24" />
          <rect x="586" y="160" width="22" height="20" />
          <rect x="770" y="0" width="24" height="26" />
          <rect x="766" y="26" width="30" height="24" />
          <rect x="772" y="50" width="24" height="30" />
          <rect x="768" y="80" width="30" height="26" />
          <rect x="774" y="106" width="24" height="30" />
          <rect x="764" y="136" width="32" height="24" />
          <rect x="772" y="160" width="24" height="20" />
        </g>

        <g fill="#4b3421">
          <rect x="586" y="8" width="218" height="12" />
          <rect x="586" y="8" width="218" height="3" fill="#6b4b2e" />
          <rect x="596" y="20" width="12" height="160" />
          <rect x="782" y="20" width="12" height="160" />
          <rect x="596" y="20" width="3" height="160" fill="#6b4b2e" />
          <rect x="782" y="20" width="3" height="160" fill="#6b4b2e" />
          <path d="M608 20l22 24M774 20l-22 24" stroke="#372619" strokeWidth="6" />
        </g>

        <g fill="#6b4a2d">
          <rect x="648" y="20" width="7" height="160" />
          <rect x="724" y="20" width="7" height="160" />
          <rect x="648" y="20" width="2" height="160" fill="#8b6139" />
          <rect x="724" y="20" width="2" height="160" fill="#8b6139" />
        </g>
        <g clipPath="url(#krillion-ladder-clip)">
          <g className="krillion-ladder">
            {LADDER_RUNGS.map((rung) => (
              <g key={rung}>
                <rect x="656" y={rung * 18 - 20} width="68" height="5" fill="#8b6139" />
                <rect x="656" y={rung * 18 - 20} width="68" height="1" fill="#aa7a4b" />
              </g>
            ))}
          </g>
        </g>

        <g transform="translate(548 16)">
          <rect x="0" y="0" width="58" height="4" fill="#4b3421" />
          <rect x="53" y="4" width="3" height="16" fill="#372619" />
          <circle cx="55" cy="38" r="60" fill="url(#krillion-lantern-glow)" className="krillion-lantern-glow" />
          <rect x="44" y="20" width="22" height="4" fill="#4b3421" />
          <rect x="46" y="24" width="18" height="20" fill="#2a2117" stroke="#120d08" strokeWidth="2" />
          <rect x="49" y="27" width="12" height="13" fill="#ffd274" />
          <rect x="51" y="29" width="8" height="9" fill="#fff0ae" />
          <rect x="44" y="44" width="22" height="4" fill="#4b3421" />
        </g>

        <g transform="translate(650 28) scale(4)">
          <g className="krillion-miner">
            <rect x="6" y="0" width="8" height="8" fill="#3a2718" />
            <rect x="6" y="0" width="8" height="1" fill="#573a22" />
            <rect x="6" y="2" width="3" height="6" fill="#b68563" />
            <rect x="6" y="2" width="3" height="1" fill="#d0a07a" />
            <rect x="7" y="4" width="1" height="1" fill="#22333e" />
            <rect x="7" y="6" width="2" height="1" fill="#714838" />
            <rect x="6" y="5" width="1" height="1" fill="#9b6c51" />
            <rect x="9" y="2" width="5" height="2" fill="#3a2718" />
            <rect x="12" y="4" width="2" height="4" fill="#2e1e13" />
            <rect x="9" y="8" width="2" height="1" fill="#a97758" />
            <rect x="5" y="9" width="10" height="10" fill="#2b8f9c" />
            <rect x="5" y="9" width="2" height="9" fill="#237b86" />
            <rect x="13" y="9" width="2" height="9" fill="#36a3af" />
            <rect x="11" y="10" width="2" height="7" fill="#42b2bb" />
            <rect x="5" y="18" width="10" height="1" fill="#1c2526" />
            <rect x="5" y="19" width="4" height="8" fill="#3b3f8c" />
            <rect x="11" y="19" width="4" height="8" fill="#34377e" />
            <rect x="5" y="19" width="1" height="8" fill="#2d3072" />
            <rect x="14" y="19" width="1" height="8" fill="#2c2e66" />
            <rect x="4" y="27" width="5" height="1" fill="#313033" />
            <rect x="11" y="27" width="5" height="1" fill="#29282b" />
            <rect x="1" y="3" width="3" height="4" fill="#b68563" />
            <rect x="1" y="7" width="2" height="2" fill="#9b6c51" />
            <rect x="1" y="9" width="4" height="4" fill="#237b86" />
            <rect x="16" y="3" width="3" height="4" fill="#c08f6b" />
            <rect x="17" y="7" width="2" height="2" fill="#a97758" />
            <rect x="15" y="9" width="4" height="4" fill="#2b8f9c" />
            <rect x="9" y="9" width="2" height="5" fill="#2b7f8a" opacity="0.7" />
            <rect x="13" y="10" width="1" height="6" fill="#52bcc4" opacity="0.6" />
          </g>
        </g>

        <circle cx="860" cy="128" r="70" fill="url(#krillion-diamond-glow)" />
        <Ore x={838} y={108} color="#69d8d0" highlight="#b6fff4" />
        <Ore x={1014} y={38} color="#e3bd58" highlight="#ffe38f" />
        <Ore x={1088} y={116} color="#d55c55" highlight="#ff9a87" />
        <Ore x={1144} y={58} color="#63c98c" highlight="#a4f6b6" />

        <g fill="#07100d">
          <path d="M1000 180v-20h34v-12h44v10h50v22z" />
          <path d="M0 180v-16h42v-12h34v10h24v18z" opacity="0.8" />
        </g>
        <g fill="#b9d4a1" opacity="0.55">
          {DUST_MOTES.map((mote) => (
            <rect
              key={`${mote.x}-${mote.y}`}
              className="krillion-mote"
              x={mote.x}
              y={mote.y}
              width="2"
              height="2"
              style={{ animationDelay: mote.delay }}
            />
          ))}
        </g>
      </svg>
      <div className="krillion-scene-fade" />
    </div>
  )
}
