# tRPC Principles

> End-to-end type safety for TypeScript monorepos. **v11 GA (2026)** — production-ready.

## When to Use

```
✅ Perfect fit:
├── TypeScript on both ends
├── Monorepo structure
├── Internal tools
├── Rapid development
└── Type safety critical

❌ Poor fit:
├── Non-TypeScript clients
├── Public API
├── Need REST conventions
└── Multiple language backends
```

## Key Benefits

```
Why tRPC:
├── Zero schema maintenance
├── End-to-end type inference
├── IDE autocomplete across stack
├── Instant API changes reflected
└── No code generation step
```

## Integration Patterns

```
Common setups:
├── Next.js + tRPC (most common)
├── Monorepo with shared types
├── Remix + tRPC
└── Any TS frontend + backend
```

## v11 (2026 GA) — What Changed

**New capabilities (additive):**
- **Non-JSON content**: `FormData`, `Blob`, `File`, `Uint8Array` supported.
- **`httpBatchStreamLink`**: stream large query responses incrementally.
- **SSE subscriptions**: real-time without spinning up a WebSocket server. Async generator functions work as subscription resolvers; auto-reconnect.
- **HTTP/2 server**: `createHTTP2Handler`.
- **OpenAPI generation**: `appRouter` → OpenAPI JSON for any tRPC router.
- **TanStack Query v5 native integration**: uses `QueryOptions`/`MutationOptions` directly (Suspense-ready).
- **Server-side subscription cancellation** for backend-driven flow control.

**Breaking (small):**
- `.interop()` (v9 bridge) removed.
- Strict `Content-Type` checking → `415 Unsupported Media Type` if mismatched.
- `AbortControllerEsque` ponyfill removed.

## tRPC vs Hono RPC Mode

Both give end-to-end TS types. Pick:
- **tRPC** when API is purely internal, no public consumers. RPC-shaped (no HTTP semantics).
- **Hono `hc()`** when same API also serves non-TS clients. REST-shaped, Web Standards.

## CryptoDuels Stance

**NOT used.** Frontend (Next.js on Vercel) and worker (Node + ws on Railway) are deployed independently. Type sharing already happens via `packages/shared/` Zod schemas — adding tRPC would couple deployment artifacts without meaningful benefit.
