import type { SketchVariant } from '../components/SketchPlaceholder'

/** The opening words of a chapter's own history text, cut at a word boundary. Never adds words of its own. */
export function excerpt(text: string | null, max = 120): string | null {
  const t = text?.replace(/\s+/g, ' ').trim()
  if (!t) return null
  if (t.length <= max) return t
  const cut = t.slice(0, max + 1)
  const at = cut.lastIndexOf(' ')
  return `${(at > 0 ? cut.slice(0, at) : t.slice(0, max)).replace(/[\s,;:.–-]+$/, '')}…`
}

const SKETCHES: SketchVariant[] = ['steelworks', 'roundabout', 'dalma']

/** Decorative sketch for a frame, by position. It never depicts the chapter's place. */
export const sketchFor = (index: number): SketchVariant => SKETCHES[index % SKETCHES.length]
