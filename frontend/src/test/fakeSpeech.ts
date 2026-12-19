import type { Recognizer } from '../lib/speech'

/** What the fake does after start(): say words, fail with a Web Speech error code, end silently, or hang. */
export type FakeTurn = { say: string } | { error: string } | { silence: true } | { hang: true }

/**
 * A stand-in for SpeechRecognition: never touches a microphone. Queue turns with FakeRecognizer.next(...);
 * each start() plays the next one. Every instance is kept so tests can check the language it was given.
 */
export class FakeRecognizer implements Recognizer {
  static turns: FakeTurn[] = []
  static made: FakeRecognizer[] = []
  static next(...turns: FakeTurn[]) {
    FakeRecognizer.turns.push(...turns)
  }
  static reset() {
    FakeRecognizer.turns = []
    FakeRecognizer.made = []
  }
  static get last() {
    return FakeRecognizer.made[FakeRecognizer.made.length - 1]
  }

  lang = ''
  continuous = true
  interimResults = true
  maxAlternatives = 5
  onresult: Recognizer['onresult'] = null
  onerror: Recognizer['onerror'] = null
  onend: Recognizer['onend'] = null
  started = false
  aborted = false
  private ended = false

  constructor() {
    FakeRecognizer.made.push(this)
  }

  start() {
    this.started = true
    const turn = FakeRecognizer.turns.shift() ?? { hang: true }
    setTimeout(() => {
      if (this.ended || 'hang' in turn) return
      if ('say' in turn) {
        const alt = Object.assign([{ transcript: turn.say }], { isFinal: true })
        this.onresult?.({ results: [alt] })
      } else if ('error' in turn) this.onerror?.({ error: turn.error })
      this.end()
    }, 0)
  }
  stop() {
    this.end()
  }
  abort() {
    if (this.ended) return
    this.aborted = true
    this.onerror?.({ error: 'aborted' })
    this.end()
  }
  private end() {
    if (this.ended) return
    this.ended = true
    this.onend?.()
  }
}
