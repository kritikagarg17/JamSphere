import { CloudOff } from 'lucide-react'
import { useEffect, useSyncExternalStore } from 'react'
import { api, reachability } from '../lib/api'
import { ICON } from './icons'

/** Shown while core-api is unreachable. Checks once on load; any API call can flip it either way. */
export function ApiBanner({ check = () => api.health() }: { check?: () => Promise<unknown> }) {
  const reachable = useSyncExternalStore(reachability.subscribe, reachability.get)
  useEffect(() => {
    check().catch(() => {})
  }, [check])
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
