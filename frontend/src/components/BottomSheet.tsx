import { X } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { EASE_EXPO, useReducedMotion } from '../lib/motion'
import { ICON } from './icons'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

type Props = {
  open: boolean
  onClose: () => void
  title: string
  /** Focus returns here when the sheet closes. */
  returnFocus: RefObject<HTMLElement | null>
  children: ReactNode
}

/**
 * Modal bottom sheet: role dialog with aria-modal, focus moves in, Tab and Shift+Tab stay inside,
 * Esc closes, and focus goes back to the button that opened it. The page behind is inert.
 */
export function BottomSheet({ open, onClose, title, returnFocus, children }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const reduce = useReducedMotion()
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })

  useEffect(() => {
    if (!open) return
    const node = panel.current
    const back = returnFocus.current
    const root = document.getElementById('root')
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    root?.setAttribute('inert', '')
    const first = node?.querySelector<HTMLElement>(FOCUSABLE)
    ;(first ?? node)?.focus()

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        close.current()
        return
      }
      if (e.key !== 'Tab' || !node) return
      const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)]
      if (!items.length) {
        e.preventDefault()
        return
      }
      const firstItem = items[0]
      const lastItem = items[items.length - 1]
      const active = document.activeElement
      if (e.shiftKey && (active === firstItem || !node.contains(active))) {
        e.preventDefault()
        lastItem.focus()
      } else if (!e.shiftKey && (active === lastItem || !node.contains(active))) {
        e.preventDefault()
        firstItem.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      root?.removeAttribute('inert')
      back?.focus()
    }
  }, [open, returnFocus])

  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 bg-ink/40" aria-hidden="true" onClick={onClose} />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        initial={reduce ? false : { y: '100%' }}
        animate={{ y: 0 }}
        transition={{ duration: 0.45, ease: EASE_EXPO }}
        className="relative flex max-h-[92dvh] flex-col overflow-hidden rounded-t-[1.75rem] bg-leaf text-white shadow-lift focus:outline-none"
      >
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-3">
          <h2 id={titleId} className="font-display text-xl font-bold tracking-[-0.02em]">
            {title}
          </h2>
          <button type="button" onClick={onClose} className="grid size-11 place-items-center rounded-full hover:bg-leaf-deep" aria-label="Close">
            <X {...ICON} />
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
      </motion.div>
    </div>,
    document.body,
  )
}
