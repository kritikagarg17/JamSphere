import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import type { Crumb } from '../content/site'
import { ICON } from './icons'

/** Visible trail for deep pages; the last crumb is the current page. Matches the BreadcrumbList JSON-LD. */
export function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="on-picture -ml-2 py-0 font-mono text-xs text-sepia print:hidden">
      <ol className="flex flex-wrap items-center gap-x-1">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1
          return (
            <li key={c.path} className="flex min-w-0 items-center gap-x-1">
              {last ? (
                <span aria-current="page" className="truncate text-ink">
                  {c.name}
                </span>
              ) : (
                <>
                  <Link to={c.path} className="inline-flex min-h-11 min-w-11 items-center justify-center underline decoration-sepia/40 underline-offset-4 hover:text-leaf-deep">
                    {c.name}
                  </Link>
                  <ChevronRight {...ICON} size={14} aria-hidden="true" />
                </>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
