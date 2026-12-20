/**
 * Runs after `vite build` and prerender: writes dist/sw.js from scripts/sw/sw.js with the precache list, a
 * version hash and the API origin filled in. See docs/offline.md. Node built-ins (and Vite's env loader) only.
 *   node scripts/build-sw.ts [dist folder]
 * Fails the build if a page it must precache is missing.
 */
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { frontendEnv } from '../viteEnv.ts'
import { swConfig, swSource } from './sw/config.ts'

const here = join(import.meta.dirname, '..')
const dist = join(here, process.argv[2] ?? 'dist')

try {
  const env = { ...frontendEnv('production', here, join(here, '..')), ...pick(process.env, 'VITE_API_BASE') }
  const files = existsSync(join(dist, 'assets')) ? readdirSync(join(dist, 'assets')).map((f) => `assets/${f}`) : []
  const top = readdirSync(dist)
  const config = swConfig({ assets: files, topFiles: top, apiBase: env.VITE_API_BASE ?? '', read: (rel) => readFileSync(join(dist, rel)) })
  // Kill switch (docs/offline.md): a public/sw.js was copied into the build as it is; leave it alone.
  if (existsSync(join(here, 'public', 'sw.js'))) {
    console.log('sw: public/sw.js is in place (kill switch); the real worker is not written.')
    process.exit(0)
  }
  const template = readFileSync(join(here, 'scripts', 'sw', 'sw.js'), 'utf8')
  const version = createHash('sha256').update(template).update(config.version).digest('hex').slice(0, 12)
  writeFileSync(join(dist, 'sw.js'), swSource(template, { ...config, version }))
  console.log(`sw: ${config.precache.length} files precached, version ${version}, API origin ${config.apiOrigin || '(same origin)'}`)
} catch (e) {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
}

function pick(source: NodeJS.ProcessEnv, key: string): Record<string, string> {
  return source[key] === undefined ? {} : { [key]: source[key] }
}
