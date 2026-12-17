import { Link } from 'react-router'
import { CATEGORIES } from '../lib/categories'

/** Empty search result: says what was searched and offers the categories instead. */
export function NoResults({ q, onPick }: { q: string; onPick?: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-ink">
        No place on our list matches <span className="font-semibold">“{q}”</span>. Try a category:
      </p>
      <ul className="flex flex-wrap gap-2">
        {CATEGORIES.map((c) => (
          <li key={c.id}>
            <Link
              to={`/discover?category=${c.id}`}
              onClick={onPick}
              className="inline-flex min-h-11 items-center rounded-full border border-leaf/30 bg-leaf-soft px-4 text-sm font-medium text-leaf-deep hover:border-leaf"
            >
              {c.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
