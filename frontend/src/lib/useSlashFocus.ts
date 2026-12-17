import { useEffect } from 'react'
import { useNavigate } from 'react-router'

const WIDE = '(min-width: 64rem)' // the nav search shows from Tailwind's lg breakpoint

/**
 * Press / to search. Focuses the page's own search field (Discover) if there is one, else the nav field when it is
 * visible, else opens Discover with its field focused. Ignored while typing in a field or with a modifier key.
 */
export function useSlashFocus() {
  const navigate = useNavigate()
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return
      const t = e.target as HTMLElement | null
      if (t?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return
      e.preventDefault()
      const page = document.querySelector<HTMLInputElement>('[data-search="page"]')
      const nav = window.matchMedia(WIDE).matches ? document.querySelector<HTMLInputElement>('[data-search="nav"]') : null
      const field = page ?? nav
      if (field) field.focus()
      else navigate('/discover', { state: { focusSearch: true } })
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [navigate])
}
