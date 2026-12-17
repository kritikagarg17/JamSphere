import { loadEnv } from 'vite'

/**
 * VITE_ settings come from frontend/.env* (for example frontend/.env.local with the map tile key) and
 * from the repo-root .env* (shared with the services, see the root .env.example). Frontend files win.
 * Values already in the process environment (a host's build settings) win over both, as in Vite.
 */
export function frontendEnv(mode: string, frontendDir: string, rootDir: string): Record<string, string> {
  return { ...loadEnv(mode, rootDir, 'VITE_'), ...loadEnv(mode, frontendDir, 'VITE_') }
}
