/// <reference types="node" />
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import config from '../../vite.config.ts'
import { frontendEnv } from '../../viteEnv.ts'

// Fictional values only: no real key.
const URL_ = 'https://tiles.example.test/{z}/{x}/{y}.png?key=placeholder'

describe('frontend env files', () => {
  const made: string[] = []
  afterEach(() => {
    for (const p of made.splice(0)) rmSync(p, { recursive: true, force: true })
  })

  it('reads frontend/.env.local, lets it win over the root .env, and keeps root-only values', () => {
    const front = mkdtempSync(join(tmpdir(), 'front-'))
    const root = mkdtempSync(join(tmpdir(), 'root-'))
    made.push(front, root)
    writeFileSync(join(front, '.env.local'), `VITE_MAP_TILE_URL=${URL_}\nVITE_MAP_ATTRIBUTION=<a href="https://example.test/c">&copy; Example</a>\nSECRET=nope\n`)
    writeFileSync(join(root, '.env'), 'VITE_MAP_TILE_URL=https://root.example.test/{z}/{x}/{y}.png\nVITE_API_BASE=/api-root\n')
    expect(frontendEnv('development', front, root)).toEqual({
      VITE_MAP_TILE_URL: URL_,
      VITE_MAP_ATTRIBUTION: '<a href="https://example.test/c">&copy; Example</a>',
      VITE_API_BASE: '/api-root',
    })
  })

  it('vite.config passes frontend/.env values to the app, and never in test mode', () => {
    // A mode-specific local file, so a developer's own .env.local is never touched.
    const file = join(process.cwd(), '.env.envcheck.local')
    expect(existsSync(file)).toBe(false)
    writeFileSync(file, `VITE_MAP_LOGO_URL=https://example.test/logo.svg\n`)
    made.push(file)
    const build = (mode: string) => (config as (e: { mode: string; command: 'build' }) => { define: Record<string, string> })({ mode, command: 'build' })
    expect(build('envcheck').define['import.meta.env.VITE_MAP_LOGO_URL']).toBe(JSON.stringify('https://example.test/logo.svg'))
    expect(Object.keys(build('test').define).filter((k) => k.startsWith('import.meta.env'))).toEqual([])
  })
})
