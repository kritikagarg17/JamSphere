/** A source as a short labelled link: "Wikipedia: Dimna Lake", "Tata Steel". */
export interface SourceLink {
  url: string
  label: string
}

/** Publishers we can name with certainty; any other host is shown as its bare domain. */
const PUBLISHERS: Record<string, string> = {
  'tatasteel.com': 'Tata Steel',
  'tata.com': 'Tata Group',
  'avenuemail.in': 'Avenue Mail',
  'cza.nic.in': 'Central Zoo Authority',
  'incredibleindia.gov.in': 'Incredible India',
  'forest.jharkhand.gov.in': 'Jharkhand Forest Department',
  'commons.wikimedia.org': 'Wikimedia Commons',
}

function hostOf(url: URL): string {
  return url.hostname.replace(/^(www|prod)\./, '')
}

/** Short label for one URL. Wikipedia articles carry their title, since one story can cite several. */
export function sourceLabel(raw: string): string {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return raw
  }
  const host = hostOf(url)
  if (/(^|\.)wikipedia\.org$/.test(host)) {
    const title = decodeURIComponent(url.pathname.split('/').pop() ?? '').replace(/_/g, ' ')
    return title ? `Wikipedia: ${title}` : 'Wikipedia'
  }
  return PUBLISHERS[host] ?? host
}

/**
 * Every source of a story as a short link: its main source_url first, then each URL quoted in source_note,
 * without repeats. The note's free text is not shown; it is the researcher's record, not reading copy.
 */
export function storySources(sourceUrl: string, sourceNote: string | null | undefined): SourceLink[] {
  const urls = [sourceUrl, ...((sourceNote ?? '').match(/https?:\/\/[^\s;)]+/g) ?? [])]
  const seen = new Set<string>()
  const out: SourceLink[] = []
  for (const raw of urls) {
    const url = raw.replace(/[.,'"]+$/, '')
    if (!url || seen.has(url)) continue
    seen.add(url)
    out.push({ url, label: sourceLabel(url) })
  }
  // Two links with one label (two Tata Steel pages) get a number, so each link's name is distinct.
  const counts = new Map<string, number>()
  return out.map((s) => {
    const n = (counts.get(s.label) ?? 0) + 1
    counts.set(s.label, n)
    return n > 1 ? { ...s, label: `${s.label} (${n})` } : s
  })
}
