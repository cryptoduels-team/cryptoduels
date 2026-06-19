# React / Next.js Review Rules

REJECT if:

- `import React from 'react'` — use named imports (`import { useState }`)
- `useMemo`/`useCallback` without justification (React 19 Compiler handles this)
- `useEffect` for data fetching — use TanStack Query or Server Components
- `dangerouslySetInnerHTML` with user data
- `target="_blank"` without `rel="noopener noreferrer"`
- `h-screen` — use `min-h-[100dvh]` (iOS Safari viewport bug)
- Hex literals in className — all colors via design system tokens
- Missing error boundaries on routes handling funds (wallet, duel, deposit, withdraw)
- Missing `aria-live` on components displaying game results or transaction status
- `<a href>` for internal navigation — use `next/link`
- `middleware.ts` — use `proxy.ts` (Next.js 16)
- `useSearchParams()` outside `<Suspense>`

PREFER:

- Server Components by default, only `'use client'` when interactivity needed
- Server Actions for mutations, Route Handlers only for public APIs/webhooks
- HTML semantic elements: `<button>` for actions, `<nav>`, `<main>`, `<section>`
