import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'
import { reachability } from '../lib/api'

/** Tests opt into reduced motion by setting this before render. */
export const media = { reduce: false, coarse: false, wide: false }

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn((query: string) => ({
    matches: query.includes('prefers-reduced-motion') ? media.reduce : query.includes('pointer: coarse') ? media.coarse : query.includes('min-width: 1024px') ? media.wide : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
})

/** navigator.onLine for tests: offline tests set it with setOnline(false) (sends the browser event too). */
let online = true
Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online })
export function setOnline(value: boolean) {
  online = value
  window.dispatchEvent(new Event(value ? 'online' : 'offline'))
}

window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
Element.prototype.scrollIntoView = vi.fn()

afterEach(() => {
  cleanup()
  media.reduce = false
  media.coarse = false
  media.wide = false
  localStorage.clear()
  sessionStorage.clear()
  // Ask and Describe your day keep their last answer in the history entry (lib/historyEntry.ts): each test starts empty.
  window.history.replaceState(null, '')
  reachability.reset()
  online = true
  vi.restoreAllMocks()
})
