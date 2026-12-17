/**
 * Serves the production build (dist/) the way Cloudflare Pages does, for the CSP end-to-end test:
 * the headers in dist/_headers on every response, the app shell for client routes, and /api and /health
 * proxied to core-api. Node built-ins only. Local testing, never production.
 *   node scripts/serve-dist.ts <port> <core-api URL> [build folder, default dist]
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { extname, join, normalize } from 'node:path'

const port = Number(process.argv[2] ?? 4190)
const api = new URL(process.argv[3] ?? 'http://127.0.0.1:5050')
const root = join(import.meta.dirname, '..', process.argv[4] ?? 'dist')

/** Header lines under the "/*" block of _headers. */
function pagesHeaders(): [string, string][] {
  const out: [string, string][] = []
  let inAll = false
  for (const line of readFileSync(join(root, '_headers'), 'utf8').split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    if (!/^\s/.test(line)) {
      inAll = line.trim() === '/*'
      continue
    }
    if (inAll) {
      const i = line.indexOf(':')
      out.push([line.slice(0, i).trim(), line.slice(i + 1).trim()])
    }
  }
  return out
}

const HEADERS = pagesHeaders()
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.json': 'application/json', '.mp4': 'video/mp4', '.webm': 'video/webm',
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
  for (const [k, v] of HEADERS) res.setHeader(k, v)
  const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '')
  let file = join(root, rel)
  if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = join(root, 'index.html')
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' })
  createReadStream(file).pipe(res)
}).listen(port, '127.0.0.1')
