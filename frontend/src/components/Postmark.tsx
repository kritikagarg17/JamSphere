import { useId } from 'react'
import type { Verification } from '../lib/api'
import { formatDate } from '../lib/format'

type Common = {
  size?: number
  /** Wavy cancellation lines to the right, like a franked postcard. */
  cancel?: boolean
  tilt?: number
  className?: string
}

/** Brand mark, or, with a date and status, the Last verified badge. Ink is always signal. */
export type PostmarkProps = Common &
  ({ lastVerified?: undefined; status?: undefined } | { lastVerified: string | null; status: Verification | null })

const STATUS_TEXT: Record<Verification, string> = {
  unverified: 'UNVERIFIED',
  'spot-checked': 'SPOT-CHECKED',
  visited: 'VISITED IN PERSON',
}

export function Postmark({ size = 132, cancel = false, tilt = -8, className = '', ...badge }: PostmarkProps) {
  const id = useId().replace(/:/g, '')
  const isBadge = 'status' in badge && badge.status !== undefined
  const status: Verification = (isBadge && badge.status) || 'unverified'
  const checked = isBadge && status !== 'unverified'
  // Unverified places never show a date, so they cannot read as checked.
  const date = checked ? formatDate(badge.lastVerified) : null

  const top = isBadge ? (checked ? 'LAST CHECKED' : 'NOT YET CHECKED') : 'JAMSHEDPUR'
  const bottom = isBadge ? STATUS_TEXT[status] : 'JHARKHAND'
  const [day, year] = date ? [date.split(' ').slice(0, 2).join(' ').toUpperCase(), date.split(' ')[2]] : ['DATE', 'UNKNOWN']
  const label = !isBadge
    ? 'JamSphere postmark: Jamshedpur, Jharkhand'
    : checked
      ? `Last checked ${date ?? 'date not recorded'}, ${status}`
      : 'Not yet checked, unverified'

  const width = cancel ? 320 : 200
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${width} 200`}
      width={(size * width) / 200}
      height={size}
      className={`shrink-0 text-signal ${className}`}
      style={{ transform: `rotate(${tilt}deg)` }}
    >
      <defs>
        <path id={`${id}-top`} d="M 26 100 A 74 74 0 0 1 174 100" />
        <path id={`${id}-bottom`} d="M 14 100 A 86 86 0 0 0 186 100" />
      </defs>
      <g fill="none" stroke="currentColor">
        <circle cx="100" cy="100" r="94" strokeWidth="3.5" />
        <circle cx="100" cy="100" r="89" strokeWidth="1" />
        <circle cx="100" cy="100" r="60" strokeWidth="1.5" />
        {cancel &&
          [62, 84, 106, 128].map((y) => (
            <path key={y} strokeWidth="3" strokeLinecap="round" d={`M 186 ${y} q 16 -9 32 0 t 32 0 t 32 0 t 32 0`} />
          ))}
      </g>
      <g fill="currentColor" fontFamily="'IBM Plex Mono', monospace" fontWeight="500">
        <text fontSize={top.length > 13 ? 14 : top.length > 11 ? 15 : 17} letterSpacing="3">
          <textPath href={`#${id}-top`} startOffset="50%" textAnchor="middle">
            {top}
          </textPath>
        </text>
        <text fontSize={bottom.length > 12 ? 13 : 15} letterSpacing="3">
          <textPath href={`#${id}-bottom`} startOffset="50%" textAnchor="middle">
            {bottom}
          </textPath>
        </text>
        <circle cx="21" cy="100" r="3" />
        <circle cx="179" cy="100" r="3" />
        {isBadge && !checked ? (
          <line x1="70" y1="104" x2="130" y2="104" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 4" />
        ) : isBadge ? (
          <>
            <text x="100" y="96" textAnchor="middle" fontSize="20" letterSpacing="1">
              {day}
            </text>
            <text x="100" y="122" textAnchor="middle" fontSize="20" letterSpacing="2">
              {year}
            </text>
          </>
        ) : (
          <>
            <text x="100" y="94" textAnchor="middle" fontSize="15" letterSpacing="2">
              STEEL CITY
            </text>
            <line x1="62" y1="104" x2="138" y2="104" stroke="currentColor" strokeWidth="1.25" />
            <text x="100" y="124" textAnchor="middle" fontSize="15" letterSpacing="2">
              831 001
            </text>
          </>
        )}
      </g>
    </svg>
  )
}
