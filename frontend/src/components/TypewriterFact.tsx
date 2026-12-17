import type { ReactNode } from 'react'

/** A small fact in IBM Plex Mono. null value means unknown and is said so, never guessed. */
export function TypewriterFact({ label, value }: { label: string; value: ReactNode | null | undefined }) {
  const unknown = value === null || value === undefined || value === ''
  return (
    <div className="flex flex-col gap-0.5 font-mono">
      <dt className="text-[0.7rem] uppercase tracking-[0.14em] text-sepia">{label}</dt>
      <dd className={unknown ? 'text-sm text-sepia italic' : 'text-sm text-ink'} data-unknown={unknown || undefined}>
        {unknown ? 'Not known yet' : value}
      </dd>
    </div>
  )
}

export function TypewriterFacts({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <dl className={`grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 ${className}`}>{children}</dl>
}
