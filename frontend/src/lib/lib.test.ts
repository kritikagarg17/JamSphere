import { describe, expect, it } from 'vitest'
import { FEATURES } from './features'
import { formatDate, formatFee, formatMinutes } from './format'
import { hoursSummary } from './hours'
import { printedTextCropStyle, visibleHeight } from './media'
import { coverCrop } from '../story/corridor/geometry'

describe('format', () => {
  it('formats dates without time zone drift', () => {
    expect(formatDate('2026-12-16')).toBe('16 Dec 2026')
    expect(formatDate('2026-01-01')).toBe('1 Jan 2026')
    expect(formatDate(null)).toBeNull()
    expect(formatDate('16/12/2026')).toBeNull()
  })
  it('keeps unknown fee distinct from free', () => {
    expect(formatFee(0)).toBe('Free')
    expect(formatFee(30)).toBe('₹30')
    expect(formatFee(null)).toBeNull()
  })
  it('formats minutes', () => {
    expect(formatMinutes(45)).toBe('45 min')
    expect(formatMinutes(120)).toBe('2 h')
    expect(formatMinutes(90)).toBe('1 h 30 min')
    expect(formatMinutes(null)).toBeNull()
  })
})

describe('hoursSummary', () => {
  const daily = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, ['05:00-21:00']]))
  it('never treats exterior_only or event_based as open or closed', () => {
    expect(hoursSummary({ access: 'exterior_only', opening_hours: daily, closed_days: [] })).toBe('Seen from outside only')
    expect(hoursSummary({ access: 'event_based', opening_hours: null, closed_days: null })).toBe('Opens for events only')
  })
  it('summarises regular hours', () => {
    expect(hoursSummary({ access: 'regular', opening_hours: daily, closed_days: [] })).toBe('Daily 05:00–21:00')
    expect(hoursSummary({ access: 'regular', opening_hours: daily, closed_days: ['mon'] })).toBe('05:00–21:00, closed Mon')
    expect(hoursSummary({ access: 'regular', opening_hours: { ...daily, sun: ['08:00-12:00'] }, closed_days: [] })).toBe('Varies by day')
  })
  it('returns null when hours are unknown', () => {
    expect(hoursSummary({ access: 'regular', opening_hours: null, closed_days: null })).toBeNull()
  })
})

describe('FEATURES', () => {
  it('ships with every unfinished slot off, and the map and why-this-stop on', () => {
    expect(FEATURES).toEqual({ whyThisStop: true, chat: false, report: false, share: false, map: true })
  })
})

describe('printed text crop', () => {
  it('crops only the steel city photo, on display', () => {
    expect(visibleHeight({ file: 'jamshedpur-hero.jpg' })).toBeLessThan(0.8)
    expect(printedTextCropStyle({ file: 'jamshedpur-hero.jpg' })).toEqual({ height: '128.21%', objectPosition: 'center top' })
    expect(visibleHeight({ file: 'dimna-lake.jpg' })).toBe(1)
    expect(printedTextCropStyle({ file: 'dimna-lake.jpg' })).toBeUndefined()
  })

  it('keeps the printed band out of a 3D frame crop', () => {
    const [w, h] = [960, 359]
    const crop = coverCrop(w, h * visibleHeight({ file: 'jamshedpur-hero.jpg' }), 4 / 3)
    expect(crop.sy + crop.sh).toBeLessThanOrEqual(0.8 * h)
  })
})
