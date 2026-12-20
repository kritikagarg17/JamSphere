/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { colors, contrast, picture, picturePairs, required, usedPairs } from './tokens'

describe('design tokens', () => {
  it('every used text and background pair meets WCAG AA', () => {
    const failing = usedPairs
      .map((p) => ({ ...p, ratio: contrast(colors[p.fg], colors[p.bg]) }))
      .filter((p) => p.ratio < required[p.kind])
      .map((p) => `${p.fg} on ${p.bg}: ${p.ratio.toFixed(2)}`)
    expect(failing).toEqual([])
  })

  it('every text pair on the background picture meets WCAG AA', () => {
    const failing = picturePairs
      .map((p) => ({ ...p, ratio: contrast(colors[p.fg], picture[p.on]) }))
      .filter((p) => p.ratio < required[p.kind])
      .map((p) => `${p.fg} on picture ${p.on}: ${p.ratio.toFixed(2)}`)
    expect(failing).toEqual([])
  })

  it('the backing colour is paper at 92% over the darkest pixel, as .on-picture in index.css', () => {
    const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
    const mix = rgb(colors.paper).map((c, i) => Math.round(c * 0.92 + rgb(picture.darkest)[i] * 0.08))
    expect(mix).toEqual(rgb(picture.backing))
    const css = readFileSync(new URL('../index.css', `file://${__filename}`), 'utf8')
    expect(css).toMatch(/@utility on-picture \{\s*background-color: rgb\(242 234 218 \/ 0\.92\);/)
  })

  it('index.css @theme matches tokens.ts', () => {
    const css = readFileSync(new URL('../index.css', `file://${__filename}`), 'utf8')
    for (const [name, hex] of Object.entries(colors)) {
      expect(css, name).toMatch(new RegExp(`--color-${name}:\\s*${hex};`, 'i'))
    }
  })

  it('computes known ratios', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5)
    expect(contrast('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5)
  })
})
