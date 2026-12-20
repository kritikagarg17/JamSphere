/**
 * Serves the production build (dist/) the way Cloudflare Pages does, for the CSP and SEO end-to-end tests:
 * the headers in dist/_headers (by path pattern), the rewrites in dist/_redirects, name.html served at /name,
 * /name.html redirected to /name, dist/404.html with status 404 for anything else (the app shell when there is
 * no 404.html), and /api and /health proxied to core-api. Node built-ins only. Local testing, never production.
 *   node scripts/serve-dist.ts <port> <core-api URL> [build folder, default dist]
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { extname, join, normalize } from 'node:path'

const port = Number(process.argv[2] ?? 4190)
const api = new URL(process.argv[3] ?? 'http://127.0.0.1:5050')
const root = join(import.meta.dirname, '..', process.argv[4] ?? 'dist')

/** Pages pattern ("/*", "/saved/*", "/share") to a RegExp over the whole path. */
const pattern = (p: string) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`)

/** _headers blocks: [path pattern, [name, value][]]; a null value removes the header. */
function pagesHeaders(): [RegExp, [string, string | null][]][] {
  const out: [RegExp, [string, string | null][]][] = []
  for (const line of readFileSync(join(root, '_headers'), 'utf8').split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    if (!/^\s/.test(line)) {
      out.push([pattern(line.trim()), []])
      continue
    }
    // "! Name" detaches a header an earlier rule set (Cloudflare Pages); kept as a null value.
    const detach = line.trim().match(/^!\s+(\S+)$/)
    if (detach) {
      out.at(-1)?.[1].push([detach[1], null])
      continue
    }
    const i = line.indexOf(':')
    out.at(-1)?.[1].push([line.slice(0, i).trim(), line.slice(i + 1).trim()])
  }
  return out
}

/** _redirects rewrites (status 200): [from pattern, to]. Missing file means none. */
function pagesRewrites(): [RegExp, string][] {
  const file = join(root, '_redirects')
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8')
    .split('\n')
    .map((l) => l.trim().split(/\s+/))
    .filter(([from, , code]) => from && !from.startsWith('#') && code === '200')
    .map(([from, to]) => [pattern(from), to])
}

const HEADERS = pagesHeaders()
const REWRITES = pagesRewrites()
const isFile = (f: string) => f.startsWith(root) && existsSync(f) && statSync(f).isFile()

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.mp4': 'video/mp4', '.webm': 'video/webm',
}

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://local')
  if (url.pathname.startsWith('/api/') || url.pathname === '/health' || url.pathname.startsWith('/health/')) {
    const upstream = request(new URL(url.pathname + url.search, api), { method: req.method, headers: { ...req.headers, host: api.host } }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers)
      r.pipe(res)
    })
    upstream.on('error', () => {
      res.writeHead(502).end()
    })
    req.pipe(upstream)
    return
  }
  for (const [re, headers] of HEADERS) if (re.test(url.pathname)) for (const [k, v] of headers) {
    if (v === null) res.removeHeader(k)
    else res.setHeader(k, v)
  }
  if (url.pathname.endsWith('.html')) {
    res.writeHead(308, { Location: url.pathname.replace(/(index)?\.html$/, '') || '/' }).end()
    return
  }
  const path = REWRITES.find(([re]) => re.test(url.pathname))?.[1] ?? url.pathname
  const rel = normalize(decodeURIComponent(path)).replace(/^([/\\])+/, '')
  const candidates = rel === '' || rel === '.' ? ['index.html'] : [rel, `${rel}.html`]
  let file = candidates.map((c) => join(root, c)).find(isFile)
  let status = 200
  if (!file) {
    const notFound = join(root, '404.html')
    ;[file, status] = existsSync(notFound) ? [notFound, 404] : [join(root, 'index.html'), 200]
  }
  res.writeHead(status, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' })
  createReadStream(file).pipe(res)
}).listen(port, '127.0.0.1')
