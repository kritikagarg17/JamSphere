/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { routes } from '../routes'
import { CATEGORY_FILL } from '../components/map/pins'

const pub = (name: string) => readFileSync(join(__dirname, '../../public', name), 'utf8')
const rules = (text: string) => text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))

describe('Cloudflare Pages files', () => {
  it('_redirects rewrites every client route to the app shell, and never a catch-all', () => {
    const lines = rules(pub('_redirects')).map((l) => l.split(/\s+/))
    for (const [, to, code] of lines) expect([to, code]).toEqual(['/index.html', '200'])
    const sources = new Set(lines.map(([from]) => from))
    expect(sources.has('/*')).toBe(false) // would answer /assets and /media with HTML
    const paths = (routes[0].children ?? []).map((r) => r.path).filter((p): p is string => !!p && p !== '*')
    for (const p of paths) expect(sources).toContain('/' + p.replace(/:[^/]+/g, '*'))
  })

  it('_headers sets the basic security headers for every path', () => {
    const text = pub('_headers')
    expect(rules(text)[0]).toBe('/*')
    expect(text).toMatch(/^\s+X-Content-Type-Options: nosniff$/m)
    expect(text).toMatch(/^\s+Referrer-Policy: strict-origin-when-cross-origin$/m)
    expect(text).toMatch(/^\s+Permissions-Policy: geolocation=\(self\), camera=\(\), microphone=\(\), payment=\(\), usb=\(\), serial=\(\), bluetooth=\(\), midi=\(\)$/m)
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
