import { Bookmark, BookOpen, Compass, House, Route } from 'lucide-react'
import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { NavLink, Outlet, ScrollRestoration } from 'react-router'
import { ApiBanner } from './ApiBanner'
import { ICON } from './icons'
import { Logo } from './Logo'
import { EASE_EXPO, LINE_STAGGER, useFontsReady, useReducedMotion } from '../lib/motion'
import { SearchSlot } from './SearchSlot'
import { useSlashFocus } from '../lib/useSlashFocus'

const DESKTOP_NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/discover', label: 'Discover' },
  { to: '/plan', label: 'Plan my day' },
  { to: '/story', label: 'Story' },
]

const TABS = [
  { to: '/', label: 'Home', Icon: House, end: true },
  { to: '/discover', label: 'Discover', Icon: Compass },
  { to: '/plan', label: 'Plan', Icon: Route },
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
  `inline-flex min-h-11 items-center rounded-full px-4 text-[0.95rem] font-medium transition-colors ${
    isActive ? 'bg-leaf-soft text-leaf-deep' : 'text-ink hover:bg-paper'
  }`

export function Shell() {
  useSlashFocus()
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-ink focus:px-5 focus:py-3 focus:text-white"
      >
        Skip to content
      </a>
      <ScrollRestoration />
      <ApiBanner />

      <NavEntrance className="sticky top-0 z-30 px-3 pt-3 md:px-6 md:pt-4">
        <header className="paper-card mx-auto flex max-w-7xl items-center gap-3 rounded-full border border-sepia/10 px-3 py-1.5 shadow-soft">
          <Logo />
          <nav aria-label="Main" className="hidden flex-1 justify-center md:flex">
            <ul className="flex items-center gap-1">
              {DESKTOP_NAV.map(({ to, label, end }) => (
                <li key={to}>
                  <NavLink to={to} end={end} className={pill}>
                    {label}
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
            <span className="sr-only md:not-sr-only">Saved</span>
          </NavLink>
        </header>
      </NavEntrance>

      <main id="main" tabIndex={-1} className="flex-1 pb-28 focus:outline-none md:pb-12">
        <Outlet />
      </main>

      <NavEntrance className="fixed inset-x-0 bottom-0 z-30 md:hidden">
        <nav aria-label="Tabs" className="paper-card border-t border-sepia/15 pb-[env(safe-area-inset-bottom)] shadow-lift">
          <ul className="grid grid-cols-4">
            {TABS.map(({ to, label, Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `mx-1 my-1.5 flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl text-xs font-medium ${
                      isActive ? 'bg-leaf-soft text-leaf-deep' : 'text-ink'
                    }`
                  }
                >
                  <Icon {...ICON} />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </NavEntrance>
    </div>
  )
}
