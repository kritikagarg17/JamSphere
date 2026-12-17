import { BadgeCheck, CircleCheck, CircleDashed } from 'lucide-react'
import type { Verification } from '../lib/api'
import { formatDate } from '../lib/format'
import { ICON } from './icons'

const LOOK: Record<Verification, { label: string; cls: string; Icon: typeof BadgeCheck }> = {
  unverified: { label: 'Unverified', cls: 'border-steel/40 bg-steel-soft text-ink', Icon: CircleDashed },
  'spot-checked': { label: 'Spot-checked', cls: 'border-leaf/40 bg-leaf-soft text-ink', Icon: CircleCheck },
  visited: { label: 'Visited', cls: 'border-leaf-deep/50 bg-leaf-soft text-leaf-deep', Icon: BadgeCheck },
}

type Props = {
  status: Verification | null | undefined
  lastVerified: string | null | undefined
  /** false shows the label only, for legends that explain the statuses. */
  withDate?: boolean
}

/**
 * Verification status. Spot-checked and visited places show their check date; unverified places show no date,
 * so they never look checked. Missing status reads as unverified.
 */
export function VerificationBadge({ status, lastVerified, withDate = true }: Props) {
  const s: Verification = status ?? 'unverified'
  const { label, cls, Icon } = LOOK[s]
  const date = formatDate(lastVerified)
  return (
    <span className={`inline-flex min-h-7 flex-wrap items-center gap-x-1.5 rounded-full border px-3 py-0.5 font-mono text-xs ${cls}`}>
      <Icon {...ICON} size={14} />
      <span className="whitespace-nowrap font-semibold uppercase tracking-wide">{label}</span>
      {withDate && s !== 'unverified' && (
        <span className="whitespace-nowrap">
          <span aria-hidden="true">· </span>
          {date ? `Checked ${date}` : 'date not recorded'}
        </span>
      )}
    </span>
  )
}
