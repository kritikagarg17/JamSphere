import { useEffect, useState, useSyncExternalStore } from 'react'

const REDUCE = '(prefers-reduced-motion: reduce)'

/** Live prefers-reduced-motion. Read per call (not cached), so it follows the OS setting. */
export function useReducedMotion() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia?.(REDUCE)
      mq?.addEventListener?.('change', cb)
      return () => mq?.removeEventListener?.('change', cb)
    },
    () => window.matchMedia?.(REDUCE).matches ?? false,
    () => false,
  )
}

export const EASE_EXPO = [0.16, 1, 0.3, 1] as const
export const LINE_STAGGER = 0.09

/** True once web fonts have loaded (or after 1.2 s), so lines do not reflow mid-animation. */
export function useFontsReady() {
  const [ready, setReady] = useState(() => typeof document === 'undefined' || !document.fonts)
  useEffect(() => {
    if (ready) return
    let done = false
    const finish = () => {
      if (!done) {
        done = true
        setReady(true)
      }
    }
    document.fonts.ready.then(finish)
    const t = setTimeout(finish, 1200)
    return () => clearTimeout(t)
  }, [ready])
  return ready
}
