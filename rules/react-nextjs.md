# React / Next.js

> Part of CryptoDuels GGA rules — see GGA-rules.md

REJECT if:
- `'use client'` used when Server Component would work
- `'use client'` boundary not pushed as far down as possible
- Server Actions not used for mutations (Route Handlers only for public APIs/webhooks)
- `middleware.ts` used instead of `proxy.ts` (Next.js 16)
- `<a href>` for internal navigation — use `next/link`
- `dangerouslySetInnerHTML` with user data
- `useSearchParams()` not wrapped in `<Suspense>`
- `useEffect` for data fetching — use TanStack Query or Server Components
- Missing error boundary on routes handling funds (wallet, duel, deposit, withdraw)
- Missing `aria-live` on components displaying game results or transaction status
- `h-screen` — use `min-h-[100dvh]` (iOS Safari viewport bug)
- Hex literals in className — use design system tokens

REQUIRE:
- All request APIs are async: `await cookies()`, `await headers()`, `await params`
- Semantic HTML: `<button>` for actions, `<a>` for navigation, `<nav>`, `<main>`, `<section>` for landmarks