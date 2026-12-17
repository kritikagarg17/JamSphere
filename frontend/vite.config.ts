/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  // Env comes from the repo-root .env (see .env.example), like the services.
  const env = loadEnv(mode, '..', '')
  // core-api runs on port 5000 (docker compose or `python app.py`).
  const coreApi = env.CORE_API_URL || 'http://localhost:5000'
  return {
    envDir: '..',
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
