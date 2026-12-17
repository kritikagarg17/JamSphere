import { CloudOff, Sunrise } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { api, reachability, waking } from '../lib/api'
import { ICON } from './icons'

export const WAKING_MESSAGE = 'The server is waking up on free hosting. This can take up to a minute.'

/**
 * Server state for the whole app. While a request is slow or being retried, a calm waking note
 * (leaf-soft, no motion beyond a short fade, none at all with reduced motion). If the server stays
 * away, the signal banner with Try again. Both are polite status regions, so screen readers hear them.
 */
export function ApiBanner({ check = () => api.health() }: { check?: () => Promise<unknown> }) {
  const reachable = useSyncExternalStore(reachability.subscribe, reachability.get)
  const isWaking = useSyncExternalStore(waking.subscribe, waking.get)
  if (isWaking)
    return (
      <div role="status" className="wake-in border-b border-leaf/15 bg-leaf-soft text-ink">
        <div className="mx-auto flex min-h-11 max-w-7xl items-center gap-3 px-4 py-2 text-sm">
          <Sunrise {...ICON} size={18} className="shrink-0 text-leaf-deep" />
          <p className="flex-1">{WAKING_MESSAGE}</p>
        </div>
      </div>
    )
  if (reachable) return null
  return (
    <div role="status" className="bg-signal text-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-sm">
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
