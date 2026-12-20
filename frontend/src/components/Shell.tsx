import { Bookmark, BookOpen, Compass, House, MessageCircleQuestion, Route } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { ApiBanner } from './ApiBanner'
import { OfflineBanner, UpdateNotice } from './StatusStrips'
import { BACKGROUND_CREDIT_PARTS, FOOTER_LINKS } from '../content/site'
import { ICON } from './icons'
import { Logo } from './Logo'
import { ReportLink } from './ReportLink'
import { EASE_EXPO, LINE_STAGGER, useFontsReady, useReducedMotion } from '../lib/motion'
import { SearchSlot } from './SearchSlot'
import { useSlashFocus } from '../lib/useSlashFocus'

const DESKTOP_NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/discover', label: 'Discover' },
  { to: '/plan', label: 'Plan my day' },
  { to: '/ask', label: 'Ask' },
  { to: '/story', label: 'Story' },
]

const TABS = [
  { to: '/', label: 'Home', Icon: House, end: true },
  { to: '/discover', label: 'Discover', Icon: Compass },
  { to: '/plan', label: 'Plan', Icon: Route },
  { to: '/ask', label: 'Ask', Icon: MessageCircleQuestion },
  { to: '/story', label: 'Story', Icon: BookOpen },
]

/** Nav fades up once, after the first page's headline lines. */
function NavEntrance({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion()
  const ready = useFontsReady()
  if (reduce) return <div className={className}>{children}</div>
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 10 }}
      animate={ready ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
      transition={{ duration: 0.6, ease: EASE_EXPO, delay: 0.2 + 2 * LINE_STAGGER }}
    >
      {children}
    </motion.div>
  )
}

const pill = ({ isActive }: { isActive: boolean }) =>
  `relative inline-flex min-h-11 items-center rounded-full px-4 text-[0.95rem] font-medium transition-colors ${
    isActive ? 'text-leaf-deep' : 'text-ink hover:bg-paper'
  }`

const SLIDE = { type: 'spring', stiffness: 520, damping: 42, mass: 0.9 } as const

/**
 * The active item's leaf-soft highlight. With motion on, one shared layoutId per nav makes it slide from the
 * old item to the new one; with reduced motion it is a plain span that simply appears on the new item.
 */
function Highlight({ id, className }: { id: string; className: string }) {
  const reduce = useReducedMotion()
  if (reduce) return <span aria-hidden="true" data-highlight="static" className={`absolute inset-0 -z-10 ${className}`} />
  return (
    <motion.span aria-hidden="true" data-highlight="slide" layoutId={id} transition={SLIDE} className={`absolute inset-0 -z-10 ${className}`} />
  )
}

/**
 * Pages fade in over 150 ms when the path changes (CSS keyframes, class `route-fade`). Fade in only: nothing
 * waits for the old page to leave and nothing remounts, so scroll restoration, focus and page state are
 * untouched. Off with reduced motion and on first load (the headline entrance covers that).
 */
function RouteFade({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const reduce = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  useLayoutEffect(() => {
    const el = ref.current
    if (first.current || !el) {
      first.current = false
      return
    }
    el.classList.remove('route-fade')
    if (reduce) return
    void el.offsetWidth // restart the keyframes when paths change quickly
    el.classList.add('route-fade')
  }, [pathname, reduce])
  useEffect(() => {
    const el = ref.current
    const done = (e: Event) => e.target === el && el?.classList.remove('route-fade')
    el?.addEventListener('animationend', done)
    return () => el?.removeEventListener('animationend', done)
  }, [])
  return (
    <div ref={ref} data-route-fade={reduce ? 'off' : 'on'}>
      {children}
    </div>
  )
}

export const PAGE_PICTURE = '/textures/jubilee-dots-bg.webp'

/**
 * The dotted Jubilee Park picture behind every page (index.css .page-picture). Fetched at low priority only after
 * the page's load event, and shown once decoded, so it never competes with the page's own photos or becomes the
 * LCP element. Offline (not cached by the service worker) or on error, the paper colour stays.
 */
function PagePicture() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let cancelled = false
    let idle = 0
    const show = () => {
      if (cancelled) return
      const img = new Image()
      img.fetchPriority = 'low'
      img.decoding = 'async'
      img.onload = () => !cancelled && ref.current?.classList.add('is-loaded')
      img.src = PAGE_PICTURE
    }
    const schedule = () => {
      idle = window.requestIdleCallback ? window.requestIdleCallback(show, { timeout: 2000 }) : window.setTimeout(show, 200)
    }
    if (document.readyState === 'complete') schedule()
    else window.addEventListener('load', schedule, { once: true })
    return () => {
      cancelled = true
      window.removeEventListener('load', schedule)
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle)
      else window.clearTimeout(idle)
    }
  }, [])
  return <div ref={ref} aria-hidden="true" data-page-picture className="page-picture print:hidden" />
}

export const FEEDBACK_LABEL = 'Send feedback'

export function Shell() {
  useSlashFocus()
  const { pathname } = useLocation()
  return (
    <div className="flex min-h-dvh flex-col">
      <PagePicture />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-ink focus:px-5 focus:py-3 focus:text-white"
      >
        Skip to content
      </a>
      <ScrollRestoration />
      <OfflineBanner />
      <UpdateNotice />
      <ApiBanner />

      <NavEntrance className="sticky top-0 z-30 px-3 pt-3 md:px-6 md:pt-4 print:hidden">
        <header className="paper-card isolate mx-auto flex max-w-7xl items-center gap-3 rounded-full border border-sepia/10 px-3 py-1.5 shadow-soft">
          <Logo />
          <nav aria-label="Main" className="hidden flex-1 justify-center md:flex">
            <ul className="flex items-center gap-1">
              {DESKTOP_NAV.map(({ to, label, end }) => (
                <li key={to}>
                  <NavLink to={to} end={end} className={pill}>
                    {({ isActive }) => (
                      <>
                        {isActive && <Highlight id="nav-highlight" className="rounded-full bg-leaf-soft" />}
                        {label}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <SearchSlot className="hidden w-56 lg:block" />
          <NavLink
            to="/saved"
            className={({ isActive }) =>
              `ml-auto inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full border border-leaf/50 px-3 text-[0.95rem] font-semibold text-leaf-deep hover:bg-leaf-soft md:ml-0 md:px-4 ${
                isActive ? 'bg-leaf-soft' : ''
              }`
            }
          >
            <Bookmark {...ICON} size={18} />
            <span className="sr-only md:not-sr-only">My plans</span>
          </NavLink>
        </header>
      </NavEntrance>

      <main id="main" tabIndex={-1} className="flex-1 pb-10 focus:outline-none md:pb-12">
        <RouteFade>
          <Outlet />
        </RouteFade>
      </main>

      {/* Room under the footer for the phone tab bar, which is fixed over the bottom of the page. */}
      <footer className="px-4 pb-28 md:px-6 md:pb-6 print:hidden">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 rounded-2xl border-t border-dashed border-sepia/30 bg-paper/95 px-3 pt-2 font-mono text-xs text-sepia">
          <p>JamSphere · a day planner for Jamshedpur</p>
          <nav aria-label="Footer">
            <ul className="flex items-center">
              {FOOTER_LINKS.map(({ to, label }) => (
                <li key={to}>
                  <Link to={to} className="inline-flex min-h-11 min-w-11 items-center justify-center px-2 underline decoration-sepia/40 underline-offset-4 hover:text-leaf-deep">
                    {label}
                  </Link>
                </li>
              ))}
              <li>
                {/* Only the page path is filled in here, never anything the visitor typed. */}
                <ReportLink
                  variant="footer"
                  type="General feedback"
                  context={pathname}
                  label={FEEDBACK_LABEL}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center px-2 underline decoration-sepia/40 underline-offset-4 hover:text-leaf-deep"
                />
              </li>
            </ul>
          </nav>
          <p data-background-credit className="basis-full pb-2 leading-relaxed [overflow-wrap:anywhere]">
            {/* A plain link inside the sentence (WCAG 2.5.8 inline exception), so it wraps with the text. */}
            {BACKGROUND_CREDIT_PARTS.map((p, i) =>
              typeof p === 'string' ? (
                p
              ) : (
                <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" className="underline decoration-sepia/40 underline-offset-4 hover:text-leaf-deep">
                  {p.text}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ),
            )}
          </p>
        </div>
      </footer>

      <NavEntrance className="fixed inset-x-0 bottom-0 z-30 md:hidden print:hidden">
        <nav aria-label="Tabs" className="paper-card border-t border-sepia/15 pb-[env(safe-area-inset-bottom)] shadow-lift">
          <ul className="grid grid-cols-5">
            {TABS.map(({ to, label, Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `relative isolate mx-1 my-1.5 flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl text-xs font-medium ${
                      isActive ? 'text-leaf-deep' : 'text-ink'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && <Highlight id="tab-highlight" className="rounded-2xl bg-leaf-soft" />}
                      <Icon {...ICON} />
                      {label}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </NavEntrance>
    </div>
  )
}
