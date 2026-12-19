/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'
import { frontendEnv } from './viteEnv.ts'
import { loadSitePhotos } from './scripts/seo/data.ts'

// The frontend folder (Vite's config loader and Vitest both provide __dirname here).
const here = __dirname

export default defineConfig(({ mode }) => {
  // Server settings come from the repo-root .env (see .env.example), like the services.
  const env = loadEnv(mode, '..', '')
  // VITE_ values: frontend/.env* first, then the root .env*. Vite's envDir takes one folder, so the
  // merged values go in through define; envDir alone (the root) used to skip frontend/.env.local.
  // Tests never read a developer's .env.local (a map key there would change what they render).
  const define = Object.fromEntries(
    Object.entries(mode === 'test' ? {} : frontendEnv(mode, here, '..')).map(([k, v]) => [`import.meta.env.${k}`, JSON.stringify(v)]),
  )
  // Home's hero and its credit come in the first render, read from place_media.csv like the API (see lib/home.ts).
  define.__SITE_PHOTOS__ = JSON.stringify(loadSitePhotos())
  // core-api runs on port 5000 (docker compose or `python app.py`).
  const coreApi = env.CORE_API_URL || 'http://localhost:5000'
  return {
    envDir: '..',
    define,
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/api': { target: coreApi, changeOrigin: true },
        '/health': { target: coreApi, changeOrigin: true },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
    },
  }
})
