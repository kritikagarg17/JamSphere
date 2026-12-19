import { Mic, MicOff, RotateCcw, Square } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import {
  getRecognizer,
  listen,
  loadLang,
  otherLang,
  saveLang,
  type ListenProblem,
  type RecognizerCtor,
  type SpeechLang,
} from '../../lib/speech'
import { ICON } from '../icons'

const NAMES: Record<SpeechLang, { short: string; long: string; spoken: string; tag: string }> = {
  'en-IN': { short: 'EN', long: 'English', spoken: 'English', tag: 'en' },
  'hi-IN': { short: 'हिन्दी', long: 'हिन्दी', spoken: 'Hindi', tag: 'hi' },
}

const MESSAGES: Record<ListenProblem, string> = {
  denied: 'The microphone is blocked for this site. Allow it in your browser’s site settings, or type instead.',
  'no-speech': 'Didn’t hear anything.',
  empty: 'Heard something, but no words came back.',
  network: 'Speech needs the internet: the browser sends it to its speech service. Check your connection, or type instead.',
  timeout: 'Stopped listening after 15 seconds without catching any words. Try again, or type instead.',
  'no-mic': 'No microphone was found on this device. Type instead.',
  language: 'This browser cannot listen in that language. Try the other one, or type instead.',
  failed: 'Speech input did not start. Try again, or type instead.',
}
/** Problems where trying the other language may help. */
const RETRY_OTHER: ListenProblem[] = ['no-speech', 'empty', 'language']

type State = { kind: 'idle' } | { kind: 'listening' } | { kind: 'problem'; problem: ListenProblem } | { kind: 'heard'; text: string }

/**
 * Microphone button and EN / हिन्दी switch for "Describe your day". The transcript is handed to onTranscript,
 * which reads it the same way as typed words; nothing is applied to the form here.
 * Renders nothing where the browser has no speech recognition.
 */
export function VoiceInput({
  onTranscript,
  disabled = false,
  recognizer = getRecognizer(),
}: {
  onTranscript: (text: string) => void
  disabled?: boolean
  recognizer?: RecognizerCtor | null
}) {
  const [lang, setLang] = useState<SpeechLang>(() => loadLang())
  const [state, setState] = useState<State>({ kind: 'idle' })
  const session = useRef<ReturnType<typeof listen> | null>(null)
  const id = useId()

  useEffect(() => () => session.current?.cancel(), [])

  if (!recognizer) return null
  const Ctor = recognizer
  const listening = state.kind === 'listening'

  function choose(next: SpeechLang) {
    setLang(next)
    saveLang(next)
  }

  async function start(withLang: SpeechLang) {
    session.current?.cancel()
    const s = listen(Ctor, withLang)
    session.current = s
    setState({ kind: 'listening' })
    const r = await s.done
    if (session.current !== s) return
    session.current = null
    if (r.kind === 'cancelled') setState({ kind: 'idle' })
    else if (r.kind === 'problem') setState({ kind: 'problem', problem: r.problem })
    else {
      setState({ kind: 'heard', text: r.text })
      onTranscript(r.text)
    }
  }

  function toggle() {
    if (listening) session.current?.stop()
    else void start(lang)
  }

  function retryOther() {
    const next = otherLang(lang)
    choose(next)
    void start(next)
  }

  const other = NAMES[otherLang(lang)]
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={toggle}
          disabled={disabled && !listening}
          aria-describedby={`${id}-status`}
          className={`voice-mic inline-flex min-h-11 items-center gap-2 rounded-full border px-4 font-semibold shadow-soft disabled:opacity-70 ${
            listening ? 'border-leaf-deep bg-leaf-deep text-white' : 'border-leaf bg-white text-leaf-deep hover:bg-leaf-soft'
          }`}
        >
          {listening ? <Square {...ICON} size={16} fill="currentColor" /> : <Mic {...ICON} />}
          {listening ? 'Stop listening' : 'Speak instead'}
        </button>
        <div role="group" aria-label="Speech language" className="inline-flex rounded-full border border-sepia/30 bg-white p-0.5">
          {(['en-IN', 'hi-IN'] as SpeechLang[]).map((l) => (
            <button
              key={l}
              type="button"
              lang={NAMES[l].tag}
              aria-pressed={lang === l}
              disabled={listening}
              onClick={() => choose(l)}
              className={`voice-lang min-h-11 min-w-11 rounded-full px-3 text-sm font-semibold ${
                lang === l ? 'bg-leaf-soft text-leaf-deep' : 'text-sepia hover:text-ink'
              }`}
            >
              {NAMES[l].short}
            </button>
          ))}
        </div>
      </div>

      <div id={`${id}-status`} role="status" className="flex flex-col gap-2 empty:hidden">
        {listening && (
          <p className="flex items-center gap-2 font-mono text-xs text-leaf-deep">
            <span aria-hidden className="inline-block size-2 rounded-full bg-signal" />
            Listening in {NAMES[lang].spoken}. Speak now; tap Stop listening when you’re done.
          </p>
        )}
        {state.kind === 'heard' && <p className="font-mono text-xs text-sepia">Heard you. Check the words below, then fill the form.</p>}
      </div>
      {state.kind === 'problem' && (
        <div role="alert" className="flex flex-col items-start gap-2 rounded-2xl border border-signal/30 bg-card p-3 text-sm text-ink">
          <p className="flex gap-2">
            <MicOff {...ICON} size={18} className="mt-px shrink-0 text-signal" />
            {MESSAGES[state.problem]}
          </p>
          {RETRY_OTHER.includes(state.problem) && (
            <button
              type="button"
              onClick={retryOther}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-leaf bg-white px-3 font-semibold text-leaf-deep hover:bg-leaf-soft"
            >
              <RotateCcw {...ICON} size={16} />
              Didn’t catch that? Try <span lang={other.tag}>{other.long}</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}
