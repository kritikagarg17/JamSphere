import { ChevronDown, CircleAlert, CloudOff, ExternalLink, Send } from 'lucide-react'
import { createContext, useContext, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { Card } from '../components/Card'
import { ASK_REPORT_HINT, ReportLink } from '../components/ReportLink'
import { ICON } from '../components/icons'
import { SketchPlaceholder } from '../components/SketchPlaceholder'
import { ASK_EXAMPLES, ASK_MAX_CHARS } from '../content/ask'
import { HISTORY_NOTE } from '../content/site'
import { api as defaultApi, ApiError, UNREACHABLE, type ApiClient, type AskNearNote, type AskNote, type AskResponse } from '../lib/api'
import { readAsk, writeAsk } from '../lib/historyEntry'
import { ASK_OFFLINE, isOffline, useOnline } from '../lib/online'
import { useReducedMotion } from '../lib/motion'
import { Page } from './Page'

type Status =
  | { kind: 'idle' }
  | { kind: 'loading'; question: string }
  | { kind: 'done'; question: string; data: AskResponse }
  | { kind: 'failed'; question: string; message: string }

export const ASK_FAILED = 'The JamSphere server is not answering, so Ask cannot look through the notes right now. Try again in a minute.'
export const ASK_BUSY = 'That is a lot of questions in one minute. Wait a moment, then ask again.'

function failure(e: unknown): string {
  if (isOffline()) return ASK_OFFLINE
  if (e instanceof ApiError) {
    if (e.code === UNREACHABLE) return ASK_FAILED
    if (e.status === 429) return ASK_BUSY
    if (e.status === 400) return e.message
  }
  return ASK_FAILED
}

/** Links with a readable label each; older API answers without source_links fall back to "Source n". */
function links(note: AskNote) {
  if (note.source_links?.length) return note.source_links
  return [...new Set(note.sources)].map((url, i) => ({ url, label: `Source ${i + 1}` }))
}

/** Which "Show full note" panels and which "Closest topics" button are open: kept with the answer in this tab's history. */
interface PanelState {
  full: string[]
  toggleFull: (key: string) => void
  near: string | null
  setNear: (id: string | null) => void
}
const Panels = createContext<PanelState>({ full: [], toggleFull: () => {}, near: null, setNear: () => {} })

/** "Show full note": the whole note as written, one tap away from the short answer. */
function FullNote({ note, always = false, slot }: { note: AskNote; always?: boolean; slot: string }) {
  const panels = useContext(Panels)
  const key = `${slot}:${note.id}`
  const open = panels.full.includes(key)
  const id = useId()
  if (!always && (note.excerpt || note.text) === note.text) return null
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => panels.toggleFull(key)}
        className="inline-flex min-h-11 w-fit items-center gap-1 rounded-xl text-sm font-medium text-leaf-deep underline decoration-leaf/40 underline-offset-4 hover:decoration-leaf focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf"
      >
        {open ? 'Hide full note' : 'Show full note'}
        <ChevronDown {...ICON} size={16} className={open ? 'rotate-180 transition-transform' : 'transition-transform'} />
      </button>
      <p id={id} hidden={!open} className="rounded-xl border border-sepia/15 bg-white px-3 py-2 text-sm leading-relaxed text-ink">
        {note.text}
      </p>
    </div>
  )
}

function NoteMeta({ note }: { note: AskNote }) {
  return (
    <div className="flex flex-col gap-2 border-t border-sepia/15 pt-3">
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-sepia">{note.checked}</p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1" aria-label="Sources">
        {links(note).map((src) => (
          <li key={src.url}>
            <a
              href={src.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1 text-sm text-leaf-deep underline decoration-leaf/40 underline-offset-4 hover:decoration-leaf"
            >
              {src.label}
              <ExternalLink {...ICON} size={14} />
              <span className="sr-only"> (source, opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
      {note.caution && (
        <p className="flex items-start gap-2 rounded-xl bg-leaf-soft px-3 py-2 text-sm text-ink">
          <CircleAlert {...ICON} size={18} className="mt-0.5 shrink-0 text-leaf-deep" />
          {note.caution}
        </p>
      )}
    </div>
  )
}

/** The only links an answer may carry, by exact path. Labels are ours, never the API's. */
const ASK_LINKS: Record<string, string> = { '/discover': 'Discover', '/plan': 'Plan my day' }

/** The allowed internal links in a response, in order, each once; unknown, external or malformed entries are dropped. */
function askLinks(links: unknown): { to: string; label: string }[] {
  if (!Array.isArray(links)) return []
  const seen = new Set<string>()
  const out: { to: string; label: string }[] = []
  for (const link of links) {
    const to = link && typeof link === 'object' ? (link as { to?: unknown }).to : undefined
    if (typeof to !== 'string' || !Object.hasOwn(ASK_LINKS, to) || seen.has(to)) continue
    seen.add(to)
    out.push({ to, label: ASK_LINKS[to] })
  }
  return out
}

function AskLinks({ links }: { links: { to: string; label: string }[] }) {
  return (
    <nav aria-label="Where to find places" className="flex flex-wrap gap-3">
      {links.map((l) => (
        <Link
          key={l.to}
          to={l.to}
          className="inline-flex min-h-11 items-center rounded-full bg-leaf px-5 font-medium text-white hover:bg-leaf-deep"
        >
          {l.label}
        </Link>
      ))}
    </nav>
  )
}

export const ASK_REPORT_LABEL = 'Report a wrong or missing answer'

/** Under every answer: report it through the feedback form, with the question filled in (only in the link). */
function AskReport({ question }: { question: string }) {
  return (
    <ReportLink
      type="Wrong answer from Ask"
      context={question}
      label={ASK_REPORT_LABEL}
      hint={ASK_REPORT_HINT}
      className="border-t border-sepia/15 pt-3"
    />
  )
}

export const NEAR_HEADING = 'Closest topics we have notes on'

/** No note answers the question, but a few came close: one button per topic, each opening that note's own short
 * answer (verbatim). Says plainly that these are not an answer to what was asked. */
function NearTopics({ near }: { near: AskNearNote[] }) {
  const { near: open, setNear } = useContext(Panels)
  const headingId = useId()
  const panelId = useId()
  const shown = near.find((n) => n.id === open)
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 border-t border-sepia/15 pt-4">
      <h3 id={headingId} className="font-mono text-xs uppercase tracking-[0.14em] text-sepia">
        {NEAR_HEADING}
      </h3>
      <p className="text-sm text-sepia">They may not answer your question, but here is what we do know.</p>
      <ul className="flex flex-wrap gap-2">
        {near.map((n) => (
          <li key={n.id}>
            <button
              type="button"
              aria-expanded={open === n.id}
              aria-controls={panelId}
              onClick={() => setNear(open === n.id ? null : n.id)}
              className={`min-h-11 rounded-full border px-4 py-2 text-sm font-medium ${
                open === n.id ? 'border-leaf bg-leaf text-white' : 'border-leaf/30 bg-leaf-soft text-leaf-deep hover:border-leaf'
              }`}
            >
              {n.label}
            </button>
          </li>
        ))}
      </ul>
      <div id={panelId} aria-live="polite">
        {shown && (
          <div className="flex flex-col gap-3 rounded-2xl border border-sepia/15 bg-white p-4">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-sepia">From our note on {shown.label}</p>
            <p className="text-ink">{shown.excerpt || shown.text}</p>
            <NoteMeta note={shown} />
            <FullNote note={shown} slot="near" />
          </div>
        )}
      </div>
    </section>
  )
}

function Answer({ status }: { status: Status }) {
  if (status.kind === 'idle')
    return (
      <div className="flex flex-col items-center gap-3 py-4 text-center">
        <SketchPlaceholder variant="roundabout" className="w-full max-w-[15rem]" />
        <p className="max-w-xs text-sepia">Ask about getting here, the seasons, Founder’s Day, a few main sights or who to call in an emergency.</p>
      </div>
    )
  if (status.kind === 'loading')
    return (
      <div className="flex flex-col items-center gap-3 py-4 text-center">
        <SketchPlaceholder variant="steelworks" className="w-full max-w-[15rem]" />
        <p className="font-mono text-sm text-sepia">Looking through our notes…</p>
      </div>
    )
  const asked = (
    <p className="font-mono text-sm text-sepia">
      <span className="sr-only">You asked: </span>“{status.question}”
    </p>
  )
  if (status.kind === 'failed')
    return (
      <div className="flex flex-col gap-3">
        {asked}
        <p role="alert" className="flex gap-2 rounded-2xl border border-signal/30 bg-white p-4 text-ink">
          <CloudOff {...ICON} className="mt-0.5 shrink-0 text-signal" />
          {status.message}
        </p>
      </div>
    )
  const { data } = status
  const links = data.status === 'no_note' ? askLinks(data.links) : []
  if (data.status === 'no_note' && links.length > 0)
    return (
      <div className="flex flex-col gap-3">
        {asked}
        <p className="font-display text-2xl font-bold tracking-tight text-leaf-deep">{data.answer}</p>
        <AskLinks links={links} />
        <AskReport question={status.question} />
      </div>
    )
  if (data.status === 'no_note')
    return (
      <div className="flex flex-col gap-3">
        {asked}
        <p className="font-display text-2xl font-bold tracking-tight text-leaf-deep">{data.answer}</p>
        <p className="text-sepia">
          We answer only from notes we have checked, so we would rather say so than guess. Try one of the questions here, or{' '}
          <Link to="/plan" className="text-leaf-deep underline underline-offset-4">plan your day</Link>.
        </p>
        {data.near && data.near.length > 0 && <NearTopics near={data.near} />}
        <AskReport question={status.question} />
      </div>
    )
  const [top, ...more] = data.notes
  return (
    <div className="flex flex-col gap-4">
      {asked}
      <div className="flex flex-col gap-3">
        <p className="text-[1.05rem] leading-relaxed text-ink">{data.answer}</p>
        <p className="font-mono text-xs text-sepia">
          {data.ai.used ? 'AI-assisted wording of our note, checked against it' : 'From our notes, as written'}
        </p>
        <NoteMeta note={top} />
        <FullNote note={top} always={data.ai.used} slot="top" />
      </div>
      {more.map((note) => (
        <div key={note.id} className="flex flex-col gap-3 rounded-2xl border border-sepia/15 bg-white p-4">
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-sepia">Also in our notes</p>
          <p className="text-ink">{note.excerpt || note.text}</p>
          <NoteMeta note={note} />
          <FullNote note={note} slot="more" />
        </div>
      ))}
      <AskReport question={status.question} />
    </div>
  )
}

/** Ask about Jamshedpur: answers only from our checked notes (services/core-api/data/local_notes.csv). */
export function Ask({ client = defaultApi }: { client?: Pick<ApiClient, 'ask'> }) {
  // A new history entry for /ask (for example the nav link while on /ask) starts from what that entry holds.
  const { key } = useLocation()
  return <AskPage key={key} client={client} />
}

/** The last answer this history entry holds, read once: Back, Forward and reload show it without asking again. */
function restore() {
  const e = readAsk(ASK_MAX_CHARS)
  return e && { input: e.input, status: { kind: 'done', question: e.question, data: e.data } as Status, full: e.full, near: e.near }
}

function AskPage({ client }: { client: Pick<ApiClient, 'ask'> }) {
  const [restored] = useState(restore)
  const [question, setQuestion] = useState(restored?.input ?? '')
  const [status, setStatus] = useState<Status>(restored?.status ?? { kind: 'idle' })
  const [asked, setAsked] = useState(restored?.input ?? '')
  const [full, setFull] = useState<string[]>(restored?.full ?? [])
  const [near, setNear] = useState<string | null>(restored?.near ?? null)
  const fromHistory = useRef(restored !== null)
  const inputId = useId()
  const hintId = useId()
  const ctl = useRef<AbortController | null>(null)

  const answerRef = useRef<HTMLElement | null>(null)
  const reduce = useReducedMotion()

  useEffect(() => () => ctl.current?.abort(), [])
  // On a phone the answer sits below the examples: bring it into view once it arrives.
  // A restored answer is not new: the router puts the scroll back where it was.
  useEffect(() => {
    if (status.kind !== 'done' && status.kind !== 'failed') return
    if (fromHistory.current) {
      fromHistory.current = false
      return
    }
    const el = answerRef.current
    if (!el || typeof el.scrollIntoView !== 'function') return
    const r = el.getBoundingClientRect()
    if (r.top < 0 || r.top > window.innerHeight * 0.6) el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
  }, [status.kind, reduce])

  async function ask(text: string) {
    const q = text.trim().replace(/\s+/g, ' ')
    if (!q || status.kind === 'loading' || isOffline()) return
    ctl.current?.abort()
    const c = new AbortController()
    ctl.current = c
    // The new question replaces the stored one at once: a failed or rate-limited ask leaves nothing behind.
    writeAsk(null)
    setAsked(text)
    setFull([])
    setNear(null)
    setStatus({ kind: 'loading', question: q })
    try {
      const data = await client.ask(q, c.signal)
      if (!c.signal.aborted) setStatus({ kind: 'done', question: q, data })
    } catch (e) {
      if ((e as Error)?.name === 'AbortError' || c.signal.aborted) return
      setStatus({ kind: 'failed', question: q, message: failure(e) })
    }
  }

  // Only a finished answer is kept, with the panels as they are now.
  useEffect(() => {
    if (status.kind === 'done') writeAsk({ input: asked, question: status.question, data: status.data, full, near })
  }, [status, asked, full, near])

  const panels: PanelState = {
    full,
    toggleFull: (k) => setFull((f) => (f.includes(k) ? f.filter((x) => x !== k) : [...f, k])),
    near,
    setNear,
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    void ask(question)
  }

  const left = ASK_MAX_CHARS - question.length
  const busy = status.kind === 'loading'
  const online = useOnline()
  return (
    <Page lines={['Ask about', 'Jamshedpur']} lead="Short answers from notes we checked ourselves, each with its source. If we have no note on it, we say so.">
      <div className="grid grid-cols-1 gap-5 pb-8 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:items-start">
        <Card className="flex min-w-0 flex-col gap-5">
          <form onSubmit={onSubmit} className="flex flex-col gap-3">
            <label htmlFor={inputId} className="font-semibold text-ink">
              Your question
            </label>
            <div className="flex gap-2">
              <input
                id={inputId}
                type="text"
                value={question}
                maxLength={ASK_MAX_CHARS}
                onChange={(e) => setQuestion(e.target.value)}
                aria-describedby={hintId}
                autoComplete="off"
                enterKeyHint="send"
                placeholder="When is the best time to visit?"
                className="min-h-12 min-w-0 flex-1 rounded-full border border-sepia/30 bg-white px-4 text-ink placeholder:text-sepia/80"
              />
              <button
                type="submit"
                disabled={busy || !online || !question.trim()}
                className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full bg-leaf px-5 font-semibold text-white hover:bg-leaf-deep disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Send {...ICON} size={18} />
                Ask
              </button>
            </div>
            <p id={hintId} className="font-mono text-xs text-sepia">
              English, Hindi or Hinglish, up to {ASK_MAX_CHARS} characters. Not stored on our servers.
            </p>
            {!online && (
              <p role="status" className="flex items-center gap-2 text-sm font-medium text-ink">
                <CloudOff {...ICON} size={16} className="shrink-0 text-signal" />
                {ASK_OFFLINE}
              </p>
            )}
            {left <= 40 && (
              <p aria-live="polite" className="font-mono text-xs text-sepia">
                {left} characters left
              </p>
            )}
          </form>
          <div className="flex flex-col gap-2">
            <h2 className="font-mono text-xs uppercase tracking-[0.14em] text-sepia">Try one of these</h2>
            <ul className="flex flex-wrap gap-2">
              {ASK_EXAMPLES.map((ex) => (
                <li key={ex.question} className="max-w-full">
                  <button
                    type="button"
                    disabled={busy || !online}
                    onClick={() => {
                      setQuestion(ex.question)
                      void ask(ex.question)
                    }}
                    className="min-h-11 max-w-full rounded-full border border-leaf/30 bg-leaf-soft px-3 py-2 text-left text-sm font-medium text-leaf-deep hover:border-leaf disabled:opacity-60"
                  >
                    {ex.question}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-sm text-sepia">
            Answers come only from our notes, never from the open web. JamSphere does not store or log your question. {HISTORY_NOTE}{' '}
            <Link to="/privacy" className="text-leaf-deep underline underline-offset-4">Privacy</Link>
          </p>
        </Card>
        <Card as="section" ref={answerRef} aria-labelledby={`${inputId}-answer`} aria-busy={busy} className="min-h-64 min-w-0 scroll-mt-4">
          <h2 id={`${inputId}-answer`} className="sr-only">
            Answer
          </h2>
          <div aria-live="polite">
            <Panels.Provider value={panels}>
              <Answer status={status} />
            </Panels.Provider>
          </div>
        </Card>
      </div>
    </Page>
  )
}
