import { Check, CloudOff, MessageSquareText, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router'
import { ApiError, UNREACHABLE, type ApiClient, type ParseChip, type ParseResult } from '../../lib/api'
import { applyChips, chipKey, DESCRIBE_MAX } from '../../lib/describe'
import { readDescribe, writeDescribe } from '../../lib/historyEntry'
import { DESCRIBE_OFFLINE, isOffline, useOnline } from '../../lib/online'
import type { PlanForm } from '../../lib/planForm'
import type { RecognizerCtor } from '../../lib/speech'
import { ICON } from '../icons'
import { Skeleton } from '../Skeleton'
import { VoiceInput } from './VoiceInput'

type State =
  | { kind: 'idle' }
  | { kind: 'empty' }
  | { kind: 'loading' }
  | { kind: 'failed'; message: string }
  | { kind: 'done'; result: ParseResult; removed: string[] }

/** The visitor's own word, in its script and language, beside what it was read as. */
function Source({ text, lang }: { text: string; lang: string | null }) {
  return (
    <span lang={lang ?? undefined} className="describe-source font-mono text-xs text-sepia">
      {text}
    </span>
  )
}

function Words({ title, items }: { title: string; items: { word: string; lang: string | null }[] }) {
  if (!items.length) return null
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-sm font-semibold text-sepia">{title}</h3>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((w) => (
          <li key={w.word} lang={w.lang ?? undefined} className="describe-word inline-flex min-h-7 items-center rounded-full border border-dashed border-sepia/40 px-2.5 font-mono text-xs leading-5 text-ink">
            {w.word}
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * "Describe your day": a sentence in English, Hindi or Hinglish becomes editable chips through
 * POST /api/parse-query, and only fills the form when the visitor says so. It never builds the plan itself.
 */
interface Props {
  client: Pick<ApiClient, 'parseQuery'>
  form: PlanForm
  onApply: (next: PlanForm, summary: string) => void
  /** Speech recognizer for the microphone; defaults to the browser's own. Tests pass a fake. */
  recognizer?: RecognizerCtor | null
}

export function DescribeDay(props: Props) {
  // Each history entry of /plan starts from what that entry holds.
  const { key } = useLocation()
  return <Describe key={key} {...props} />
}

/** The last reading this history entry holds (Back, Forward, reload): shown again without calling the server. */
function restore() {
  const e = readDescribe(DESCRIBE_MAX)
  return e && { text: e.text, state: { kind: 'done', result: e.result, removed: e.removed } as State }
}

function Describe({ client, form, onApply, recognizer }: Props) {
  const [restored] = useState(restore)
  const [text, setText] = useState(restored?.text ?? '')
  const [state, setState] = useState<State>(restored?.state ?? { kind: 'idle' })
  const [read_, setRead] = useState(restored?.text ?? '')
  const inflight = useRef<AbortController | null>(null)
  const id = useId()
  const hintId = `${id}-hint`
  const msgId = `${id}-msg`
  const online = useOnline()

  async function read(e?: FormEvent, said?: string) {
    e?.preventDefault()
    const words = said ?? text
    if (isOffline()) return
    if (!words.trim()) {
      setState({ kind: 'empty' })
      return
    }
    inflight.current?.abort()
    const ctl = new AbortController()
    inflight.current = ctl
    // New words replace the kept reading at once: a failed or rate-limited reading leaves nothing behind.
    writeDescribe(null)
    setRead(words)
    setState({ kind: 'loading' })
    try {
      const result = await client.parseQuery(words, ctl.signal)
      setState({ kind: 'done', result, removed: [] })
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return
      const message = isOffline()
        ? DESCRIBE_OFFLINE
        : err instanceof ApiError && err.status === 429
          ? 'That was a lot of sentences in a minute. Wait a moment, then try again; your words are kept.'
          : err instanceof ApiError && err.code === UNREACHABLE
            ? 'JamSphere cannot reach its server right now. Your words are kept; try again, or fill the form yourself.'
            : 'Something went wrong while reading that. Your words are kept; try again.'
      setState({ kind: 'failed', message })
    }
  }

  // Only a finished reading is kept, with the chips the visitor took off.
  useEffect(() => {
    if (state.kind === 'done') writeDescribe({ text: read_, result: state.result, removed: state.removed })
  }, [state, read_])

  const done = state.kind === 'done' ? state : null
  const kept: ParseChip[] = done ? done.result.chips.filter((c) => !done.removed.includes(chipKey(c))) : []
  const formChips = kept.filter((c) => c.use === 'form')
  const noted = kept.filter((c) => c.use === 'noted')

  function remove(c: ParseChip) {
    setState((s) => (s.kind === 'done' ? { ...s, removed: [...s.removed, chipKey(c)] } : s))
  }

  function apply() {
    if (!done) return
    const next = applyChips(form, formChips, done.result.declined)
    onApply(next, `Form filled from your words: ${formChips.map((c) => c.label).join(', ')}. Check it, then build your day.`)
  }

  return (
    <section aria-labelledby={`${id}-title`} className="paper-card flex flex-col gap-3 rounded-[1.75rem] border border-sepia/10 p-4 shadow-soft print:hidden">
      <h2 id={`${id}-title`} className="flex items-center gap-2 font-display text-xl font-bold tracking-[-0.02em] text-leaf-deep">
        <MessageSquareText {...ICON} />
        Describe your day
      </h2>
      <form onSubmit={read} className="flex flex-col gap-2" noValidate>
        <label htmlFor={`${id}-text`} className="sr-only">
          Describe your day in your own words
        </label>
        <textarea
          id={`${id}-text`}
          value={text}
          maxLength={DESCRIBE_MAX}
          rows={2}
          onChange={(e) => {
            setText(e.target.value)
            if (state.kind === 'empty') setState({ kind: 'idle' })
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void read()
            }
          }}
          aria-describedby={`${hintId}${state.kind === 'empty' ? ` ${msgId}` : ''}`}
          aria-invalid={state.kind === 'empty' || undefined}
          placeholder="Lakes with the kids on Sunday morning, no entry fee"
          className="describe-input min-h-20 w-full resize-y rounded-2xl border border-sepia/30 bg-white px-3 py-2 text-ink placeholder:text-sepia/80"
        />
        <VoiceInput
          {...(recognizer !== undefined && { recognizer })}
          disabled={state.kind === 'loading' || !online}
          onTranscript={(said) => {
            const t = said.slice(0, DESCRIBE_MAX)
            setText(t)
            void read(undefined, t)
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p id={hintId} className="font-mono text-xs text-sepia">
            English, <span lang="hi">हिंदी</span> or Hinglish · {text.length}/{DESCRIBE_MAX}
          </p>
          <button
            type="submit"
            disabled={state.kind === 'loading' || !online}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-leaf px-4 font-semibold text-white shadow-soft hover:bg-leaf-deep disabled:opacity-70"
          >
            {state.kind === 'loading' ? 'Reading…' : 'Read my words'}
          </button>
        </div>
        {!online && (
          <p role="status" className="flex items-center gap-2 text-sm font-medium text-ink">
            <CloudOff {...ICON} size={16} className="shrink-0 text-signal" />
            {DESCRIBE_OFFLINE}
          </p>
        )}
        {state.kind === 'empty' && (
          <p id={msgId} role="alert" className="text-sm text-signal">
            Type a few words about your day first, for example: hills and a lake, with friends, four hours.
          </p>
        )}
      </form>

      <div aria-live="polite" aria-busy={state.kind === 'loading'} className="flex flex-col gap-3 empty:hidden">
        {state.kind === 'loading' && (
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-11 w-24 rounded-full" label="Reading your words" />
            <Skeleton className="h-11 w-32 rounded-full" />
            <Skeleton className="h-11 w-20 rounded-full" />
          </div>
        )}
        {state.kind === 'failed' && (
          <p role="alert" className="flex gap-2 rounded-2xl border border-signal/30 bg-card p-3 text-ink">
            <CloudOff {...ICON} className="mt-0.5 shrink-0 text-signal" />
            {state.message}
          </p>
        )}
        {done && (
          <>
            {done.result.truncated && (
              <p className="text-sm text-sepia">That was long, so only the first {DESCRIBE_MAX} characters were read.</p>
            )}
            {formChips.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <h3 className="font-semibold text-ink">I understood</h3>
                <ul className="flex flex-wrap gap-2">
                  {formChips.map((c) => (
                    <li key={chipKey(c)}>
                      <button
                        type="button"
                        onClick={() => remove(c)}
                        className="describe-chip inline-flex min-h-11 items-center gap-2 rounded-full border border-leaf/30 bg-leaf-soft py-1 pr-2 pl-3 text-left text-sm leading-5 font-medium text-leaf-deep hover:border-leaf"
                      >
                        <span className="flex flex-col">
                          <span>
                            <span className="sr-only">Remove </span>
                            {c.label}
                          </span>
                          <Source text={c.source} lang={c.lang} />
                        </span>
                        <X {...ICON} size={16} className="shrink-0" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {noted.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <h3 className="text-sm font-semibold text-sepia">Noted, but the planner can't use it yet</h3>
                <ul className="flex flex-wrap gap-2">
                  {noted.map((c) => (
                    <li key={chipKey(c)} className="describe-chip inline-flex min-h-11 flex-col justify-center rounded-full border border-steel/30 bg-steel-soft px-3 py-1 text-sm leading-5 text-ink">
                      <span>{c.label}</span>
                      <Source text={c.source} lang={c.lang} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {done.result.declined.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <h3 className="text-sm font-semibold text-sepia">You said no to</h3>
                <ul className="flex flex-wrap gap-2">
                  {done.result.declined.map((d) => (
                    <li key={`${d.field}:${d.value}`} className="describe-chip inline-flex min-h-11 flex-col justify-center rounded-full border border-sepia/30 bg-card px-3 py-1 text-sm leading-5 text-ink">
                      <span className="line-through decoration-signal decoration-2">{d.label}</span>
                      <Source text={d.source} lang={d.lang} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!formChips.length && (
              <p className="rounded-2xl border border-sepia/20 bg-card p-3 text-ink">
                {done.result.prompt ?? 'Nothing left to fill in. Tell me what you would like to see, who is with you or how many hours you have.'}
              </p>
            )}
            <Words title="Words I skipped" items={done.result.ignored} />
            {formChips.length > 0 && (
              <button
                type="button"
                onClick={apply}
                className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-full border border-leaf bg-white px-4 font-semibold text-leaf-deep hover:bg-leaf-soft"
              >
                <Check {...ICON} size={18} />
                Fill the form
              </button>
            )}
          </>
        )}
      </div>
    </section>
  )
}
