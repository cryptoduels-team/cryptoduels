# Frontend — Next.js 16 App Router + React 19

## Conventions

- Server Components por defecto. `'use client'` solo cuando necesario. `BigInt`→`string` en JSON.
- Verificar resultado vs on-chain. Exact approval USDC. Dominio-first: `duels/`, `games/`, `wallet/`, `lobby/`, `auth/`.
- React Compiler activo — NO `useMemo`/`useCallback`. Icons: `@phosphor-icons/react` (Light).
- shadcn/ui customizado (never default). Tailwind v4 pinned `4.2.4` (NO `^`). Cero hex literals — todo via token.
- `min-h-[100dvh]` no `h-screen`. Redirect URLs validadas contra allow-list. Accesibilidad obligatoria.

## Skills

| Skill | Trigger |
|-------|---------|
| `accessibility` | a11y, WCAG, screen reader |
| `apple-experience-design` | UI premium, motion physics |
| `industrial-brutalist-ui` | Swiss + military terminal |
| `core-web-vitals` | LCP, INP, CLS |
| `framer-motion-game-animations` | game animations, result |
| `frontend-web3` | wallet, Tanto, Wagmi, USDC |
| `game-result-verification` | on-chain result, DuelResolved |
| `gsap-*` | core, performance, plugins, react, scrolltrigger, utils |
| `landing-page-patterns` | landing, marketing, conversion |
| `next-best-practices` | App Router, RSC, metadata |
| `next-cache-components` | PPR, use cache, cacheLife |
| `nextjs-rate-limiting-protection` | rate limiting, DDoS |
| `nextjs16-skills` | Next.js 16, proxy.ts, Turbopack |
| `playwright-best-practices` | E2E, SIWE, wallet mocking |
| `pwa-mobile-optimization` | PWA, manifest, mobile |
| `qa-visual` | visual QA, smoke, regression |
| `react-component-testing` | Vitest + RTL |
| `react-doctor` | .tsx edits, health score |
| `redesign-existing-projects` | premium upgrade |
| `rns-integration` | .ron names, address display |
| `ronin-waypoint-integration` | Waypoint, keyless, Gas Sponsoring |
| `seo` | metadata, sitemap, structured data |
| `shadcn-ui` | components, themes, Radix vs Base |
| `sileo-toast-notifications` | toast, notification, feedback |
| `high-end-visual-design` | agency-level design |
| `tailwind-v4-shadcn` | Tailwind v4, @theme, dark mode |
| `tanstack-query` | useQuery, useMutation, cache |
| `tanstack-table` | DataTable, columns, pagination |
| `design-taste-frontend` | senior UI/UX |
| `usdc-erc20-approval-flows` | USDC approve, deposit, allowance |
| `vercel-composition-patterns` | compound components, render props |
| `vercel-react-best-practices` | React 19, performance |
| `web-design-guidelines` | UI review, UX compliance |
| `websocket-client-react` | useWebSocket, reconnect, SIWE |

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
