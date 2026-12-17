import type { ReactNode } from 'react'

export type ChipTone = 'neutral' | 'leaf' | 'steel' | 'spark'

const tones: Record<ChipTone, string> = {
  neutral: 'border-sepia/30 bg-card text-ink',
  leaf: 'border-leaf/30 bg-leaf-soft text-leaf-deep',
  steel: 'border-steel/30 bg-steel-soft text-ink',
  // Spark is a highlight fill and always carries ink text.
  spark: 'border-ink/15 bg-spark text-ink',
}

type Props = {
  children: ReactNode
  tone?: ChipTone
  icon?: ReactNode
  /** When given, the chip is a toggle button with aria-pressed. */
  selected?: boolean
  onToggle?: () => void
}

export function Chip({ children, tone = 'neutral', icon, selected, onToggle }: Props) {
  const cls = 'inline-flex items-center gap-1.5 rounded-full border px-3 text-sm font-medium'
  if (onToggle) {
    const state = selected ? 'border-leaf-deep bg-leaf-deep text-white' : `${tones[tone]} hover:border-leaf`
    return (
      <button type="button" aria-pressed={!!selected} onClick={onToggle} className={`${cls} min-h-11 min-w-11 justify-center ${state}`}>
        {icon}
        {children}
      </button>
    )
  }
  return (
    <span className={`${cls} min-h-7 py-0.5 ${tones[tone]}`}>
      {icon}
      {children}
    </span>
  )
}
