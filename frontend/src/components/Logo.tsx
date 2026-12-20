import { Link } from 'react-router'

/** Small brand mark: the emblem (public/logo-emblem.svg), then the wordmark. */
export function Logo() {
  return (
    <Link to="/" className="flex min-h-11 items-center gap-2 rounded-full pr-2" aria-label="JamSphere home">
      {/* Explicit size: no layout shift. Not lazy: it is above the fold. alt="" because the wordmark beside it names the link. */}
      <img src="/logo-emblem.svg" width="32" height="32" alt="" className="h-8 w-8 shrink-0" />
      <span className="font-display text-xl font-extrabold tracking-[-0.03em] text-leaf-deep">JamSphere</span>
    </Link>
  )
}
