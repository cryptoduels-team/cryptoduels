# Hono v4 Principles

> Web Standards-first, multi-runtime TypeScript framework. Verificado: 2026-05-29. Versión actual: v4.12.18.

## When to Use

```
✅ Good fit:
├── Edge / multi-runtime API (Cloudflare Workers, Bun, Deno, Node)
├── REST-shaped endpoints with TS-first ergonomics
├── Need RPC-style type sharing without tRPC lock-in
├── HonoX meta-framework for SSR + file routing
└── Replacing Express on Node (drop-in via @hono/node-server)

❌ Poor fit:
├── Already deep in Next.js Route Handlers (overlap)
├── Need Node-specific APIs (streams, fs) heavily
├── GraphQL-shaped query needs
└── Pure RPC over WebSocket
```

## Why It Matters in 2026

- ~9M weekly downloads, used in production by Cloudflare itself
- Built on Web Standards `Request`/`Response`/`fetch` — same code runs on 7+ runtimes
- Sub-12KB, zero dependencies, TypeScript-first

## Key Patterns

```
Core capabilities:
├── RegExpRouter (default) — compiles routes to single regex; O(1) match
├── RPC mode via hc() helper — end-to-end TS types client ↔ server
├── @hono/zod-validator — request validation + type inference
├── Middleware composition (similar to Express but typed)
└── Static Site Generation via toSSG()
```

## RPC Mode (the type-sharing pitch)

```typescript
// server
const route = app.post('/duels', zValidator('json', schema), c => c.json({ id: 42 }))
export type AppType = typeof route

// client
import { hc } from 'hono/client'
const client = hc<AppType>('http://...')
const res = await client.duels.$post({ json: { ... } }) // fully typed
```

Gives most of tRPC's DX while staying REST-shaped — public consumers can still hit raw HTTP.

## CryptoDuels Stance

**Not adopted.** Worker uses raw `ws` library + minimal HTTP, frontend uses Next.js Route Handlers. Adding Hono would duplicate routing without solving any current pain. Reconsider only if:
- Worker REST surface grows beyond ~5 endpoints
- We need to deploy worker logic to Cloudflare Workers (Ronin RPC at the edge)

## Watch-outs

- Flexibility = inconsistency: enforce conventions yourself (Hono won't)
- Different runtimes have different available APIs — validate target before importing Node-only modules
- **2026 security patches (v4.12.x):** Keep version current. Fixes in the v4.12 series include:
  - JWT/JWK: missing scheme validation (non-Bearer tokens passed auth)
  - Cookie injection via `sameSite`/`priority` options (`;`, `\r`, `\n` not validated)
  - JSX CSS injection via untrusted style object values
  - IP restriction bypass with non-canonical IPv6 representations
  - JWT claims: `exp`/`nbf`/`iat` falsy values silently bypassed per RFC 7519
  Run on **v4.12.18+** to include all fixes.
