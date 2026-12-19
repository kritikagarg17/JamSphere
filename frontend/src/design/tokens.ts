/** Colour tokens from docs/design-brief.md. index.css mirrors these in @theme; a test keeps them in sync. */
export const colors = {
  paper: '#F2EADA',
  card: '#FAF5EA',
  white: '#FFFFFF',
  ink: '#231F1A',
  sepia: '#6B5B45',
  leaf: '#2F6B3A',
  'leaf-deep': '#1F4A2A',
  'leaf-soft': '#DCE8D2',
  steel: '#56626B',
  'steel-soft': '#D9DDDF',
  volt: '#1D4ED8',
  signal: '#C0301C',
  spark: '#F4E63A',
} as const

export type ColorToken = keyof typeof colors

/**
 * Every text (or icon/UI) colour on background pair the UI uses.
 * kind 'text' needs 4.5:1, 'large' (24px+, or 18.66px+ bold) and 'ui' (icons, borders, focus ring) need 3:1.
 */
export const usedPairs: { fg: ColorToken; bg: ColorToken; kind: 'text' | 'large' | 'ui'; where: string }[] = [
  { fg: 'ink', bg: 'paper', kind: 'text', where: 'body text on the page' },
  { fg: 'ink', bg: 'card', kind: 'text', where: 'body text in cards' },
  { fg: 'ink', bg: 'white', kind: 'text', where: 'search field' },
  { fg: 'ink', bg: 'leaf-soft', kind: 'text', where: 'spot-checked badge, active tab' },
  { fg: 'ink', bg: 'steel-soft', kind: 'text', where: 'unverified badge, skeleton label' },
  { fg: 'ink', bg: 'spark', kind: 'text', where: 'highlight chip, map pin number' },
  { fg: 'sepia', bg: 'paper', kind: 'text', where: 'secondary text on the page' },
  { fg: 'sepia', bg: 'card', kind: 'text', where: 'secondary text, typewriter labels' },
  { fg: 'sepia', bg: 'leaf-soft', kind: 'text', where: 'your own words under a Describe your day chip' },
  { fg: 'sepia', bg: 'steel-soft', kind: 'text', where: 'your own words under a noted chip' },
  { fg: 'leaf-deep', bg: 'paper', kind: 'large', where: 'headlines on paper' },
  { fg: 'leaf-deep', bg: 'card', kind: 'text', where: 'secondary button, active nav text' },
  { fg: 'leaf-deep', bg: 'leaf-soft', kind: 'text', where: 'visited badge, active pill' },
  { fg: 'leaf', bg: 'card', kind: 'text', where: 'links and leaf chip text' },
  { fg: 'white', bg: 'leaf', kind: 'text', where: 'primary button' },
  { fg: 'white', bg: 'leaf-deep', kind: 'text', where: 'primary button hover' },
  { fg: 'white', bg: 'volt', kind: 'text', where: 'not used yet (reserved for route legend)' },
  { fg: 'white', bg: 'signal', kind: 'text', where: 'offline banner' },
  { fg: 'steel', bg: 'card', kind: 'text', where: 'steel chip, metadata' },
  { fg: 'steel', bg: 'paper', kind: 'text', where: 'metadata on paper' },
  { fg: 'signal', bg: 'paper', kind: 'ui', where: 'postmark ring and text (decorative mark)' },
  { fg: 'signal', bg: 'card', kind: 'text', where: 'postmark text on cards, Last verified badge' },
  { fg: 'volt', bg: 'paper', kind: 'ui', where: 'focus ring, dotted route line' },
  { fg: 'volt', bg: 'card', kind: 'ui', where: 'focus ring on cards' },
  { fg: 'volt', bg: 'leaf-soft', kind: 'ui', where: 'focus ring on soft surfaces' },
  { fg: 'sepia', bg: 'leaf-soft', kind: 'ui', where: 'sketch lines on soft surfaces' },
  { fg: 'white', bg: 'leaf', kind: 'ui', where: 'focus ring and chip borders on the planner rail and sheet' },
  { fg: 'leaf-deep', bg: 'white', kind: 'text', where: 'selected chip and submit button on the planner rail' },
  { fg: 'signal', bg: 'white', kind: 'text', where: 'field errors and error summary on the planner rail' },
  { fg: 'volt', bg: 'white', kind: 'ui', where: 'focus ring on planner inputs' },
]

function channel(c: number) {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

export function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
}

export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

export const required = { text: 4.5, large: 3, ui: 3 } as const
