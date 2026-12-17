import { Link } from 'react-router'

/** Small brand mark: the postmark rings around a steel works skyline, then the wordmark. */
export function Logo() {
  return (
    <Link to="/" className="flex min-h-11 items-center gap-2 rounded-full pr-2" aria-label="JamSphere home">
      <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" className="text-signal">
        <circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="2 2" />
        <path d="M9 19h14M11 19v-5h2v5M15 19v-8h2v8M19 19v-4h2v4" fill="none" stroke="#231F1A" strokeWidth="1.5" />
      </svg>
      <span className="font-display text-xl font-extrabold tracking-[-0.03em] text-leaf-deep">JamSphere</span>
    </Link>
  )
}
