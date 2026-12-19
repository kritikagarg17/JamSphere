/**
 * Voice input through the browser's own speech recognition (Web Speech API). No library, no audio handled here:
 * the browser records and transcribes (in Chrome, on the browser vendor's speech service) and hands back text.
 * The browser cannot tell which language is spoken, so the visitor picks English (en-IN) or Hindi (hi-IN).
 */

export type SpeechLang = 'en-IN' | 'hi-IN'
export const SPEECH_LANGS: SpeechLang[] = ['en-IN', 'hi-IN']
export const LANG_KEY = 'jamsphere.voiceLang'
/** Stop listening if no final result has come back by then. */
export const LISTEN_TIMEOUT_MS = 15_000

/** The part of SpeechRecognition this app uses, so a fake can stand in for it in tests. */
export interface Recognizer {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
export type RecognizerCtor = new () => Recognizer

/** The browser's recognizer class, or null where speech recognition is not supported (Firefox, most desktop Safari). */
export function getRecognizer(win: unknown = typeof window === 'undefined' ? undefined : window): RecognizerCtor | null {
  const w = win as { SpeechRecognition?: RecognizerCtor; webkitSpeechRecognition?: RecognizerCtor } | undefined
  return w?.SpeechRecognition ?? w?.webkitSpeechRecognition ?? null
}

/** Hindi when the browser's language is Hindi, English (India) for everything else. */
export function defaultLang(navLang: string | undefined): SpeechLang {
  return navLang?.toLowerCase().startsWith('hi') ? 'hi-IN' : 'en-IN'
}

/** The visitor's last choice; only the language code is stored. */
export function loadLang(navLang = typeof navigator === 'undefined' ? undefined : navigator.language): SpeechLang {
  try {
    const saved = localStorage.getItem(LANG_KEY)
    if (saved && (SPEECH_LANGS as string[]).includes(saved)) return saved as SpeechLang
  } catch {
    /* storage blocked: fall back to the browser language */
  }
  return defaultLang(navLang)
}

export function saveLang(lang: SpeechLang) {
  try {
    localStorage.setItem(LANG_KEY, lang)
  } catch {
    /* storage blocked: the choice lasts for this page only */
  }
}

export const otherLang = (lang: SpeechLang): SpeechLang => (lang === 'en-IN' ? 'hi-IN' : 'en-IN')

export type ListenProblem = 'denied' | 'no-speech' | 'empty' | 'network' | 'timeout' | 'no-mic' | 'language' | 'failed'
export type ListenResult = { kind: 'text'; text: string } | { kind: 'problem'; problem: ListenProblem } | { kind: 'cancelled' }

/** Web Speech error codes to the few cases the visitor is told about. */
export function problemFor(error: string): ListenProblem | null {
  switch (error) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'denied'
    case 'no-speech':
      return 'no-speech'
    case 'network':
      return 'network'
    case 'audio-capture':
      return 'no-mic'
    case 'language-not-supported':
      return 'language'
    case 'aborted':
      return null
    default:
      return 'failed'
  }
}

/**
 * Listen once. Resolves with the transcript, a problem, or cancelled (cancel() or an abort the app did not ask
 * for a message about). Never rejects.
 */
export function listen(Ctor: RecognizerCtor, lang: SpeechLang, timeoutMs = LISTEN_TIMEOUT_MS) {
  const rec = new Ctor()
  rec.lang = lang
  rec.continuous = false
  rec.interimResults = false
  rec.maxAlternatives = 1
  let text = ''
  let outcome: ListenResult | null = null
  let settle: (r: ListenResult) => void = () => {}
  const done = new Promise<ListenResult>((resolve) => (settle = resolve))
  const finish = (r: ListenResult) => {
    if (outcome) return
    outcome = r
    clearTimeout(timer)
    settle(r)
  }
  const timer = setTimeout(() => {
    finish(text.trim() ? { kind: 'text', text: text.trim() } : { kind: 'problem', problem: 'timeout' })
    rec.abort()
  }, timeoutMs)

  rec.onresult = (e) => {
    text = Array.from(e.results, (r) => r[0]?.transcript ?? '').join(' ')
  }
  rec.onerror = (e) => {
    const problem = problemFor(e.error)
    finish(problem ? { kind: 'problem', problem } : { kind: 'cancelled' })
  }
  rec.onend = () => finish(text.trim() ? { kind: 'text', text: text.trim() } : { kind: 'problem', problem: 'empty' })

  try {
    rec.start()
  } catch {
    finish({ kind: 'problem', problem: 'failed' })
  }
  return {
    done,
    /** Stop listening and keep what was heard so far. */
    stop: () => rec.stop(),
    /** Stop listening and drop everything. */
    cancel: () => {
      finish({ kind: 'cancelled' })
      rec.abort()
    },
  }
}
