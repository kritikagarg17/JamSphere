/**
 * The one Google Form visitors use to report a mistake or send feedback. The form id and entry ids are public
 * (they are in the form's own page), not secrets. Nothing is sent from JamSphere: the link opens the form in a new
 * tab with two fields pre-filled, and the visitor decides whether to press Submit there.
 */
export const REPORT_FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSdd2Metnk9UeZ8N_b9A414mJu-OHjglD-lyG8GItx2zTAK3Xg/viewform'

export const REPORT_FORM_ENTRIES = {
  /** Dropdown "type". */
  type: 'entry.573767961',
  /** Short text "page or question". */
  context: 'entry.2106870180',
} as const

/** The dropdown options, exactly as written in the form: a pre-filled value must match one to be selected. */
export const REPORT_TYPES = [
  'Wrong answer from Ask',
  'Wrong or outdated place detail',
  'Missing place or note',
  'Something is broken',
  'General feedback',
] as const
export type ReportType = (typeof REPORT_TYPES)[number]

/** Longest pre-filled text, in characters (code points, so a Devanagari letter or an emoji is never split). */
export const REPORT_CONTEXT_MAX = 200

export function clipContext(text: string, max = REPORT_CONTEXT_MAX): string {
  const chars = Array.from(text.trim())
  return chars.length > max ? chars.slice(0, max).join('') : chars.join('')
}

/** encodeURIComponent, after replacing any lone surrogate (which it would throw on) with U+FFFD. */
const enc = (v: string) => encodeURIComponent(v.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD'))

/** The form address with the type selected and the page path or question filled in. Every value is
 * percent-encoded (spaces as %20), so &, #, quotes and Devanagari can never break out of their field. */
export function reportUrl(type: ReportType, context: string): string {
  const params = [['usp', 'pp_url'], [REPORT_FORM_ENTRIES.type, type]]
  const text = clipContext(context)
  if (text) params.push([REPORT_FORM_ENTRIES.context, text])
  return `${REPORT_FORM_URL}?${params.map(([k, v]) => `${k}=${enc(v)}`).join('&')}`
}
