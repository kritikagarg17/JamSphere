/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { colors, contrast, required, usedPairs } from './tokens'

describe('design tokens', () => {
  it('every used text and background pair meets WCAG AA', () => {
    const failing = usedPairs
      .map((p) => ({ ...p, ratio: contrast(colors[p.fg], colors[p.bg]) }))
      .filter((p) => p.ratio < required[p.kind])
      .map((p) => `${p.fg} on ${p.bg}: ${p.ratio.toFixed(2)}`)
    expect(failing).toEqual([])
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
