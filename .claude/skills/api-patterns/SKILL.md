---
name: api-patterns
description: API design principles and decision-making. REST vs GraphQL vs tRPC selection, response formats, versioning, pagination.
trigger: "cuando disenes APIs, elijas entre REST/GraphQL/tRPC, o configures versionado/paginacion"
scope: shared
auto_invoke:
  - "disenar API REST/GraphQL/tRPC"
  - "definir response formats"
  - "implementar versionado API"
  - "configurar paginacion"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# API Patterns

> API design principles and decision-making. Verificado: 2026-05-29.
> **Learn to THINK, not copy fixed patterns.**

## 2026 Landscape (Refresh)

The 2026 API landscape is **co-existence and specialization**, NOT replacement. Most production systems mix paradigms:
- **Frontend ↔ REST/GraphQL** (public surface)
- **Service ↔ Service ↔ gRPC** (internal high-perf)
- **TS Monorepo internal tools ↔ tRPC** (admin, dashboards)
- **Real-time ↔ WebSocket / SSE**

For CryptoDuels: **WebSocket is the API**. HTTP surfaces are auxiliary (health check, SIWE nonce, optional Server Actions for forms). NO GraphQL, NO tRPC — over-engineering without benefit given the current deployment topology.

## Project-Specific Context (CryptoDuels)

> **CryptoDuels is WS-first.** The worker's real API is the WebSocket protocol — see `message-protocol-design` for the full message contract.
> HTTP in CryptoDuels is _auxiliary_, not a co-equal layer.

**HTTP surfaces (complete list):**
1. **Worker health check** — `GET /health` or `/metrics` (no public API, internal only)
2. **SIWE nonce endpoint** — `GET /api/auth/nonce` via Next.js Route Handler (must be Route Handler, not Server Action — external/wallet-triggered, not UI-form-triggered)
3. **Next.js Route Handlers** — read queries for UI: balances, duel history, leaderboards
4. **Server Actions** — only if forms appear in the UI (mutations triggered by a human from the Next.js UI)

**WebSocket server** (`ws` 8.20.1) on the worker handles **all game actions**: matchmaking, duel state, notifications, and all fund-related operations.

Auth: **SIWE (Sign-In With Ethereum, EIP-4361)** — wallet signature verification, NOT session-based auth.

### Architecture

```
Frontend (Next.js 16 — Vercel)
  → Route Handlers for reads (balances, history, leaderboards)
  → Server Actions only for form-driven UI mutations (rare)
  → WebSocket → Worker for all real-time game actions

Backend Worker (Node.js — Railway)
  → WebSocket handlers (matchmaking, duel state, notifications)
  → HTTP /health + /metrics (internal)
  → On-chain interactions via viem (createDuel, VRF callbacks)
  → Redis/in-memory for matchmaking state
```

> The worker does NOT expose a public REST API. HTTP on the worker is operational only.

### Server Actions vs Route Handlers (Next.js 16)

**Golden rule:** If a _human_ triggers it from the UI → Server Action. If a _machine_ triggers it (wallet, webhook, external client) → Route Handler.

| Aspecto | Server Actions | Route Handlers |
|---|---|---|
| **Trigger** | UI form / button click | External client, webhook, wallet |
| **Type safety** | Automatic (TS end-to-end) | Manual |
| **Cache revalidation** | Built-in `revalidatePath` | Manual `router.refresh()` |
| **HTTP control** | Limited (POST only) | Full (any method, headers, streaming) |
| **CSRF** | Protected by Next.js origin check | Must implement manually |
| **Testing** | Harder (wrap business logic) | Easier (standard Request/Response) |

**Security note (May 2026):** Next.js 16.2.6 patches 12 vulnerabilities including CSP nonce XSS (CVE-2026-44581). Middleware is NOT a security boundary — auth checks must live in Route Handlers, Server Actions, and the Data Access Layer. Patch to 16.2.6+ immediately.

**Breaking (Next.js 15→16):** `params` in dynamic Route Handlers is now a Promise — must be awaited:

```typescript
// ✅ Next.js 16
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  // ...
}

// ❌ Old (Next.js 14 / pages pattern — breaks in 16)
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const { id } = params // TypeError in Next.js 16
}
```

**`next/after` (stable in 16.x):** Schedules non-blocking work _after_ the response has been sent — useful for audit logging and analytics in Route Handlers without blocking the user response:

```typescript
import { after } from 'next/server'

export async function POST(req: Request) {
  const body = await req.json()
  const result = await processRequest(body)

  after(async () => {
    // Runs after response is sent — non-blocking
    await auditLog({ action: 'deposit', player: body.address, amount: body.amount })
  })

  return Response.json(result)
}
```

> Use `next/after` for structured audit logs in CryptoDuels Route Handlers (deposit, withdraw confirmations). Do NOT use for anything that affects the response — it runs after the client already received the reply.

### SIWE Nonce Endpoint

The nonce endpoint is a **Route Handler**, not a Server Action — it is called by the wallet/client before the user submits a signature, not triggered by a form action:

```typescript
// app/api/auth/nonce/route.ts
export async function GET() {
  const nonce = generateSIWENonce() // random, single-use
  // store nonce with short TTL in Redis/session
  return Response.json({ nonce })
}
```

### WebSocket Message Format

See `message-protocol-design` for the full specification. Abbreviated reference:

```typescript
// Client → Server
{ type: 'join_queue', data: { gameType: 0, tierId: 1 } }
{ type: 'withdraw', data: { amount: '1000000' } } // BigInt as string

// Server → Client
{ type: 'duel_matched', data: { duelId: '42', opponent: '0x...', gameType: 0 } }
{ type: 'error', code: 'INSUFFICIENT_BALANCE', message: '...' }
```

### Route Handler Pattern (reads)

```typescript
export async function GET(req: Request) {
    const address = await verifySIWEToken(req) // SIWE token from Authorization header
    if (!address) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const balance = await vaultContract.read.balances([address])
    return Response.json({ balance: balance.toString() })
}
```

### HTTP Error Format — RFC 9457 (application/problem+json)

RFC 9457 (July 2023, supersedes RFC 7807) is the standard for HTTP error responses. All HTTP surfaces in CryptoDuels (Route Handlers, SIWE nonce endpoint, worker `/health`) MUST use this format. As of 2026, Cloudflare, Stripe, and GitHub all emit RFC 9457 errors.

**Standard fields** (all optional, but use consistently):
- `type` — URI identifying the error type (default: `"about:blank"`). Use resolvable URIs when possible.
- `title` — Short human-readable summary of the error type.
- `status` — HTTP status code (integer). Must match the actual HTTP response status.
- `detail` — Explanation specific to this occurrence (1–3 sentences).
- `instance` — URI identifying this specific occurrence; use as correlation handle for logs/traces.

```typescript
// app/api/auth/nonce/route.ts — error response example
return Response.json(
  {
    type: 'https://cryptoduels.com/errors/unauthorized',
    title: 'Unauthorized',
    status: 401,
    detail: 'SIWE signature verification failed.',
    instance: `/api/auth/nonce`,
  } satisfies ProblemDetail,
  {
    status: 401,
    headers: { 'Content-Type': 'application/problem+json' },
  }
)
```

**Extension fields** (add as needed): `traceId`, `errors` (Zod validation errors array), `retryAfter`.

**Rule:** Always set `Content-Type: application/problem+json` — this is what distinguishes a problem detail from a generic JSON error and enables machine-readable parsing by API clients and monitoring pipelines.

### Anti-Patterns (CryptoDuels-specific)

- **Agregar GraphQL o tRPC al worker** — sobre-ingeniería. El worker no necesita un servidor HTTP con API pública.
- **Usar Server Actions para el SIWE nonce** — la nonce es llamada por el wallet (máquina), no por un form (humano). Debe ser Route Handler.
- **Usar middleware como barrera de seguridad** — el middleware de Next.js NO es una barrera de auth. Los checks de auth van en Route Handlers y Server Actions.
- **REST endpoints para acciones de duelo** — todo lo que mueve estado de juego va por WebSocket. Un REST endpoint para `createDuel` es un anti-patrón en este sistema.

---

## Selective Reading Rule

**Read ONLY files relevant to the request!** Check the content map, find what you need.

---

## Content Map

| File | Description | When to Read |
|------|-------------|--------------|
| `api-style.md` | REST vs GraphQL vs tRPC decision tree | Choosing API type |
| `rest.md` | Resource naming, HTTP methods, status codes | Designing REST API |
| `response.md` | Envelope pattern, error format, pagination | Response structure |
| `graphql.md` | Schema design, when to use, security | Considering GraphQL |
| `trpc.md` | TypeScript monorepo, type safety, v11 GA | TS fullstack projects |
| `hono.md` | Edge / multi-runtime, RPC mode (`hc()`) | Edge APIs, Express drop-in, post-MVP worker REST growth |
| `versioning.md` | URI/Header/Query versioning | API evolution planning |
| `auth.md` | JWT, OAuth, Passkey, API Keys | Auth pattern selection |
| `rate-limiting.md` | Token bucket, sliding window | API protection |
| `documentation.md` | OpenAPI/Swagger best practices | Documentation |
| `security-testing.md` | OWASP API Top 10, auth/authz testing | Security audits |

---

## Related Skills

| Need | Skill |
|------|-------|
| Database design | `database-design` |
| Error handling | `error-handling-patterns` |
| Auth patterns | `auth-implementation-patterns` |
| Idempotency | `idempotency-patterns` |
| Security audit | `audit-security` |

## CryptoDuels Cross-References

| Necesidad | Skill |
|-----------|-------|
| Validar inputs de API (Zod, esquemas) | `data-validation-patterns` |
| Resiliencia en llamadas a RPC/external APIs | `resilience-patterns` |
| Concurrencia en handlers (mutex, nonce queue) | `concurrency-patterns` |
| Autenticacion SIWE en endpoints REST y WS | `siwe-authentication` |
| Transacciones operator (nonce, retries) | `operator-wallet-management` |
| Formato de mensajes WebSocket | `message-protocol-design` |
| Rate limiting en rutas Next.js | `nextjs-rate-limiting-protection` |

---

## Unique ID Generation

### On-Chain: Contract-Authoritative IDs

The `duelId` is an auto-incremented `uint256` inside the smart contract. This is the **single source of truth** for any operation that touches funds (create, resolve, cancel, withdraw). Never generate duel IDs off-chain — the contract owns this counter.

```solidity
uint256 public nextDuelId; // incremented in createDuel()
```

### Off-Chain: Correlation IDs

Off-chain systems (WebSocket messages, matchmaking queue, operator tx dedup) need their own IDs for tracking. These are **correlation IDs** — they reference or accompany the on-chain `duelId` but never replace it.

Use cases:
- **WS message tracking**: client sends action, server replies with same `correlationId`
- **Matchmaking queue entries**: track queue position before a duel exists on-chain
- **Operator tx dedup**: prevent duplicate `createDuel` submissions during retries
- **Share links**: short URL-safe IDs for sharing duel results (`?duel=abc123`)

### Options Compared

| Format | Ordered | Length | Encoding | Sortable | Best For |
|--------|---------|--------|----------|----------|----------|
| **UUID v4** | No | 36 chars | Hex + dashes | No | Generic correlationId where order doesn't matter |
| **UUID v7** | Yes (time) | 36 chars | Hex + dashes | As string (with care) | Duel history queries needing time order |
| **ULID** | Yes (time) | 26 chars | Crockford Base32 | Yes (string sort = time sort) | Display + sort + DB indexes |
| **nanoid** | No | Configurable | URL-safe Base64 | No | Short share links, URL slugs |

### Decision for CryptoDuels

| Context | ID Type | Why |
|---------|---------|-----|
| Fund operations (create, resolve, cancel) | On-chain `uint256 duelId` | Contract is authoritative. No ambiguity. |
| Off-chain correlation (WS, queue, dedup) | **ULID** | Time-sortable, no collision across worker instances, 26 chars, string-sortable in DB |
| Share links | **nanoid** (10-12 chars) | Short, URL-safe, human-friendly |

```typescript
import { ulid } from 'ulidx'

// Matchmaking queue entry
const queueEntry = {
  correlationId: ulid(), // 01HZXK3V7P8QRTG5N2M1JDWC4E
  player: '0x...',
  gameType: 0,
  tierId: 1,
}

// WS message with correlation
const wsMessage = {
  type: 'join_queue',
  correlationId: ulid(),
  data: { gameType: 0, tierId: 1 },
}

// After on-chain creation, link both IDs
const duel = {
  duelId: 42n,                    // from contract event
  correlationId: queueEntry.correlationId, // tracks the full lifecycle
}
```

### Package

Use **`ulidx`** (TypeScript-native, zero dependencies, ESM-first). Avoid the original `ulid` package — it is unmaintained and has CJS-only issues in modern ESM setups.

```bash
pnpm add ulidx
```

For nanoid (share links only):

```bash
pnpm add nanoid
```

### Anti-Patterns

- **Sequential IDs off-chain** — reveals business metrics (total duels, growth rate) and is predictable (attacker can enumerate). Always use random or time+random IDs off-chain.
- **Using off-chain IDs for fund operations** — the contract `duelId` is the only valid reference for `resolveDuel()`, `cancelDuel()`, etc. Off-chain IDs are for correlation only.
- **UUID v4 for sortable queries** — if you need time ordering (duel history, audit logs), use ULID or UUID v7. UUID v4 requires a separate `createdAt` column and index.
- **Generating duel IDs off-chain and passing to contract** — creates race conditions and ID conflicts between worker instances. Let the contract auto-increment.

---

## Cursor Pagination (CryptoDuels reads)

For CryptoDuels REST reads (duel history, leaderboard, transaction log), **cursor pagination is the default** — datasets grow continuously and offset pagination degrades on large tables.

### Pattern

```typescript
// Request: GET /api/duels?limit=20&after=<opaque_cursor>
// Response envelope:
{
  data: [...],
  pagination: {
    nextCursor: "eyJpZCI6MTAwLCJjcmVhdGVkQXQiOiIyMDI2LTA1LTAxIn0",
    hasMore: true,
  }
}
```

### Rules
- **Opaque cursors**: Base64-encode `{lastId, lastSortKey}`. NEVER expose raw DB IDs as the cursor (clients hard-code them, breaking future schema changes).
- **Keyset SQL underneath**: `WHERE (created_at, id) < (?, ?) ORDER BY created_at DESC, id DESC LIMIT ?`. Composite index `(created_at DESC, id DESC)` mandatory.
- **Server-enforced max page size** (e.g. 100). NEVER trust client `limit`.
- **Invalid/malformed cursor → `400 Bad Request`**; **expired cursor → `410 Gone`**: both require client to restart pagination.
- **Always include `hasMore`** so clients don't infer end-of-data from short pages.
- For duel history specifically: use `(blockNumber DESC, logIndex DESC)` as the keyset — guarantees deterministic order matching on-chain causality, even if `created_at` collides.

### When NOT cursor

Use **offset pagination** ONLY for:
- Leaderboard top-N (small, capped, page-jump UX needed)
- Admin dashboards with explicit "page 5 of 12" UI

Both cases must cap `offset` at a low number (e.g. 1000) to prevent slow-scan abuse.

---

## Decision Checklist

Before designing an API:

- [ ] **Asked user about API consumers?**
- [ ] **Chosen API style for THIS context?** (REST/GraphQL/tRPC)
- [ ] **Defined consistent response format?**
- [ ] **Planned versioning strategy?**
- [ ] **Considered authentication needs?**
- [ ] **Planned rate limiting?**
- [ ] **Documentation approach defined?**

---

## Anti-Patterns

**DON'T:**
- Default to REST for everything
- Use verbs in REST endpoints (/getUsers)
- Return inconsistent response formats
- Expose internal errors to clients
- Skip rate limiting
- Use `error.flatten()` — genera formato diferente a `error.format()`, mantener consistencia
- Cast params con `as Type` sin Zod — usar `z.enum().parse()` o `.safeParse()`
- Send BigInt as number in JSON — always serialize as string (`amount.toString()`)

**DO:**
- Choose API style based on context
- Ask about client requirements
- Document thoroughly
- Use appropriate status codes

---

## Serverless Constraints

Route Handlers desplegados como funciones serverless tienen limitaciones:
- No WebSockets (usar polling o SSE)
- No estado compartido entre requests (usar DB o Redis)
- No escritura a filesystem (usar object storage)
- Tiempo de ejecucion limitado (mover operaciones largas a queues)

### Anti-patrones
- **NO hardcodear status 500 en catch blocks** — Extraer el status code real del error tipado. SIEMPRE usar el code del error, NUNCA asumir 500.
- **NO defensive optional chaining en campos required** — `duel?.player1?.address || "unknown"` enmascara data integrity bugs. Si el campo es required, acceder directamente para que null lance TypeError (fail loudly).
- **NO `string` en DTOs cuando el dominio tiene union types** — DTOs deben preservar tipos del dominio (`DuelStatus`, `GameType`) en vez de widening a `string`.
- **NO serializar BigInt como number en JSON** — BigInt no es serializable por `JSON.stringify`. Siempre convertir a string: `amount.toString()`. En el cliente, usar `BigInt(amountString)` para reconstruir.

