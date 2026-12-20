import { useSyncExternalStore } from 'react'

/**
 * Whether the browser says it has a network connection (navigator.onLine and the online/offline events).
 * Used to say plainly what needs a connection instead of showing the server's waking note. See docs/offline.md.
 */
export const connection = {
  get: () => typeof navigator === 'undefined' || navigator.onLine !== false,
  subscribe(listener: () => void) {
    window.addEventListener('online', listener)
    window.addEventListener('offline', listener)
    return () => {
      window.removeEventListener('online', listener)
      window.removeEventListener('offline', listener)
    }
  },
}

export const isOffline = () => !connection.get()

export function useOnline(): boolean {
  return useSyncExternalStore(connection.subscribe, connection.get, () => true)
}

export const OFFLINE_BANNER = 'You are offline. Saved places and your last plan still work.'
export const ASK_OFFLINE = 'Ask needs a connection.'
export const DESCRIBE_OFFLINE = 'Describe your day needs a connection.'
export const PLAN_OFFLINE = 'Building a day needs a connection. Your saved plans still open in My plans.'
export const REPORT_OFFLINE = 'Reporting needs a connection'
export const CHAPTER_OFFLINE = 'This chapter needs a connection'
