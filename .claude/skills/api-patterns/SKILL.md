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

> API design principles and decision-making. Verificado: 2026-03-18.
> **Learn to THINK, not copy fixed patterns.**

## Project-Specific Context (CryptoDuels)

CryptoDuels uses two API layers:
- **Next.js 16 App Router** REST API routes for frontend queries (balances, duel history, leaderboards)
- **WebSocket server** (`ws` library) for real-time matchmaking, duel state, and notifications

Auth: **SIWE (Sign-In With Ethereum, EIP-4361)** — wallet signature verification, NOT session-based auth.

### Architecture

```
Frontend (Next.js)
  → REST API routes for reads (balances, history, leaderboards)
  → WebSocket for real-time (matchmaking, duel updates, notifications)

Backend Worker (Node.js)
  → WebSocket handlers for game actions
  → On-chain interactions via viem (createDuel, VRF callbacks)
  → Redis/in-memory for matchmaking state
```

### WebSocket Message Format

```typescript
// Client → Server
{ type: 'join_queue', data: { gameType: 0, tierId: 1 } }
{ type: 'cancel_queue' }
{ type: 'withdraw', data: { amount: '1000000' } } // BigInt as string

// Server → Client
{ type: 'queue_joined', data: { gameType: 0, tierId: 1, position: 3 } }
{ type: 'duel_matched', data: { duelId: '42', opponent: '0x...', gameType: 0 } }
{ type: 'duel_resolved', data: { duelId: '42', winner: '0x...', prize: '1900000' } }
{ type: 'error', code: 'INSUFFICIENT_BALANCE', message: '...' }
```

### REST API Pattern (reads only)

```typescript
export async function GET(req: Request) {
    // SIWE token from Authorization header
    const address = await verifySIWEToken(req)
    if (!address) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const balance = await vaultContract.read.balances([address])
    return Response.json({ balance: balance.toString() })
}
```

### Route Handlers vs WebSocket

| Aspecto | REST (Route Handlers) | WebSocket |
|---|---|---|
| **Uso** | Reads, history, leaderboards | Matchmaking, duels, notifications |
| **Auth** | SIWE token in header | SIWE token on connect |
| **Formato** | JSON envelope | JSON messages |
| **Direccion** | Request/Response | Bidirectional |

> **Para CryptoDuels:** REST para queries + WebSocket para acciones real-time. Sin Server Actions para mutaciones criticas (todo pasa por el worker).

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
| `trpc.md` | TypeScript monorepo, type safety | TS fullstack projects |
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

