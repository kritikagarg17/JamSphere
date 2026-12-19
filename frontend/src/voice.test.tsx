/// <reference types="node" />
import { act, cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApiClient, type ParseResult } from './lib/api'
import { defaultLang, getRecognizer, LANG_KEY, listen, loadLang, problemFor, type RecognizerCtor } from './lib/speech'
import { Plan } from './pages/Plan'
import { FakeRecognizer } from './test/fakeSpeech'
import { renderWithRouter } from './test/render'
import { media } from './test/setup'

const Fake = FakeRecognizer as unknown as RecognizerCtor
const win = window as unknown as { SpeechRecognition?: RecognizerCtor; webkitSpeechRecognition?: RecognizerCtor }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const NOW = new Date('2026-12-19T02:30:00Z')
const LAKES: ParseResult = {
  chips: [
    { field: 'interest', value: 'lake', label: 'Lakes', source: 'lake', lang: 'en', use: 'form' },
    { field: 'group', value: 'kids', label: 'With kids', source: 'kids', lang: 'en', use: 'form' },
  ],
  declined: [],
  ignored: [],
  truncated: false,
  nothing_understood: false,
  prompt: null,
}

function setup() {
  const fetch = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const path = new URL(String(input), 'http://test').pathname
    if (path === '/api/zones') return json({ count: 0, zones: [] })
    if (path === '/api/parse-query') return json(LAKES)
    return json({ error: { code: 'not_found', message: 'nope' } }, 404)
  })
  const client = createApiClient({ fetch: fetch as typeof globalThis.fetch })
  const user = userEvent.setup()
  renderWithRouter(<Plan client={client} now={NOW} />, { path: '/plan', at: '/plan' })
  const box = () => screen.getByRole('region', { name: 'Describe your day' })
  const parsed = () =>
    fetch.mock.calls.filter(([u]) => String(u).includes('/api/parse-query')).map(([, init]) => JSON.parse(String(init?.body)).text)
  const itinerary = () => fetch.mock.calls.filter(([u]) => String(u).includes('/api/itinerary'))
  return { user, box, parsed, itinerary }
}

const mic = (box: HTMLElement) => within(box).getByRole('button', { name: /Speak instead|Stop listening/ })
const langButton = (box: HTMLElement, name: string) => within(within(box).getByRole('group', { name: 'Speech language' })).getByRole('button', { name })

beforeEach(() => {
  FakeRecognizer.reset()
  win.SpeechRecognition = Fake
  media.wide = true
})
afterEach(() => {
  delete win.SpeechRecognition
  delete win.webkitSpeechRecognition
  vi.useRealTimers()
})

describe('speech helpers', () => {
  it('finds the standard or the webkit recognizer, or none', () => {
    expect(getRecognizer({ SpeechRecognition: Fake })).toBe(Fake)
    expect(getRecognizer({ webkitSpeechRecognition: Fake })).toBe(Fake)
    expect(getRecognizer({})).toBeNull()
    expect(getRecognizer(null)).toBeNull()
  })

  it('defaults to Hindi only for a Hindi browser, and remembers a valid saved choice', () => {
    expect(defaultLang('hi')).toBe('hi-IN')
    expect(defaultLang('hi-IN')).toBe('hi-IN')
    expect(defaultLang('en-GB')).toBe('en-IN')
    expect(defaultLang('bn-IN')).toBe('en-IN')
    expect(defaultLang(undefined)).toBe('en-IN')
    localStorage.setItem(LANG_KEY, 'hi-IN')
    expect(loadLang('en-US')).toBe('hi-IN')
    localStorage.setItem(LANG_KEY, 'fr-FR')
    expect(loadLang('en-US')).toBe('en-IN')
  })

  it('maps Web Speech errors to plain cases', () => {
    expect(problemFor('not-allowed')).toBe('denied')
    expect(problemFor('service-not-allowed')).toBe('denied')
    expect(problemFor('no-speech')).toBe('no-speech')
    expect(problemFor('network')).toBe('network')
    expect(problemFor('audio-capture')).toBe('no-mic')
    expect(problemFor('language-not-supported')).toBe('language')
    expect(problemFor('aborted')).toBeNull()
    expect(problemFor('something-new')).toBe('failed')
  })

  it('listens once, in the chosen language, final results only', async () => {
    FakeRecognizer.next({ say: 'lakes with kids' })
    const r = await listen(Fake, 'en-IN').done
    expect(r).toEqual({ kind: 'text', text: 'lakes with kids' })
    expect(FakeRecognizer.last).toMatchObject({ lang: 'en-IN', continuous: false, interimResults: false, maxAlternatives: 1 })
  })

  it('times out when nothing comes back, and stops the recognizer', async () => {
    vi.useFakeTimers()
    FakeRecognizer.next({ hang: true })
    const s = listen(Fake, 'hi-IN', 1000)
    vi.advanceTimersByTime(1000)
    expect(await s.done).toEqual({ kind: 'problem', problem: 'timeout' })
    expect(FakeRecognizer.last.aborted).toBe(true)
  })

  it('an empty result is its own case', async () => {
    FakeRecognizer.next({ say: '   ' })
    expect(await listen(Fake, 'en-IN').done).toEqual({ kind: 'problem', problem: 'empty' })
    FakeRecognizer.next({ silence: true })
    expect(await listen(Fake, 'en-IN').done).toEqual({ kind: 'problem', problem: 'empty' })
  })
})

describe('voice input on Describe your day', () => {
  it('is hidden where the browser has no speech recognition', () => {
    delete win.SpeechRecognition
    const { box } = setup()
    expect(within(box()).queryByRole('button', { name: /Speak instead/ })).toBeNull()
    expect(within(box()).queryByRole('group', { name: 'Speech language' })).toBeNull()
    expect(within(box()).getByRole('button', { name: 'Read my words' })).toBeInTheDocument()
  })

  it.each([
    ['English', 'en-IN', 'lakes and parks with kids on sunday morning'],
    ['Hindi in Devanagari', 'hi-IN', 'रविवार सुबह बच्चों के साथ झील'],
    ['English words in Devanagari (Hinglish)', 'hi-IN', 'संडे मॉर्निंग किड्स के साथ लेक'],
  ])('%s: the transcript goes into the box and the same parser, and nothing is applied', async (_, lang, said) => {
    if (lang === 'hi-IN') localStorage.setItem(LANG_KEY, 'hi-IN')
    const { user, box, parsed, itinerary } = setup()
    FakeRecognizer.next({ say: said })
    await user.click(mic(box()))
    expect(await within(box()).findByRole('heading', { name: 'I understood' })).toBeInTheDocument()
    expect(FakeRecognizer.last.lang).toBe(lang)
    expect(parsed()).toEqual([said])
    expect(within(box()).getByRole('textbox')).toHaveValue(said)
    // Editable chips, and the visitor still confirms: no plan is built.
    expect(within(box()).getByRole('button', { name: /^Remove ?Lakes/ })).toBeInTheDocument()
    expect(within(box()).getByRole('button', { name: 'Fill the form' })).toBeInTheDocument()
    expect(itinerary()).toHaveLength(0)
  })

  it('the language switch is two pressed-state buttons and only the language is stored', async () => {
    const { user, box } = setup()
    expect(langButton(box(), 'EN')).toHaveAttribute('aria-pressed', 'true')
    expect(langButton(box(), 'हिन्दी')).toHaveAttribute('lang', 'hi')
    await user.click(langButton(box(), 'हिन्दी'))
    expect(langButton(box(), 'हिन्दी')).toHaveAttribute('aria-pressed', 'true')
    expect(localStorage.getItem(LANG_KEY)).toBe('hi-IN')
    FakeRecognizer.next({ say: 'झील' })
    await user.click(mic(box()))
    await within(box()).findByRole('heading', { name: 'I understood' })
    // The words never reach storage; the planner's own draft holds the form, not the transcript.
    const stored = Object.keys(localStorage).map((k) => `${k}=${localStorage.getItem(k)}`)
    expect(stored.filter((s) => s.includes('voice'))).toEqual([`${LANG_KEY}=hi-IN`])
    expect(stored.join('\n')).not.toContain('झील')
  })

  it('starts in Hindi for a Hindi browser', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('hi-IN')
    const { box } = setup()
    expect(langButton(box(), 'हिन्दी')).toHaveAttribute('aria-pressed', 'true')
  })

  it('permission denied: a plain message, no parse, no retry in the other language', async () => {
    const { user, box, parsed } = setup()
    FakeRecognizer.next({ error: 'not-allowed' })
    await user.click(mic(box()))
    expect(await within(box()).findByRole('alert')).toHaveTextContent('The microphone is blocked for this site')
    expect(within(box()).queryByRole('button', { name: /Try/ })).toBeNull()
    expect(parsed()).toEqual([])
    expect(mic(box())).toHaveAccessibleName('Speak instead')
  })

  it('network error: says speech needs the internet', async () => {
    const { user, box } = setup()
    FakeRecognizer.next({ error: 'network' })
    await user.click(mic(box()))
    expect(await within(box()).findByRole('alert')).toHaveTextContent('Speech needs the internet')
  })

  it('nothing heard: one tap retries in the other language and remembers it', async () => {
    const { user, box, parsed } = setup()
    FakeRecognizer.next({ error: 'no-speech' }, { say: 'झील और पार्क' })
    await user.click(mic(box()))
    const retry = await within(box()).findByRole('button', { name: 'Didn’t catch that? Try हिन्दी' })
    await user.click(retry)
    await within(box()).findByRole('heading', { name: 'I understood' })
    expect(FakeRecognizer.last.lang).toBe('hi-IN')
    expect(localStorage.getItem(LANG_KEY)).toBe('hi-IN')
    expect(parsed()).toEqual(['झील और पार्क'])
  })

  it('an empty result offers English when Hindi was chosen', async () => {
    localStorage.setItem(LANG_KEY, 'hi-IN')
    const { user, box } = setup()
    FakeRecognizer.next({ silence: true })
    await user.click(mic(box()))
    expect(await within(box()).findByRole('button', { name: 'Didn’t catch that? Try English' })).toBeInTheDocument()
  })

  it('works from the keyboard and announces listening to screen readers', async () => {
    const { user, box } = setup()
    FakeRecognizer.next({ hang: true })
    mic(box()).focus()
    await user.keyboard('{Enter}')
    const stop = within(box()).getByRole('button', { name: 'Stop listening' })
    expect(stop).toHaveFocus()
    const status = document.getElementById(stop.getAttribute('aria-describedby')!)!
    expect(status).toHaveAttribute('role', 'status')
    expect(status).toHaveTextContent('Listening in English')
    expect(langButton(box(), 'हिन्दी')).toBeDisabled()
    await user.keyboard(' ')
    // Stopped with nothing heard.
    expect(await within(box()).findByRole('alert')).toHaveTextContent('no words came back')
  })

  it('stops the recognizer when the page goes away', async () => {
    const { user, box } = setup()
    FakeRecognizer.next({ hang: true })
    await user.click(mic(box()))
    const rec = FakeRecognizer.last
    act(() => cleanup())
    expect(rec.aborted).toBe(true)
  })
})
