# frontend

React, Vite, TypeScript and Tailwind. Follows `docs/design-brief.md`.

```bash
npm ci
npm run dev        # http://localhost:5173, proxies /api and /health to core-api (CORE_API_URL, default :5000)
npm test           # Vitest: components, api client, routes, contrast
npm run lint       # oxlint (the Vite template's linter)
npm run build
npm run contrast   # rewrites docs/contrast.md (Node 22.18+)
```

Layout: `src/components` (shell and base components), `src/pages`, `src/lib` (api client, feature flags, formatting, motion hooks), `src/design/tokens.ts` (colour tokens and the contrast check).
