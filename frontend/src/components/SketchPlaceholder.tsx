export type SketchVariant = 'steelworks' | 'roundabout' | 'dalma'

const TITLES: Record<SketchVariant, string> = {
  steelworks: 'Pen sketch of the steel works skyline with chimneys and the Dalma hills behind',
  roundabout: 'Pen sketch of a tree-lined roundabout with a garden island',
  dalma: 'Pen sketch of the Dalma ridge above Dimna Lake',
}

/** Scribbled tree: a loose loop on a short trunk. */
function Tree({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <path
      d={`M ${x} ${y} v ${-6 * s} m ${-6 * s} ${-3 * s} c ${-3 * s} ${-8 * s} ${5 * s} ${-14 * s} ${9 * s} ${-9 * s} c ${4 * s} ${-6 * s} ${11 * s} ${1 * s} ${7 * s} ${7 * s} c ${2 * s} ${4 * s} ${-4 * s} ${7 * s} ${-8 * s} ${4 * s} c ${-3 * s} ${2 * s} ${-9 * s} ${1 * s} ${-8 * s} ${-2 * s} z`}
    />
  )
}

function Steelworks() {
  return (
    <>
      {/* Dalma hills behind */}
      <path strokeWidth="1" opacity="0.6" d="M 0 92 C 40 70 70 74 100 80 C 140 60 175 58 210 74 C 245 66 280 70 320 84" />
      {/* chimneys with bands */}
      {[
        [58, 34], [74, 26], [88, 40], [232, 30], [248, 44],
      ].map(([x, top]) => (
        <g key={x}>
          <path d={`M ${x} 118 L ${x + 1.5} ${top} h 6 L ${x + 9} 118`} />
          <path strokeWidth="1" d={`M ${x + 1} ${top + 10} h 7 M ${x + 1} ${top + 14} h 7`} />
        </g>
      ))}
      {/* smoke, still */}
      <path strokeWidth="1" opacity="0.7" d="M 77 24 c 4 -6 12 -4 14 -10 c 3 -6 12 -5 16 -9 M 235 28 c 5 -5 12 -3 15 -9 c 3 -4 10 -4 13 -8" />
      {/* blast furnace with stove domes and pipes */}
      <path d="M 120 118 V 70 l 8 -12 h 16 l 8 12 V 118" />
      <path strokeWidth="1" d="M 128 58 V 44 h 16 V 58 M 124 80 h 24 M 124 94 h 24 M 124 106 h 24" />
      {[160, 176, 192].map((x) => (
        <path key={x} d={`M ${x} 118 V 80 a 7 7 0 0 1 14 0 V 118`} />
      ))}
      <path strokeWidth="1.25" d="M 144 50 C 170 40 190 50 199 74 M 152 66 h 48" />
      {/* sheds with saw-tooth roofs */}
      <path d="M 0 118 V 96 l 10 -8 v 8 l 10 -8 v 8 l 10 -8 v 8 l 10 -8 v 8 l 10 -8 V 118" />
      <path d="M 262 118 V 92 l 12 -9 v 9 l 12 -9 v 9 l 12 -9 v 9 l 12 -9 V 118 H 320" />
      <path strokeWidth="1" opacity="0.7" d="M 4 104 h 44 M 4 110 h 44 M 266 100 h 46 M 266 106 h 46" />
      {/* ground and trees in front */}
      <path d="M 0 118 H 320" />
      <g strokeWidth="1.25">
        {[12, 34, 100, 214, 280, 302].map((x, i) => (
          <Tree key={x} x={x} y={140 - (i % 2) * 4} s={1.1} />
        ))}
      </g>
      <path strokeWidth="1" opacity="0.6" d="M 0 146 C 80 142 240 142 320 146 M 30 152 h 60 M 200 154 h 80" />
    </>
  )
}

function Roundabout() {
  return (
    <>
      {/* roads leaving the circle */}
      <path d="M 130 52 L 118 0 M 190 52 L 202 0 M 128 120 L 108 160 M 192 120 L 212 160 M 82 72 L 0 64 M 82 100 L 0 112 M 238 72 L 320 64 M 238 100 L 320 112" />
      <path strokeWidth="1" strokeDasharray="5 5" opacity="0.7" d="M 160 50 V 0 M 160 124 V 160 M 80 86 H 0 M 240 86 H 320" />
      {/* carriageway and island */}
      <ellipse cx="160" cy="86" rx="80" ry="38" />
      <ellipse cx="160" cy="86" rx="44" ry="19" />
      <ellipse cx="160" cy="86" rx="38" ry="15" strokeWidth="1" />
      {/* flower beds radiating from a fountain */}
      <ellipse cx="160" cy="86" rx="8" ry="4" />
      <path strokeWidth="1" d="M 152 86 H 124 M 168 86 H 196 M 160 82 L 150 72 M 160 82 L 170 72 M 156 90 L 142 99 M 164 90 L 178 99" />
      <path strokeWidth="0.9" opacity="0.7" d="M 132 80 l 6 4 M 186 80 l -6 4 M 134 94 l 6 -3 M 186 94 l -6 -3" />
      {/* cars as small rounded boxes */}
      <rect x="104" y="96" width="14" height="7" rx="3" />
      <rect x="198" y="64" width="14" height="7" rx="3" />
      {/* lamps */}
      <path strokeWidth="1.25" d="M 96 48 v -18 h 6 M 224 48 v -18 h -6" />
      {/* trees around */}
      <g strokeWidth="1.25">
        {[[30, 40], [56, 30], [262, 36], [290, 44], [40, 150], [70, 142], [250, 150], [282, 142]].map(([x, y]) => (
          <Tree key={`${x}-${y}`} x={x} y={y} s={1.15} />
        ))}
      </g>
    </>
  )
}

function Dalma() {
  return (
    <>
      {/* far and near ridges */}
      <path strokeWidth="1" opacity="0.6" d="M 0 70 C 30 56 50 60 72 48 C 96 34 118 38 140 30 C 166 22 190 34 214 42 C 244 52 276 50 320 62" />
      <path d="M 0 96 C 26 82 50 86 80 70 C 108 56 130 62 156 52 C 184 42 214 58 238 66 C 266 76 292 72 320 82" />
      {/* hatching on the near slope */}
      <path strokeWidth="0.9" opacity="0.6" d="M 92 72 l 6 10 M 104 66 l 7 12 M 116 62 l 7 12 M 168 52 l 6 12 M 180 50 l 7 13 M 192 52 l 6 12 M 222 62 l 6 11" />
      {/* tree line at the foot */}
      <g strokeWidth="1.1">
        {Array.from({ length: 13 }, (_, i) => (
          <Tree key={i} x={10 + i * 25} y={110 - (i % 3) * 3} s={0.85} />
        ))}
      </g>
      {/* lake shore and ripples */}
      <path d="M 0 114 C 60 110 110 118 170 114 C 230 110 280 116 320 112" />
      <path strokeWidth="1" opacity="0.7" d="M 30 126 h 40 M 110 132 h 56 M 200 126 h 46 M 60 142 h 70 M 180 148 h 60 M 260 138 h 40" />
      {/* a small boat */}
      <path d="M 214 136 h 22 l -4 5 h -14 z M 225 136 v -10 l 7 8" strokeWidth="1.25" />
    </>
  )
}

const DRAWINGS: Record<SketchVariant, () => React.JSX.Element> = {
  steelworks: Steelworks,
  roundabout: Roundabout,
  dalma: Dalma,
}

type Props = {
  variant: SketchVariant
  /** Give a label when the sketch carries meaning; without one it is decorative and hidden from screen readers. */
  label?: string
  className?: string
  /** contain (default) shows the whole drawing; cover fills the box and crops around the centre, like object-fit: cover. */
  fit?: 'contain' | 'cover'
}

/** Pen-and-ink sketch for empty and loading states. Sepia lines on whatever surface it sits on. */
export function SketchPlaceholder({ variant, label, className = '', fit = 'contain' }: Props) {
  const Drawing = DRAWINGS[variant]
  return (
    <svg
      viewBox="0 0 320 160"
      preserveAspectRatio={fit === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet'}
      className={`text-sepia ${className}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-sketch={variant}
    >
      {label && <title>{TITLES[variant]}</title>}
      <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke">
        <Drawing />
      </g>
    </svg>
  )
}
