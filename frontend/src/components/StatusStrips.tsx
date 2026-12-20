import { RefreshCw, WifiOff } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { OFFLINE_BANNER, useOnline } from '../lib/online'
import { applyUpdate, update } from '../lib/sw'
import { ICON } from './icons'

/** Slim strip over the page while the browser is offline (signal, as the brief asks for the offline banner). */
export function OfflineBanner() {
  const online = useOnline()
  return (
    <div role="status" className="print:hidden">
      {!online && (
        <p className="flex min-h-8 items-center justify-center gap-2 bg-signal px-4 py-1 text-center text-sm font-medium text-white">
          <WifiOff {...ICON} size={16} className="shrink-0" />
          {OFFLINE_BANNER}
        </p>
      )}
    </div>
  )
}

/** "New version ready, reload": shown when a new service worker waits. Nothing changes until it is pressed. */
export function UpdateNotice() {
  const ready = useSyncExternalStore(update.subscribe, update.get, () => false)
  return (
    <div role="status" className="print:hidden">
      {ready && (
        <div className="flex items-center justify-center gap-3 border-b border-leaf/20 bg-leaf-soft px-4 text-sm text-ink">
          <p>New version ready.</p>
          <button
            type="button"
            onClick={applyUpdate}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 font-semibold text-leaf-deep underline underline-offset-4 hover:bg-white/60"
          >
            <RefreshCw {...ICON} size={16} />
            Reload
          </button>
        </div>
      )}
    </div>
  )
}
