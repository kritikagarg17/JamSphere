import { BadgeCheck, CircleCheck, CircleDashed } from 'lucide-react'
import type { Verification } from '../lib/api'
import { formatDate } from '../lib/format'
import { ICON } from './icons'

const LOOK: Record<Verification, { label: string; cls: string; Icon: typeof BadgeCheck }> = {
  unverified: { label: 'Unverified', cls: 'border-steel/40 bg-steel-soft text-ink', Icon: CircleDashed },
  'spot-checked': { label: 'Spot-checked', cls: 'border-leaf/40 bg-leaf-soft text-ink', Icon: CircleCheck },
  visited: { label: 'Visited', cls: 'border-leaf-deep/50 bg-leaf-soft text-leaf-deep', Icon: BadgeCheck },
}

type Props = { status: Verification | null | undefined; lastVerified: string | null | undefined }

/** Verification status always shown together with the last_verified date. Missing status reads as unverified. */
export function VerificationBadge({ status, lastVerified }: Props) {
  const s: Verification = status ?? 'unverified'
  const { label, cls, Icon } = LOOK[s]
  const date = formatDate(lastVerified)
  return (
    <span className={`inline-flex min-h-7 items-center gap-1.5 rounded-full border px-3 py-0.5 font-mono text-xs ${cls}`}>
      <Icon {...ICON} size={14} />
      <span className="font-semibold uppercase tracking-wide">{label}</span>
      <span aria-hidden="true">·</span>
      <span>{date ? `checked ${date}` : 'date not recorded'}</span>
    </span>
  )
}
