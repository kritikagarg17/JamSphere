/**
 * Words and structured data shared by the React pages and the prerendered snapshots (scripts/seo), so a crawler
 * with JavaScript off reads exactly what a visitor sees. Plain data and pure functions only: no React, no DOM,
 * no imports, so Node can load it directly at build time.
 *
 * Every statement here comes from the app or the repo docs. Do not add numbers, credentials or claims that the
 * code or data do not back up.
 */

/** How long reports are kept. Privacy and the About FAQ both use this, so they always agree (docs/reports.md, part F). */
export const REPORT_RETENTION =
  'Reports are kept in Google Forms until the owner has reviewed them, and deleted within 30 days after that.'

/** Back keeps the Ask answer and the Describe your day reading (lib/historyEntry.ts). Shown on Ask, Privacy and About. */
/** Privacy and the About FAQ both use this, so they always agree (docs/offline.md). */
export const OFFLINE_NOTE =
  'To work offline, this browser keeps the pages, places and photos you have opened, and your plans, on your device; none of it is sent to our servers.'

export const HISTORY_NOTE =
  'Your browser keeps your last question or description of your day, and its answer, in this tab’s history so that the Back button works; this saved copy stays on your device and is not sent anywhere.'

export const AUTHOR = { name: 'Kritika Garg', path: '/about' } as const
export const GITHUB_PROFILE = 'https://github.com/kritikagarg17'
export const LINKEDIN_PROFILE = 'https://www.linkedin.com/in/kritika-garg-108a26364/'
export const ISSUES_URL = 'https://github.com/kritikagarg17/JamSphere/issues'

/**
 * The page background picture (public/textures/jubilee-dots-bg.webp) is a changed version of the Jubilee Park
 * photo; credit, licence and link match its row in services/core-api/data/place_media.csv. CC BY-SA 4.0 asks for
 * credit, a note that it was changed, and the same licence for the changed picture. Also recorded in
 * docs/place_media_audit.csv (row page-background, "derived: dotted and recoloured").
 */
export const BACKGROUND_PHOTO = {
  credit: 'Shadab Ali via Wikimedia Commons',
  license: 'CC BY-SA 4.0',
  source_url: 'https://commons.wikimedia.org/wiki/File:A_green_oasis_in_city_of_steel_Jamshedpur_01.jpg',
} as const
export const BACKGROUND_CREDIT_PARTS: Inline[] = [
  `Background: Jubilee Park, after a photo by ${BACKGROUND_PHOTO.credit} (${BACKGROUND_PHOTO.license}, `,
  { href: BACKGROUND_PHOTO.source_url, text: BACKGROUND_PHOTO.source_url },
  '), turned into dots and recoloured; this background is shared under CC BY-SA 4.0.',
]

/** Footer links on every page (app and prerendered frame), so About and Privacy are never orphans. */
export const FOOTER_LINKS = [
  { to: '/about', label: 'About' },
  { to: '/privacy', label: 'Privacy' },
] as const

/** A run of text: plain words, or a link. External links open with rel="noopener noreferrer". */
export type Inline = string | { href: string; text: string }
export type Block =
  | { kind: 'p'; parts: Inline[] }
  | { kind: 'dl'; items: { term: string; text: string }[] }
  | { kind: 'ul'; items: Inline[][] }

export interface Section {
  id: string
  heading: string
  blocks: Block[]
}

export interface Faq {
  question: string
  answer: Inline[]
}

export interface ContentPage {
  /** Page name for the title pattern "Name | JamSphere, Jamshedpur trip planner". */
  name: string
  description: string
  /** The h1, as lines for the headline entrance; joined with a space in static HTML. */
  lines: string[]
  lead: string
  sections: Section[]
  faq?: { id: string; heading: string; items: Faq[] }
}

export const isExternal = (href: string) => /^https?:\/\//.test(href)
export const inlineText = (parts: Inline[]) => parts.map((p) => (typeof p === 'string' ? p : p.text)).join('')

/* ---- verification labels (also used by Home's "What the badges mean") ---------------------- */

export type VerificationStatus = 'unverified' | 'spot-checked' | 'visited'

export const VERIFICATION_LABELS: { status: VerificationStatus; label: string; text: string }[] = [
  { status: 'unverified', label: 'Unverified', text: 'Not checked yet. Hours, fee and location may be wrong, so confirm before you go.' },
  {
    status: 'spot-checked',
    label: 'Spot-checked',
    text: 'Hours, fee, time to spend and location were checked against a named source on the date shown.',
  },
  { status: 'visited', label: 'Visited', text: 'Checked in person at the place, on the date shown.' },
]

export const ESTIMATES_NOTE =
  'Travel times in a plan are estimates from the distance between areas, and fares are ranges from published auto and cab rates or our own estimate. Both are approximate: check a maps app or the driver before you travel.'

/* ---- About -------------------------------------------------------------------------------------- */

export const ABOUT: ContentPage = {
  name: 'About',
  description:
    'Who built JamSphere, how its place data is checked, what Unverified, Spot-checked and Visited mean, and answers to common questions.',
  lines: ['About JamSphere'],
  lead: 'A day planner for visitors to Jamshedpur.',
  sections: [
    {
      id: 'about-why',
      heading: 'Why it exists',
      blocks: [
        {
          kind: 'p',
          parts: [
            'You have a day in Jamshedpur and a long list of places you have never seen. Which ones fit, in what order, and are they even open? JamSphere answers that. Tell it your interests and your hours, and it builds a timed plan that respects opening times. Every place shows whether its details are verified, so you know what to trust.',
          ],
        },
        {
          kind: 'p',
          parts: [
            'I am Kritika Garg, a B.Tech CSE student at KIIT, Bhubaneswar. I built JamSphere because visitors to Jamshedpur usually get only a day or two and deserve a better plan than a list of names.',
          ],
        },
        {
          kind: 'ul',
          items: [[{ href: GITHUB_PROFILE, text: 'Kritika on GitHub' }], [{ href: LINKEDIN_PROFILE, text: 'Kritika on LinkedIn' }]],
        },
      ],
    },
    {
      id: 'about-data',
      heading: 'How the place data is collected',
      blocks: [
        {
          kind: 'p',
          parts: [
            'Every place records the source its details came from and when they were last checked. An unverified place shows that source as Details first gathered from, because nobody has checked the details against it yet. To spot-check a place, its hours, fee, time to spend and location are compared by hand with a named source, and only then is it marked Spot-checked. A value nobody has confirmed reads Not known yet; it is never guessed.',
          ],
        },
        { kind: 'p', parts: ['History and food notes appear only with a source, and say only what that source says.'] },
        { kind: 'p', parts: [ESTIMATES_NOTE] },
      ],
    },
    {
      id: 'about-labels',
      heading: 'What the labels mean',
      blocks: [{ kind: 'dl', items: VERIFICATION_LABELS.map((l) => ({ term: l.label, text: l.text })) }],
    },
    {
      id: 'about-credits',
      heading: 'Sources and photo credits',
      blocks: [
        {
          kind: 'p',
          parts: ['Checked places name the source their details were compared with, and every place story and Story chapter links to its sources.'],
        },
        {
          kind: 'p',
          parts: ['Every photo is credited where it appears, with the photographer, the licence and a link to the original when there is one.'],
        },
        {
          kind: 'p',
          parts: ['Map data © OpenStreetMap contributors. Map tiles come from MapTiler, or from OpenStreetMap when MapTiler is not set up.'],
        },
        {
          kind: 'p',
          parts: ['Fonts: Bricolage Grotesque, Instrument Sans and IBM Plex Mono, under the SIL Open Font License. Icons: Lucide, under the ISC licence.'],
        },
        { kind: 'p', parts: BACKGROUND_CREDIT_PARTS },
        {
          kind: 'p',
          parts: ['The JamSphere emblem was made with help from Claude, an AI assistant by Anthropic.'],
        },
      ],
    },
  ],
  faq: {
    id: 'about-faq',
    heading: 'Questions',
    items: [
      {
        question: 'Do I need to log in?',
        answer: ['No. There are no accounts and no login. Everything works without signing up.'],
      },
      {
        question: 'How are stops chosen?',
        answer: [
          'Places are ranked by how well they match your interests and group. The planner then tries the best of them in every order and keeps the route that fits the strongest stops into your hours, with every visit inside the place’s opening times and the slower travel estimate between stops. If the AI ranking service is down, a simpler keyword ranking is used and the plan says so.',
        ],
      },
      {
        question: 'Where does “Why this stop” come from?',
        answer: [
          'By default our own code writes it from the place data and your choices: the interests it matches, its opening hours for your slot, the fee, the travel time from the stop before, and whether we have checked the place. Those reasons say Written from our place data. When the optional AI wording is on, the stops’ own data is sent to the AI provider to reword the reason; no visitor text is sent for explanations. Those say AI-assisted, and any AI line that names another place or changes a time, fee or number is thrown away and our own reason is shown instead.',
        ],
      },
      {
        question: 'Where do Ask answers come from?',
        answer: [
          'Only from our own short notes, each with its source and the date we checked it. If no note fits, Ask says I don’t have a note on that, and may show the closest topics we do have notes on. Ask first matches the words of your question. If the words find no note, the question text is sent to Cloudflare Workers AI to be embedded (turned into numbers) and compared with our notes by meaning. JamSphere does not store or log your question, and nothing else about you is sent. ' + HISTORY_NOTE,
        ],
      },
      {
        question: 'Why is the first load slow?',
        answer: [
          'The servers run on free hosting that sleeps when nobody is using it. The first request wakes them, which can take a minute or two. After that they answer normally.',
        ],
      },
      {
        question: 'Are the places verified?',
        answer: [
          'Some are. Every place shows a label: Unverified, Spot-checked or Visited. Spot-checked and Visited places show the date of the check. For an unverified place, confirm the hours and fee before you go.',
        ],
      },
      {
        question: 'Where is my plan saved?',
        answer: [
          'On your device only, in this browser’s storage. Saved plans are not sent to our servers. You can delete them all from My plans. ' + OFFLINE_NOTE,
        ],
      },
      {
        question: 'Can I speak instead of typing?',
        answer: [
          'Yes, on Plan my day in browsers that support speech, such as Chrome. The microphone on Describe your day uses your browser’s own speech recognition. In browsers like Chrome, the audio is sent to the browser vendor’s speech service to be turned into text. JamSphere does not receive or store audio: it gets only the text, and reads it like typed words. Pick English or Hindi beside the microphone, because the browser cannot tell which one you speak: English comes back in English letters, Hindi usually comes back in Devanagari with English words also spelt in Devanagari, and JamSphere reads both, along with Hinglish.',
        ],
      },
      {
        question: 'How do I report a mistake?',
        answer: [
          'Use Report a wrong or missing answer under an Ask answer, Report a problem with this place on a place page, or Send feedback at the bottom of any page. Each opens our Google Form in a new tab with the kind of report chosen and the page, or your Ask question, filled in. Nothing is sent until you press Submit there. Reports go through Google Forms. The form has no name or email field: we collect only what you type into it. The owner of JamSphere reads every report. ' + REPORT_RETENTION + ' If you prefer GitHub, ',
          { href: ISSUES_URL, text: 'open an issue there' },
        ],
      },
    ],
  },
}

/** The closing line on About. `reportHref` is the feedback form address (src/config/reportForm.ts, type General
 * feedback, page path only); it is passed in because this file has no imports. */
export const REPORT_IT = 'Report it'
export const mistakeLine = (reportHref: string): Inline[] => [
  'Found a mistake? ',
  { href: reportHref, text: REPORT_IT },
  ', or ',
  { href: ISSUES_URL, text: 'open an issue on GitHub' },
  ' if you are a developer.',
]

/* ---- Privacy ------------------------------------------------------------------------------------ */

export const PRIVACY: ContentPage = {
  name: 'Privacy',
  description:
    'JamSphere has no accounts, no analytics and no advertising cookies. Saved plans stay on your device. What is sent to our servers, the map service and the hosts.',
  lines: ['Privacy'],
  lead: 'No accounts, no tracking. Here is what goes where, in plain words.',
  sections: [
    {
      id: 'privacy-accounts',
      heading: 'No accounts',
      blocks: [{ kind: 'p', parts: ['There is nothing to sign up for and no login. JamSphere does not ask for your name, email or phone number.'] }],
    },
    {
      id: 'privacy-device',
      heading: 'Your plans stay on your device',
      blocks: [
        {
          kind: 'p',
          parts: [
            'Plans you save, and the latest plan the planner keeps so you can come back to it, are stored in this browser on this device only. They are not sent to our servers and are not tied to you.',
          ],
        },
        { kind: 'p', parts: [OFFLINE_NOTE] },
        {
          kind: 'p',
          parts: [
            'If you tap Use my location, your position stays in your browser. Only the name of the nearest area is used, as your starting point.',
          ],
        },
        {
          kind: 'p',
          parts: [
            'A share link carries the plan inside the link itself. When someone opens it, their browser sends the plan’s places and times to our server so it can work out the day again.',
          ],
        },
      ],
    },
    {
      id: 'privacy-servers',
      heading: 'What is sent to our servers',
      blocks: [
        {
          kind: 'p',
          parts: [
            'To show places and build a plan, your browser asks the JamSphere servers. A plan request holds the date, the start and end time, the starting area, who is with you, your interests and any places you chose or left out. Nothing in it names you.',
          ],
        },
        {
          kind: 'p',
          parts: [
            'Like every website, the servers see your IP address. They use it only to limit how many requests one address can send each minute. It is kept in memory for that, and is not logged or stored.',
          ],
        },
      ],
    },
    {
      id: 'privacy-why',
      heading: 'Why this stop',
      blocks: [
        { kind: 'p', parts: ['Each stop in a plan has a short reason. By default it is written by our own code from our place data, labelled Written from our place data, and nothing leaves our servers to make it.'] },
        { kind: 'p', parts: ['We can turn on an AI option that rewords those reasons in friendlier language. When it is on, the stops’ own data (each place’s name and the reason we wrote from our data) is sent to the AI provider, Cloudflare Workers AI. No visitor text is sent for explanations: not what you typed or said in Describe your day, not your IP address. Those reasons are labelled AI-assisted, and we check them against our data before showing them.'] },
      ],
    },
    {
      id: 'privacy-ask',
      heading: 'Ask about Jamshedpur',
      blocks: [
        { kind: 'p', parts: ['A question you type on Ask is sent to our server, matched against our own short notes, and answered. JamSphere does not store or log it, does not tie it to you, and does not keep the answer on its servers. ' + HISTORY_NOTE] },
        { kind: 'p', parts: ['Our server first matches the words of your question against our notes. If the words find no note, the question text is sent to Cloudflare Workers AI to be embedded: turned into a list of numbers that we compare with our notes to find one with the same meaning. Only the question text is sent, not your IP address or anything else about you. JamSphere does not store or log the question; Cloudflare processes it under its own terms. If we switch this off, your question never leaves our server.'] },
        { kind: 'p', parts: ['When the AI wording option is on, only the matching note (our own text) is sent to Cloudflare Workers AI to be worded more plainly; your question is not part of that request. We check that wording against the note, and show the note as written if anything was added.'] },
      ],
    },
    {
      id: 'privacy-reports',
      heading: 'Reports and feedback',
      blocks: [
        { kind: 'p', parts: ['The Report and Send feedback links open our Google Form in a new tab. Reports go through Google Forms, not through JamSphere’s servers, and Google handles them under its own terms. The link fills in the kind of report and the page you were on; on Ask it also fills in your question. That text is only inside the link’s address: JamSphere does not send, store or log it, and nothing reaches the form until you press Submit there.'] },
        { kind: 'p', parts: ['The form has no name or email field. We collect only what you type into it. The owner of JamSphere reads every report. ' + REPORT_RETENTION] },
      ],
    },
    {
      id: 'privacy-voice',
      heading: 'Voice input',
      blocks: [
        { kind: 'p', parts: ['The microphone on Describe your day uses your browser’s own speech recognition. In browsers like Chrome, the audio is sent to the browser vendor’s speech service to be turned into text. JamSphere does not receive or store audio: it gets only the text, and reads it like typed words.'] },
        { kind: 'p', parts: ['Pick English or Hindi beside the microphone, because the browser cannot tell which one you speak: English comes back in English letters, Hindi usually comes back in Devanagari with English words also spelt in Devanagari, and JamSphere reads both, along with Hinglish. Only that language choice is kept on this device.'] },
      ],
    },
    {
      id: 'privacy-maps',
      heading: 'Maps',
      blocks: [
        {
          kind: 'p',
          parts: [
            'The maps load their tiles from MapTiler. Each tile request goes from your browser straight to MapTiler and includes your IP address, as every web request does. When MapTiler is not set up, the tiles come from OpenStreetMap instead.',
          ],
        },
      ],
    },
    {
      id: 'privacy-hosts',
      heading: 'Hosting',
      blocks: [
        {
          kind: 'p',
          parts: [
            'The website is served by Cloudflare Pages, and the servers run on Render. Both see your IP address and what your browser asked for, as any web host does.',
          ],
        },
      ],
    },
    {
      id: 'privacy-cookies',
      heading: 'No analytics or advertising cookies',
      blocks: [{ kind: 'p', parts: ['JamSphere uses no analytics, no advertising and no tracking cookies.'] }],
    },
    {
      id: 'privacy-delete',
      heading: 'Delete your saved plans',
      blocks: [
        {
          kind: 'p',
          parts: [
            'Open ',
            { href: '/saved', text: 'My plans' },
            ' and choose Delete all my saved plans. It removes every saved plan and the latest plan the planner kept on this device. Clearing this site’s data in your browser settings does the same.',
          ],
        },
      ],
    },
    {
      id: 'privacy-contact',
      heading: 'Contact',
      blocks: [{ kind: 'p', parts: ['Questions about privacy? ', { href: ISSUES_URL, text: 'Open an issue on GitHub' }, '.'] }],
    },
  ],
}

/* ---- Home description --------------------------------------------------------------------------- */

/** Place count rounded down to the nearest ten, so the claim stays true as the list changes. */
export const roundedDown = (n: number) => Math.floor(n / 10) * 10

export function homeDescription(placeCount: number): string {
  return `Plan one day in Jamshedpur: pick your interests and hours and get a timed route that respects opening times. ${roundedDown(placeCount)}+ places, free, no login.`
}

/* ---- breadcrumbs -------------------------------------------------------------------------------- */

export interface Crumb {
  name: string
  /** Path; the last crumb is the current page. */
  path: string
}

export const placeCrumbs = (place: { id: string; name: string }): Crumb[] => [
  { name: 'Home', path: '/' },
  { name: 'Discover', path: '/discover' },
  { name: place.name, path: `/places/${place.id}` },
]

export const chapterCrumbs = (chapter: { chapter_id: string; title: string }): Crumb[] => [
  { name: 'Home', path: '/' },
  { name: 'Story', path: '/story' },
  { name: chapter.title, path: `/story/${chapter.chapter_id}` },
]

/* ---- JSON-LD: real data only, never hours, fees or verification claims ------------------------- */

type Json = Record<string, unknown>
const abs = (siteUrl: string, path: string) => siteUrl + (path === '/' ? '/' : path)

export function websiteLd(siteUrl: string): Json {
  return { '@context': 'https://schema.org', '@type': 'WebSite', name: 'JamSphere', url: abs(siteUrl, '/'), inLanguage: 'en-IN' }
}

export function breadcrumbLd(siteUrl: string, crumbs: Crumb[]): Json {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: abs(siteUrl, c.path) })),
  }
}

export function articleLd(siteUrl: string, chapter: { chapter_id: string; title: string }): Json {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: chapter.title,
    url: abs(siteUrl, `/story/${chapter.chapter_id}`),
    mainEntityOfPage: abs(siteUrl, `/story/${chapter.chapter_id}`),
    inLanguage: 'en-IN',
    author: { '@type': 'Person', name: AUTHOR.name, url: abs(siteUrl, AUTHOR.path) },
  }
}

export function attractionLd(
  siteUrl: string,
  place: { id: string; name: string; area?: string | null; lat?: number | null; lng?: number | null },
): Json {
  const ld: Json = { '@context': 'https://schema.org', '@type': 'TouristAttraction', name: place.name, url: abs(siteUrl, `/places/${place.id}`) }
  if (place.area) ld.address = place.area
  if (typeof place.lat === 'number' && typeof place.lng === 'number' && Number.isFinite(place.lat) && Number.isFinite(place.lng))
    ld.geo = { '@type': 'GeoCoordinates', latitude: place.lat, longitude: place.lng }
  return ld
}

export function faqLd(items: Faq[]): Json {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: { '@type': 'Answer', text: inlineText(f.answer) },
    })),
  }
}

/** JSON for a <script type="application/ld+json"> block: "<" escaped so text can never close the tag. */
export function ldScript(data: Json): string {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`
}
