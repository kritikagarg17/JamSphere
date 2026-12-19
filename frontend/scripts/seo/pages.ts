/**
 * Static snapshot of each page: the same headings and lead lines as the React pages, plus the data the page
 * shows. Only real values from the repo data; an unknown value reads "Not known yet", as in the app.
 */
import { categoryLabel } from '../../src/lib/categories.ts'
import { formatDate, formatFee, formatMinutes } from '../../src/lib/format.ts'
import { hoursSummary } from '../../src/lib/hours.ts'
import { storySources } from '../../src/lib/sources.ts'
import { excerpt } from '../../src/story/excerpt.ts'
import { reportUrl } from '../../src/config/reportForm.ts'
import {
  ABOUT,
  articleLd,
  attractionLd,
  breadcrumbLd,
  chapterCrumbs,
  faqLd,
  homeDescription,
  isExternal,
  mistakeLine,
  placeCrumbs,
  PRIVACY,
  websiteLd,
  type Block,
  type ContentPage,
  type Crumb,
  type Inline,
} from '../../src/content/site.ts'
import type { Chapter, Photo, Place, Story, Verification } from './data.ts'
import { esc } from './html.ts'

export interface Snapshot {
  /** Page name for the title pattern. */
  name: string
  description: string
  body: string
  /** JSON-LD blocks for the head, built from real data once the site URL is known. */
  jsonLd?: (siteUrl: string) => Record<string, unknown>[]
  /** Same-origin path of the image the app paints first (its LCP): fetched from the HTML, before the app's code runs. */
  preloadImage?: string
}

const h1 = (text: string) => `<h1>${esc(text)}</h1>`
const lead = (text: string) => `<p class="ssg-lead">${esc(text)}</p>`
const link = (to: string, text: string) => `<a href="${esc(to)}">${esc(text)}</a>`
const fact = (label: string, value: string | null) =>
  `<dt>${esc(label)}</dt><dd>${value === null || value === '' ? '<em>Not known yet</em>' : esc(value)}</dd>`

/** Visible breadcrumbs, the same trail as the app's Breadcrumbs component and the BreadcrumbList JSON-LD. */
function crumbsHtml(crumbs: Crumb[]): string {
  const items = crumbs
    .map((c, i) =>
      i === crumbs.length - 1
        ? `<li><span aria-current="page">${esc(c.name)}</span></li>`
        : `<li>${link(c.path, c.name)}<span aria-hidden="true"> ›</span></li>`,
    )
    .join('')
  return `<nav aria-label="Breadcrumb" class="ssg-crumbs"><ol>${items}</ol></nav>`
}

const inlineHtml = (parts: Inline[]) =>
  parts
    .map((p) =>
      typeof p === 'string'
        ? esc(p)
        : isExternal(p.href)
          ? `<a href="${esc(p.href)}" rel="noopener noreferrer">${esc(p.text)}</a>`
          : link(p.href, p.text),
    )
    .join('')

function blockHtml(b: Block): string {
  if (b.kind === 'p') return `<p>${inlineHtml(b.parts)}</p>`
  if (b.kind === 'ul') return `<ul>${b.items.map((i) => `<li>${inlineHtml(i)}</li>`).join('')}</ul>`
  return `<dl class="ssg-terms">${b.items.map((i) => `<dt>${esc(i.term)}</dt><dd>${esc(i.text)}</dd>`).join('')}</dl>`
}

/** About and Privacy: the same words, headings and links as components/ContentSections.tsx. */
export function contentHtml(page: ContentPage): string {
  const sections = page.sections
    .map((s) => `<section><h2>${esc(s.heading)}</h2>${s.blocks.map(blockHtml).join('')}</section>`)
    .join('')
  const faq = page.faq
    ? `<section><h2>${esc(page.faq.heading)}</h2>${page.faq.items
        .map((f) => `<h3>${esc(f.question)}</h3><p>${inlineHtml(f.answer)}</p>`)
        .join('')}</section>`
    : ''
  return h1(page.lines.join(' ')) + lead(page.lead) + sections + faq
}

/** Badge text, as VerificationBadge shows it: unverified places never show a date, so they never look checked. */
export function verificationText(status: Verification | null | undefined, lastVerified: string | null | undefined): string {
  const s: Verification = status ?? 'unverified'
  const label = { unverified: 'Unverified', 'spot-checked': 'Spot-checked', visited: 'Visited' }[s]
  if (s === 'unverified') return label
  const date = formatDate(lastVerified)
  return `${label} · ${date ? `Checked ${date}` : 'date not recorded'}`
}

const MONTH = (m: string) => m[0].toUpperCase() + m.slice(1)

function credits(photos: Photo[]): string {
  if (photos.length === 0) return ''
  const items = photos
    .map((p) => {
      const caption = p.caption ? `${esc(p.caption)}. ` : ''
      const source = p.source_url ? ` · <a href="${esc(p.source_url)}" rel="noopener noreferrer">source</a>` : ''
      return `<li>${caption}Photo: ${esc(p.credit)} · ${esc(p.license)}${source}</li>`
    })
    .join('')
  return `<section><h2>Photo credits</h2><ul class="ssg-credits">${items}</ul></section>`
}

const STORY_PARTS = [
  ['history', 'History'],
  ['culture', 'Culture'],
  ['food_notes', 'Food and authentic things'],
] as const

function storyHtml(story: Story | null, heading: string, emptyText: string): string {
  const parts = story ? STORY_PARTS.filter(([k]) => story[k]) : []
  if (!story || parts.length === 0) return `<section><h2>${esc(heading)}</h2><p>${esc(emptyText)}</p></section>`
  const body = parts.map(([k, title]) => `<h3>${title}</h3><p>${esc(story[k] as string)}</p>`).join('')
  const sources = (story.source_url ? storySources(story.source_url, story.source_note) : [])
    .map((s) => `<li><a href="${esc(s.url)}" rel="noopener noreferrer">${esc(s.label)}</a></li>`)
    .join('')
  return `<section><h2>${esc(heading)}</h2>${body}${sources ? `<h3>Sources</h3><ul>${sources}</ul>` : ''}</section>`
}

export function homePage(places: Place[], chapters: Chapter[], sitePhotos: Record<string, Photo>): Snapshot {
  const intro = 'Say how long you have and who is with you. We line up the stops, the autos between them and roughly what each leg costs.'
  const iconic = places.filter((p) => p.iconic)
  const start = iconic
    .map((p) => `<li>${link(`/places/${p.id}`, p.name)}${p.area ? `, ${esc(p.area)}` : ''}</li>`)
    .join('')
  const story = chapters.map((c) => `<li>${link(`/story/${c.chapter_id}`, c.title)}</li>`).join('')
  const photos = ['jamshedpur-hero', 'jamshedpur-city-view'].flatMap((id) => (sitePhotos[id] ? [sitePhotos[id]] : []))
  return {
    name: 'Plan your day',
    description: homeDescription(places.length),
    jsonLd: (siteUrl) => [websiteLd(siteUrl)],
    // The hero banner, local files only (img-src 'self'); the app shows the same file from the same CSV row.
    preloadImage: sitePhotos['jamshedpur-hero'] && !/^https?:/.test(sitePhotos['jamshedpur-hero'].file) ? `/media/${sitePhotos['jamshedpur-hero'].file.replace(/^\/+/, '')}` : undefined,
    body:
      h1('Build your day in Jamshedpur.') +
      lead(intro) +
      `<p>${link('/plan', 'Plan my day')}</p>` +
      `<p class="ssg-mono">Jamshedpur, Jharkhand · <span lang="hi">इस्पात · उद्योग · आधुनिकता</span></p>` +
      (start ? `<section><h2>Places to start with</h2><ul>${start}</ul><p>${link('/discover', 'Browse every place')}</p></section>` : '') +
      `<section><h2>The Jamshedpur story</h2><ul>${story}</ul></section>` +
      credits(photos),
  }
}

export function discoverPage(places: Place[]): Snapshot {
  const intro = 'Places in and around Jamshedpur, with their hours, entry fees and verification status.'
  const items = [...places]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => {
      const meta = [p.area, (p.category ?? []).map(categoryLabel).join(', '), verificationText(p.verification, p.last_verified)]
        .filter(Boolean)
        .map((m) => esc(m as string))
        .join(' · ')
      return `<li>${link(`/places/${p.id}`, p.name)} <span class="ssg-mono">${meta}</span></li>`
    })
    .join('')
  return {
    name: 'Discover Jamshedpur',
    description: `${intro} ${places.length} places, each marked unverified or spot-checked.`,
    body: h1('Discover Jamshedpur') + lead(intro) + `<section><h2>Browse every place</h2><ul class="ssg-list">${items}</ul></section>`,
  }
}

export function planPage(): Snapshot {
  const intro = 'Your hours, your group, what you enjoy. You get timed stops, the ride between them and a fare range for each leg.'
  return {
    name: 'Plan my day',
    description: `Plan a day in Jamshedpur. ${intro}`,
    body: h1('Plan my day') + lead(intro) + `<p>The planner runs in your browser. Turn on JavaScript to build your day, or ${link('/discover', 'browse every place')} first.</p>`,
  }
}

export function askPage(): Snapshot {
  const intro = 'Short answers from notes we checked ourselves, each with its source. If we have no note on it, we say so.'
  return {
    name: 'Ask about Jamshedpur',
    description: `Ask about getting to Jamshedpur, the best season, Founder's Day and emergency numbers. ${intro}`,
    body: h1('Ask about Jamshedpur') + lead(intro) + `<p>Ask runs in your browser. Turn on JavaScript to ask, or ${link('/discover', 'browse every place')} first.</p>`,
  }
}

export function storyPage(chapters: Chapter[]): Snapshot {
  const intro = 'Short chapters on how the city came to be, each with the source it comes from.'
  const items = chapters
    .map((c) => {
      const ex = excerpt(c.history)
      return `<li>${link(`/story/${c.chapter_id}`, c.title)}${ex ? `<p>${esc(ex)}</p>` : ''}</li>`
    })
    .join('')
  return {
    name: 'The Jamshedpur story',
    description: `A city planned around a steel works. ${intro}`,
    body: h1('A city planned around a steel works') + lead(intro) + `<section><h2>Chapters</h2><ol class="ssg-list">${items}</ol></section>`,
  }
}

export function chapterPage(c: Chapter): Snapshot {
  const crumbs = chapterCrumbs(c)
  return {
    name: c.title,
    description: c.history ?? c.culture ?? `${c.title}: a chapter of the Jamshedpur story, with its sources.`,
    jsonLd: (siteUrl) => [articleLd(siteUrl, c), breadcrumbLd(siteUrl, crumbs)],
    body:
      crumbsHtml(crumbs) +
      h1(c.title) +
      `<p>${link('/story', 'All chapters')}</p>` +
      storyHtml(c, 'The chapter', 'This chapter has no text yet.') +
      credits(c.photos),
  }
}

export function placePage(p: Place): Snapshot {
  const categories = (p.category ?? []).map(categoryLabel)
  const tags = [p.iconic && 'Iconic', p.local_favorite && 'Local favourite', p.hidden_gem && 'Hidden gem'].filter((t): t is string => !!t)
  const season = p.best_season?.length ? `${MONTH(p.best_season[0])} to ${MONTH(p.best_season[p.best_season.length - 1])}` : null
  const status = verificationText(p.verification, p.last_verified)
  const checked = p.verification === 'visited' || p.verification === 'spot-checked'
  const crumbs = placeCrumbs(p)
  return {
    name: p.name,
    jsonLd: (siteUrl) => [attractionLd(siteUrl, p), breadcrumbLd(siteUrl, crumbs)],
    description:
      p.description ??
      `${p.name}${p.area ? `, ${p.area}` : ''}, Jamshedpur. Hours, entry fee and verification status before you go.`,
    body:
      crumbsHtml(crumbs) +
      h1(p.name) +
      (p.area ? lead(p.area) : '') +
      ([...tags, ...categories].length ? `<p class="ssg-mono">${esc([...tags, ...categories].join(' · '))}</p>` : '') +
      (p.description ? `<p>${esc(p.description)}</p>` : '') +
      '<dl class="ssg-facts">' +
      fact('Entry', formatFee(p.entry_fee_inr)) +
      fact('Time to spend', formatMinutes(p.avg_visit_minutes)) +
      fact('Best months', season) +
      fact('Hours', hoursSummary(p)) +
      fact('Verification', status) +
      '</dl>' +
      (p.verified_source ? `<p class="ssg-mono">${checked ? 'Source' : 'Details first gathered from'}: ${esc(p.verified_source)}</p>` : '') +
      (checked ? '' : '<p role="note">Unverified: nobody has checked these details yet. Confirm the hours and fee before you go.</p>') +
      (p.visitor_tip ? `<p>${esc(p.visitor_tip)}</p>` : '') +
      storyHtml(p.story, 'Story', 'No sourced history or food notes for this place yet. We add them only with a source.') +
      credits(p.photos) +
      `<p>${link('/discover', 'Browse every place')} · ${link('/plan', 'Plan my day')}</p>`,
  }
}

export function aboutPage(): Snapshot {
  return {
    name: ABOUT.name,
    description: ABOUT.description,
    jsonLd: () => (ABOUT.faq ? [faqLd(ABOUT.faq.items)] : []),
    body: contentHtml(ABOUT) + `<p class="ssg-mono">${inlineHtml(mistakeLine(reportUrl('General feedback', '/about')))}</p>`,
  }
}

export function privacyPage(): Snapshot {
  return { name: PRIVACY.name, description: PRIVACY.description, body: contentHtml(PRIVACY) }
}

export function savedPage(): Snapshot {
  return {
    name: 'My plans',
    description: 'Plans saved on this device. Nothing leaves your browser unless you share it.',
    body: h1('My plans') + lead('Plans stay on this device. Nothing leaves your browser unless you share it.'),
  }
}

export function sharePage(): Snapshot {
  return {
    name: 'A shared plan',
    description: 'Someone shared this day in Jamshedpur with you. Save it to keep it on this device.',
    body: h1('A shared plan') + lead('Someone shared this day in Jamshedpur with you. Save it to keep it on this device.'),
  }
}

export function notFoundPage(): Snapshot {
  return {
    name: 'Page not found',
    description: 'We could not find that page. It may have moved, or the link has a typo.',
    body:
      h1('This road ends at a roundabout.') +
      lead('We could not find that page. It may have moved, or the link has a typo.') +
      `<section><h2>Take another exit</h2><p>${link('/', 'Back to home')} · ${link('/plan', 'Plan my day')}</p></section>`,
  }
}
