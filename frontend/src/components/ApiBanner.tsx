import { CloudOff, Sunrise } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { api, reachability, waking } from '../lib/api'
import { useOnline } from '../lib/online'
import { ICON } from './icons'

export const WAKING_MESSAGE = 'The server is waking up on free hosting. This can take a minute or two.'

/**
 * Floats over the page bottom (above the phone tab bar), so showing or hiding it never moves the page, and it
 * never covers the header or navigation.
 */
const FLOAT = 'fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-xl rounded-2xl shadow-lift md:bottom-4 print:hidden'

/**
 * Server state for the whole app. While a request is slow or being retried, a calm waking note
 * (leaf-soft, no motion beyond a short fade, none at all with reduced motion). If the server stays
 * away, the signal banner with Try again. Both are polite status regions, so screen readers hear them.
 */
export function ApiBanner({ check = () => api.health() }: { check?: () => Promise<unknown> }) {
  const reachable = useSyncExternalStore(reachability.subscribe, reachability.get)
  const isWaking = useSyncExternalStore(waking.subscribe, waking.get)
  const online = useOnline()
  // Offline, the slim offline strip says it all: the server is not asleep, the visitor has no connection.
  if (!online) return null
  if (isWaking)
    return (
      <div role="status" className={`wake-in border border-leaf/25 bg-leaf-soft text-ink ${FLOAT}`}>
        <div className="flex min-h-11 items-center gap-3 px-4 py-2 text-sm">
          <Sunrise {...ICON} size={18} className="shrink-0 text-leaf-deep" />
          <p className="flex-1">{WAKING_MESSAGE}</p>
        </div>
      </div>
    )
  if (reachable) return null
  return (
    <div role="status" className={`bg-signal text-white ${FLOAT}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-sm">
        <CloudOff {...ICON} size={18} />
        <p className="flex-1">The JamSphere server is not answering. Places and plans will load once it is back.</p>
        <button
          type="button"
          onClick={() => check().catch(() => {})}
          className="min-h-11 rounded-full px-3 font-semibold underline underline-offset-4 hover:bg-white/10"
        >
          Try again
        </button>
      </div>
    </div>
  )
}
