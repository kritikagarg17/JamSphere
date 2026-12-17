/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { routes } from '../routes'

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

  it('_headers sets the three security headers for every path', () => {
    const text = pub('_headers')
    expect(rules(text)[0]).toBe('/*')
    expect(text).toMatch(/^\s+X-Content-Type-Options: nosniff$/m)
    expect(text).toMatch(/^\s+Referrer-Policy: strict-origin-when-cross-origin$/m)
    expect(text).toMatch(/^\s+Permissions-Policy: geolocation=\(self\)$/m)
  })
})
