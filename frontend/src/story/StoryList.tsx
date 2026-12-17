import { Link } from 'react-router'
import type { Chapter } from '../lib/api'
import { excerpt } from './excerpt'

/** Plain reading list of chapters: the default for reduced motion, and the simplest path for screen readers. */
export function StoryList({ chapters }: { chapters: Chapter[] }) {
  return (
    <section aria-labelledby="list-h" className="paper-card rounded-[1.75rem] border border-sepia/10 p-5 shadow-soft md:p-8">
      <h2 id="list-h" tabIndex={-1} className="font-mono text-xs uppercase tracking-[0.14em] text-sepia outline-offset-4">
        Chapters
      </h2>
      <ol className="mt-2 divide-y divide-dashed divide-sepia/30">
        {chapters.map((c, i) => {
          const line = excerpt(c.history, 160)
          return (
            <li key={c.chapter_id} className="grid grid-cols-[2.5rem_1fr] gap-x-3 py-5 md:grid-cols-[4rem_1fr] md:gap-x-6">
              <span className="font-display text-3xl font-extrabold leading-none text-leaf/70 md:text-5xl" aria-hidden="true">
                {i + 1}
              </span>
              <div className="flex min-w-0 flex-col gap-1.5">
                <h3 className="font-display text-xl font-bold leading-tight tracking-[-0.02em] text-leaf-deep md:text-2xl">
                  <Link to={`/story/${encodeURIComponent(c.chapter_id)}`} className="inline-flex min-h-11 items-center hover:underline">
                    <span className="sr-only">Chapter {i + 1}: </span>
                    {c.title}
                  </Link>
                </h3>
                {line && <p className="max-w-prose text-ink">{line}</p>}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
