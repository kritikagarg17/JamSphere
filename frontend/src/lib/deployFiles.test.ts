/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CATEGORY_FILL } from '../components/map/pins'

const pub = (name: string) => readFileSync(join(__dirname, '../../public', name), 'utf8')
const rules = (text: string) => text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))

describe('Cloudflare Pages files', () => {
  it('_redirects is generated from scripts/seo/routes.ts at build time, never hand-written', () => {
    // A hand-written per-route rewrite would answer unknown ids with 200 and hide the prerendered pages.
    expect(existsSync(join(__dirname, '../../public', '_redirects'))).toBe(false)
  })

  it('_headers sets the basic security headers for every path', () => {
    const text = pub('_headers')
    expect(rules(text)[0]).toBe('/*')
    expect(text).toMatch(/^\s+X-Content-Type-Options: nosniff$/m)
    expect(text).toMatch(/^\s+Referrer-Policy: strict-origin-when-cross-origin$/m)
    expect(text).toMatch(/^\s+Permissions-Policy: geolocation=\(self\), camera=\(\), microphone=\(self\), payment=\(\), usb=\(\), serial=\(\), bluetooth=\(\), midi=\(\)$/m)
    expect(text).toMatch(/^\s+Strict-Transport-Security: max-age=31536000$/m)
  })

  it('_headers sets a CSP that allows only what the app uses', () => {
    const line = pub('_headers').split('\n').find((l) => l.trim().startsWith('Content-Security-Policy:'))!
    const csp = Object.fromEntries(
      line.split(':').slice(1).join(':').split(';').map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]),
    )
    expect(csp['default-src']).toEqual(["'self'"])
    expect(csp['script-src']).toEqual(["'self'"])
    expect(csp['style-src']).toEqual(["'self'"])
    expect(csp['img-src']).toEqual(["'self'", 'data:', 'blob:', 'https://api.maptiler.com', 'https://tile.openstreetmap.org'])
    expect(csp['connect-src']).toEqual(["'self'", 'https://jamsphere-core-api.onrender.com'])
    expect(csp['object-src']).toEqual(["'none'"])
    expect(csp['frame-ancestors']).toEqual(["'none'"])
    expect(line).not.toMatch(/unsafe-inline|unsafe-eval|\*\s|\* ;/)
  })

  it('_headers caches the hashed files in /assets for a year and makes HTML revalidate', () => {
    const lines = rules(pub('_headers'))
    const block = (path: string) => {
      const at = lines.lastIndexOf(path)
      const end = lines.findIndex((l, i) => i > at && l.startsWith('/'))
      return lines.slice(at + 1, end === -1 ? undefined : end)
    }
    expect(block('/*')).toEqual(['Cache-Control: public, max-age=0, must-revalidate'])
    expect(block('/assets/*')).toEqual(['! Cache-Control', 'Cache-Control: public, max-age=31536000, immutable'])
    expect(lines.indexOf('/assets/*')).toBeGreaterThan(lines.lastIndexOf('/*')) // the detach must come after /*
  })

  it('security.txt names a contact, a future expiry and preferred languages', () => {
    const fields = Object.fromEntries(
      rules(pub('.well-known/security.txt')).map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]),
    )
    expect(fields.Contact).toBe('https://github.com/kritikagarg17/JamSphere/issues')
    expect(Date.parse(fields.Expires)).toBeGreaterThan(Date.now())
    expect(fields['Preferred-Languages']).toBe('en, hi')
  })

  it('map pins colour by class, never by an inline style the CSP would block', () => {
    const css = readFileSync(join(__dirname, '../index.css'), 'utf8')
    for (const key of [...Object.keys(CATEGORY_FILL), 'other']) expect(css).toContain(`.js-dot__fill--${key} {`)
  })
})
