# API Style Selection (2026)

> REST vs GraphQL vs tRPC vs Hono — co-existence, not replacement.

## Decision Tree

```
Who are the API consumers?
│
├── Public API / Multiple platforms
│   └── REST + OpenAPI (widest compatibility)
│
├── Complex data needs / Multiple frontends
│   └── GraphQL (flexible queries — pay infra tax)
│
├── TypeScript frontend + backend (monorepo)
│   ├── End-to-end RPC, no schema files
│   │   └── tRPC v11 (TS-first, auto inference)
│   ├── Edge / multi-runtime, REST-shaped
│   │   └── Hono v4 + RPC mode (Web Standards)
│   └── Just shared types, REST endpoints
│       └── Next.js Route Handlers + packages/shared
│
├── Real-time / Event-driven
│   └── WebSocket (custom) or SSE (tRPC v11 supports SSE subs)
│
└── Internal microservices
    └── gRPC (performance) or REST (simplicity)
```

## Comparison

| Factor | REST | GraphQL | tRPC v11 | Hono v4 |
|--------|------|---------|----------|---------|
| **Best for** | Public APIs | Complex apps | TS monorepos | Edge / multi-runtime |
| **Learning curve** | Low | Medium | Low (if TS) | Low |
| **Over/under fetching** | Common | Solved | Solved | Common |
| **Type safety** | Manual (OpenAPI) | Schema-based | Automatic | RPC mode (`hc()`) |
| **Caching** | HTTP native | Complex | Client-based | HTTP native |
| **Runtime** | Any | Any | Node/Edge/Bun | Web Standards (any) |

## 2026 Production Reality

Most real apps mix paradigms:
- Frontend ↔ REST (public) + tRPC (internal admin)
- Service ↔ Service ↔ gRPC
- Real-time ↔ WebSocket / SSE

The mistake is universalism. Match the paradigm to the **consumer**.

## CryptoDuels Choice

REST (Next.js Route Handlers) for reads + WebSocket for real-time. NO tRPC because frontend and worker are deployed separately (Vercel + Railway), and `packages/shared/` Zod schemas already provide cross-cutting types. NO GraphQL — over-engineering for current scope.

## Selection Questions

1. Who are the API consumers?
2. Is the frontend TypeScript?
3. How complex are the data relationships?
4. Is caching critical?
5. Public or internal API?
