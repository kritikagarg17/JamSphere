import { ExternalLink } from 'lucide-react'
import type { Story } from '../lib/api'
import { Card } from './Card'
import { ICON } from './icons'

const PARTS = [
  { key: 'history', title: 'History' },
  { key: 'culture', title: 'Culture' },
  { key: 'food_notes', title: 'Food and authentic things' },
] as const

/** Sourced story. Only parts with text are shown, always with the source; no story means a plain note, never filler. */
export function StorySection({ story, heading = 'Story', emptyText = 'No sourced history or food notes for this place yet. We add them only with a source.' }: {
  story: Story | null | undefined
  heading?: string
  emptyText?: string
}) {
  const parts = story ? PARTS.filter((p) => story[p.key]) : []
  if (!story || parts.length === 0) {
    return (
      <Card compact className="flex flex-col gap-1">
        <h2 className="font-display text-xl font-bold text-leaf-deep">{heading}</h2>
        <p className="text-sm text-ink">{emptyText}</p>
      </Card>
    )
  }
  return (
    <Card as="section" aria-labelledby="story-h" className="flex flex-col gap-5">
      <h2 id="story-h" className="font-display text-2xl font-bold tracking-[-0.02em] text-leaf-deep">
        {heading}
      </h2>
      {parts.map((p) => (
        <div key={p.key} className="flex flex-col gap-1.5">
          <h3 className="font-mono text-xs uppercase tracking-[0.14em] text-sepia">{p.title}</h3>
          <p className="max-w-prose leading-relaxed text-ink">{story[p.key]}</p>
        </div>
      ))}
      <p className="border-t border-dashed border-sepia/30 pt-3 font-mono text-xs text-sepia [overflow-wrap:anywhere]">
        Source:{' '}
        <a href={story.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-ink underline decoration-sepia/40 underline-offset-2 hover:text-leaf-deep">
          {story.source_note}
          <ExternalLink {...ICON} size={12} />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </p>
    </Card>
  )
}
