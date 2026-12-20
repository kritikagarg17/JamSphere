import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end and screenshot tests (`npm run e2e`). Playwright starts everything it needs on its own ports,
 * so a dev server on 5173/5000 is left alone:
 * - ai-service on 8050 and core-api on 5050 (DATA_BACKEND=json) behind Vite on 5180: the full stack;
 * - a second core-api on 5051 pointed at a closed port (8059) behind Vite on 5181: ai-service stopped;
 * - a production build with MapTiler-style tile settings and the prerendered pages, served on 5182 the way Pages
 *   serves it (_headers with the Content-Security-Policy, _redirects, 404.html) in front of core-api 5050: the csp
 *   project, and the seo project, which reads the same build with JavaScript off;
 * - a second production build with its service worker, served the same way on 5183: the offline project, the only
 *   one that allows service workers (every other project blocks them, so no test is ever answered from a cache).
 * Needs Python with services/core-api and services/ai-service requirements installed. Not run in CI yet.
 */
const py = process.env.PYTHON ?? 'python'
const reuse = !process.env.CI
// Shared core-api / ai-service token for the test stack only; not a secret.
const E2E_TOKEN = 'e2e-only-not-a-secret'
const api = (port: number, ai: string) => ({
  command: `${py} -m flask --app app run --port ${port}`,
  cwd: '../services/core-api',
  url: `http://127.0.0.1:${port}/health`,
  env: { DATA_BACKEND: 'json', AI_SERVICE_URL: ai, AI_TIMEOUT_S: '2', AI_SERVICE_TOKEN: E2E_TOKEN },
  reuseExistingServer: reuse,
  timeout: 60_000,
})
const web = (port: number, apiPort: number) => ({
  // --bypass-lock: two Vite servers run from this folder at once (one per core-api).
  command: `npx vite --port ${port} --strictPort --bypass-lock`,
  url: `http://127.0.0.1:${port}`,
  env: { CORE_API_URL: `http://127.0.0.1:${apiPort}` },
  reuseExistingServer: reuse,
  timeout: 60_000,
})

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.e2e.ts',
  outputDir: './e2e/.results',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: { trace: 'off', screenshot: 'off', ...devices['Desktop Chrome'], channel: undefined, serviceWorkers: 'block' },
  webServer: [
    {
      command: `${py} -m uvicorn main:app --port 8050`,
      cwd: '../services/ai-service',
      url: 'http://127.0.0.1:8050/health',
      env: { AI_SERVICE_TOKEN: E2E_TOKEN },
      reuseExistingServer: reuse,
      timeout: 60_000,
    },
    api(5050, 'http://127.0.0.1:8050'),
    api(5051, 'http://127.0.0.1:8059'),
    web(5180, 5050),
    web(5181, 5051),
    {
      // A fake key: the csp test answers every MapTiler request itself, so nothing reaches MapTiler.
      command: 'npx vite build --outDir e2e/.csp-dist --emptyOutDir --logLevel error && node scripts/prerender.ts e2e/.csp-dist && node scripts/serve-dist.ts 5182 http://127.0.0.1:5050 e2e/.csp-dist',
      url: 'http://127.0.0.1:5182',
      env: {
        VITE_MAP_TILE_URL: 'https://api.maptiler.com/maps/streets-v4/{z}/{x}/{y}.png?key=e2e-not-a-key',
        VITE_MAP_TILE_SIZE: '512',
        VITE_MAP_ATTRIBUTION: '&copy; <a href="https://www.maptiler.com/copyright/">MapTiler</a>',
        VITE_MAP_LOGO_URL: 'https://api.maptiler.com/resources/logo.svg',
        VITE_MAP_LOGO_LINK: 'https://www.maptiler.com/',
        VITE_API_BASE: '',
      },
      reuseExistingServer: reuse,
      timeout: 120_000,
    },
    {
      // Same-origin API (VITE_API_BASE empty), the service worker written by scripts/build-sw.ts. offline.e2e.ts
      // rewrites e2e/.offline-dist/sw.js to publish a "new version" and puts it back afterwards.
      command: 'npx vite build --outDir e2e/.offline-dist --emptyOutDir --logLevel error && node scripts/prerender.ts e2e/.offline-dist && node scripts/build-sw.ts e2e/.offline-dist && node scripts/serve-dist.ts 5183 http://127.0.0.1:5050 e2e/.offline-dist',
      url: 'http://127.0.0.1:5183',
      env: { VITE_API_BASE: '' },
      reuseExistingServer: reuse,
      timeout: 120_000,
    },
  ],
  projects: [
    { name: 'stack', testIgnore: ['*no-ai*', '*csp*', '*seo*', '*offline*'], use: { baseURL: 'http://127.0.0.1:5180' } },
    { name: 'no-ai', testMatch: '*no-ai*.e2e.ts', use: { baseURL: 'http://127.0.0.1:5181' } },
    { name: 'csp', testMatch: '*csp*.e2e.ts', use: { baseURL: 'http://127.0.0.1:5182' } },
    { name: 'seo', testMatch: '*seo*.e2e.ts', use: { baseURL: 'http://127.0.0.1:5182', javaScriptEnabled: false } },
    { name: 'offline', testMatch: '*offline*.e2e.ts', use: { baseURL: 'http://127.0.0.1:5183', serviceWorkers: 'allow' } },
  ],
})
