---
name: message-protocol-design
description: >-
  WebSocket message protocol design for CryptoDuels. Message envelope
  (type, version, timestamp, correlationId), request/response over WS
  with correlation matching, full message catalog (inbound/outbound),
  versioning for backward compatibility, message size limits, heartbeat
  protocol (ping/pong), error message format, and JSON serialization
  rules (BigInt handling).
  Triggers on message protocol, envelope, correlationId, message type,
  message version, WS message, message catalog, request response WS.
trigger: "cuando se diseña o extiende el protocolo de mensajes WebSocket"
scope: shared
auto_invoke:
  - "Designing WebSocket message format"
  - "Adding new message types to the protocol"
  - "Implementing request/response over WebSocket"
  - "Versioning message protocol for compatibility"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/messages/**"
    - "**/*message*"
    - "**/*protocol*"
    - "**/schemas/ws*"
  priority: 70
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/protocol-catalog.md` — load only when looking up existing message types or designing new ones for the full catalog
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> **Refresh 2026-11-10 (patch)** — `ws 8.22.2` (2026-11-07): `URL` userinfo now percent-decoded (`#2352`), and the `WebSocket` constructor no longer mutates `url.URL` objects (`#2353`). No breaking changes. [release](https://github.com/websockets/ws/releases/tag/8.22.2). Zod latest es **4.6.7** (2026-10-12), que corrige **CVE-2023-54404** (consumo de memoria no controlado en `z.array()` sin `.max()`): el pin del repo (`^4.6.7`) ya está en la versión segura, y la mitigación documentada abajo —todo `z.array()` en frontera WS con `.max(N)`— sigue siendo obligatoria ([issue #6643](https://github.com/colinhacks/zod/issues/6643)). `z.validate(schema, input)` (4.6.0) devuelve `boolean` sin construir `ZodError`: hasta ~35× más rápido que `.safeParse().success` en el path de rechazo, y es la forma correcta de validar mensajes entrantes en el hot path del WS ([blog 4.6](https://zod.dev/blog/zod-4-6), [changelog](https://zod.dev/v4/changelog)). Semántica nueva a tener en cuenta: los `errorMap` son lazy —solo se ejecutan al leer `result.error`—, así que un `errorMap` con side-effects ya no corre en el parse ([blog 4.6](https://zod.dev/blog/zod-4-6)). Deprecaciones vigentes de Zod 4 que afectan al catálogo de mensajes: `z.string().email()/.uuid()/.base64()/.ipv4()/.ipv6()` → formas top-level (`z.email()`, `z.uuid()`, …); `z.nativeEnum()` → `z.enum()`; `ZodError.format()`/`.flatten()` → `z.treeifyError()` ([changelog](https://zod.dev/v4/changelog)). En `ws`: `8.22.1` (2026-10-31) usa `http.websocketMask()`/`http.websocketUnmask()` nativos en lugar de `bufferutil` y `Sender.frame()` deja de retornar chunks vacíos — si algún consumidor trataba el chunk vacío como fin de flujo, cambia la semántica ([release](https://github.com/websockets/ws/releases/tag/8.22.1)); `8.22.0` añade la opción `protocols` al constructor de `WebSocketServer` ([release](https://github.com/websockets/ws/releases/tag/8.22.0)).
>
> Verificado: 2026-11-10. Zod ^4.6 (resuelve a 4.6.5, npm latest 4.6.7) para validacion de mensajes (ver skill `zod-4`). **CRÍTICO: CVE-2023-54404 — Zod ≤ 4.6.5 vulnerable a memory exhaustion via unbounded `z.array()`**: cualquier schema de mensaje WS con `z.array()` sin `.max()` es un vector de ataque. Mitigacion: TODOS los `z.array()` en esquemas de frontera WS llevan `.max(N)` explícito. Revertir a 4.6.5 si se ha hecho bump no planificado. Fuente: https://www.cve.org/CVERecord?id=CVE-2023-54404.
>
> ws 8.22.0 (npm latest, 2026-09) — pnpm-lock resuelve 8.21.3 (delta: bump pendiente). `maxBufferedChunks`/`maxFragments` DoS defense (BLOCKER per GGA), `ws.terminate()` para heartbeat timeout. 8.22.0 feature: `protocols` option para subprotocol validation (https://github.com/websockets/ws/releases/tag/8.22.0). 8.21.2: permessage-deflate CVE — CryptoDuels ya tiene `perMessageDeflate: false` (https://github.com/websockets/ws/releases/tag/8.21.2). 8.21.1: empty fragments count, reduced defaults (https://github.com/websockets/ws/releases/tag/8.21.1). 8.21.3: hotfix (https://github.com/websockets/ws/releases/tag/8.21.3). Protocolo de mensajes vigente. Zod 4.6.0 perf: `.validate()` / `.validateAsync()` a Zod Classic — devuelven `{ success: boolean, error?: ZodError }` sin throw (compatible con patrones existentes, `safeParse` para extraccion de error, `.validate()` para quick-reject booleano). Zod 4.5.0 perf: `z.compile()` AOT 3–9× más rápido en parse (compilar el `ClientMessageSchema` una vez en startup). `safeParse` fail path 7.5× más rápido sin stack trace. Zod 4.6 NO breaking para CryptoDuels. Zod 4.5.0 breaking NO aplicables: `z.iso.datetime()` exige segundos (no usamos); `.min()`/`.max()` cuentan code points (ASCII puro); `__proto__` stripped en catchall. Zod 4.4.0 BREAKING: `.merge()` DEPRECATED — usar `.extend()` (https://github.com/colinhacks/zod/releases/tag/v4.4.0); `z.undefined()` ahora REQUERIDA; `z.discriminatedUnion` no soporta `.refine()`/`.transform()` (https://github.com/colinhacks/zod/issues/3237); prototype pollution hardening (CWE-1321, BLOCKER). Zod 4.4.3: fix regression de catch para keys ausentes (https://github.com/colinhacks/zod/releases/tag/v4.4.3).
>
> Refresh 2026-05 (primera iteración): añadidos modos de compatibilidad formales (BACKWARD/FORWARD/FULL), pipelining sobre WS, trace context propagation opcional, in-band token renewal, y micro-pattern serialize-once-broadcast-many.
>
> Refresh 2026-05 (segunda iteración — deep): añadida sección "Schema Validation at the Boundary" con patrón `z.discriminatedUnion` + `safeParse`, boundary-validation principle, y `maxPayload` DoS enforcement. Zod schemas en `references/protocol-catalog.md`. Principios evergreen sin cambios.
>
> Refresh 2026-07 (deep): ws 8.21.0 DoS defense (`maxBufferedChunks`/`maxFragments`), `ws.terminate()` para heartbeat, `z.uuid()` para correlationId (hoy: ULID tolerante), BigInt replacer crash warning, nuevos anti-patterns.

# WebSocket Message Protocol Design

## Protocol Overview

CryptoDuels uses **JSON over WSS** for all frontend ↔ worker communication. No Socket.IO — raw `ws` library. Every message follows a standard envelope; the `type` field is the discriminator for routing.

```
Client                          Worker
  │──── JSON text frame ────────▶│
  │     { type, v, ts, correlationId?, data }
  │                               │ parse → route by type → handler
  │◀─── JSON text frame ─────────│
  │     { type, v, ts, correlationId?, data }
```

**Why JSON over binary (MessagePack/Protobuf):** CryptoDuels messages are small (< 4KB), low-frequency (human-paced duels), and need human-readable debugging. JSON adds < 1ms overhead per message — irrelevant at this scale. Binary formats add schema complexity without measurable benefit.

## Message Envelope

Every message — inbound or outbound — uses this envelope. **El catálogo vivo es `apps/worker/src/ws/schemas.ts`** (el frontend no importa los schemas de `packages/shared/src/schemas/ws-messages.ts`; usa los tipos de `types/message.ts`). Ver `data-validation-patterns` §5 para el estado real y por qué no están unificados:

```typescript
import { z } from 'zod';

// packages/shared/src/schemas/ws-messages.ts — actual schema
const versionField = z.number().int().min(1).default(1).optional();

export const WsEnvelopeSchema = z.object({
  type: z.string().min(1),
  v: versionField,
  correlationId: z.string().ulid('must be a valid ULID v1').max(26).optional(),
});
```

Individual message variants extend the envelope with their specific fields (e.g., `payload`, `correlationId`): the envelope base only guarantees `type` and optional `v`.

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `type` | `string` | Yes | Message type identifier (snake_case). Discriminator for Zod `discriminatedUnion` |
| `v` | `number` | No (default 1) | Protocol version integer. `z.number().int().min(1).default(1).optional()` |
| `correlationId` | `string` | No | ULID (26 chars, Crockford base32). Present on state-mutating requests for idempotency (Redis SET NX, 5 min TTL) |
| `payload` | `object` | Varies | Message-specific payload. Wire field is `payload` (not `data`) |

## Message Catalog — Inbound (Client → Server)

| Type | Wire shape | Pattern |
|------|------------|----------|---------|
| `auth` | `{ token: string }` | `auth_ok` \| `error` | Request/Response |
| `join_queue` | `{ gameType: GameType, tier: Tier }` | `queued` \| `error` | Request/Response |
| `leave_queue` | `{}` | `queue_left` \| `error` | Request/Response |
| `ping` | `{}` | `pong` | Request/Response |

> ⚠️ **The table above reflects the legacy protocol catalog (`references/protocol-catalog.md`). The actual codebase has evolved — see the Zod schemas in `packages/shared/src/schemas/ws-messages.ts` and `apps/worker/src/ws/schemas.ts` for the canonical message types.**
>
> Actual inbound message types in the codebase (as of 2026-10-12):
> - `auth:siwe` / `auth:resume` — SIWE auth or resume with saved session
> - `queue:join` / `queue:leave` — matchmaking queue join/leave
> - `duel:choose` — make a choice in a game (e.g., CoinFlip CARA/CRUZ)
> - `duel:cancel` — cancel an active duel
> - `ping` / `ack` — heartbeat / acknowledgement
> - `chess:move` / `chess:resign` / `chess:draw_offer` / `chess:draw_accept` — chess moves and game actions
> - `pong:paddle_input` / `pong:resign` — pong game input
> - `commit:submit` / `reveal:submit` — commit-reveal game protocol
>
> Actual outbound message types:
> - `queue:position_update` / `queue:heartbeat` — queue position updates
> - `duel:committed` / `opponent:committed` / `duel:revealed` / `timeout:claimed` / `duel:committed:resolve` — commit-reveal state machine
>
> All schemas use `z.discriminatedUnion('type', [...])` for O(1) routing. No `data` field — payload is under `payload`. No `ts` field. Version is `z.number().int().min(1).default(1).optional()` (forward-compatible).

## Message Catalog — Outbound (Server → Client)

| Type | Wire shape | Trigger |
|------|------------|---------|
| `queue:position_update` | `{ payload: { position: number } }` | Queue position changes |
| `queue:heartbeat` | `{ payload: { queueDepth: number } }` | Queue depth updates |
| `duel:committed` | `{ payload: { duelId: string, player: string } }` | Player committed |
| `opponent:committed` | `{ payload: { duelId: string, revealDeadlineBlock: number } }` | Opponent committed |
| `duel:revealed` | `{ payload: { duelId: string, player: string } }` | Commit revealed |
| `timeout:claimed` | `{ payload: { duelId: string, winner: string } }` | Timeout forfeit |
| `error` | `{ payload: { code: number; message: string; cid?: string } }` | Error |
| `pong` | `{}` | Response to client `ping` |

Actual outbound message types (as of 2026-10-12): el catálogo vivo es `apps/worker/src/ws/schemas.ts`; `packages/shared/src/schemas/ws-messages.ts` solo aporta `CorrelationId`, `SiweAuthPayloadSchema` y `SKILL_GAME_TYPE`. Legacy types (`auth_ok`, `queued`, etc.) are defined in `references/protocol-catalog.md` for reference only.

## Request/Response Pattern

Client sends a message with `correlationId` set to a ULID. Server echoes the same `correlationId` in its response. Client matches response to pending request via the `correlationId` map.

```
Client                           Worker
  │─── { type:"join_queue",        │
  │      correlationId:"abc-123", ... } ────▶│
  │                                 │ process...
  │◀─── { type:"queued",           │
  │       correlationId:"abc-123", ... } ────│
```

Rules:
- Client sets a **10-second timeout** per request. No response → reject promise → show error.
- Server **always** echoes `correlationId` on direct responses. Never on unsolicited push events.
- `error` message includes `correlationId` when it is responding to a specific request.
- Implementation: `references/protocol-catalog.md` → `CorrelationManager`.

### Pipelining (parallel requests)

WebSocket is full-duplex — do NOT serialize HTTP-style. Multiple in-flight requests with distinct `correlationId`s are explicitly supported and should be the default for independent operations.

```ts
// GOOD — fire in parallel, await all
const [auth, queue, balance] = await Promise.all([
  ws.request('auth', { token }),
  ws.request('join_queue', { gameType: 'coin_flip', tier: '5' }),
  ws.request('get_balance', {}),
]);

// BAD — sequential round-trips waste the persistent connection
await ws.request('auth', { token });
await ws.request('join_queue', { ... });
await ws.request('get_balance', {});
```

`CorrelationManager` MUST handle out-of-order responses — never assume FIFO. The `correlationId` is the only ground truth for matching response → request. Per-player request cap (10 in-flight) prevents queue exhaustion.

## Fire-and-Forget vs Request/Response

| Pattern | Messages |
|---------|----------|
| **Request/Response** (client sends `correlationId`) | `auth`, `join_queue`, `leave_queue`, `ping` |
| **Server push** (no `correlationId`, unsolicited) | `matched`, `duel_created`, `duel_pending_vrf`, `duel_result`, `duel_cancelled`, `balance_updated` |
| **Response only** (server echoes `correlationId`) | `auth_ok`, `queued`, `queue_left`, `pong`, `error` (when replying to request) |

Server-initiated events are always fire-and-forget. The client must handle them via event listeners, not awaited promises.

## Versioning Strategy

The `v` field in the envelope is an integer, currently `1`.

| Change type | Action | Rationale |
|-------------|--------|-----------|
| Add optional field to existing `payload` | No version bump | Tolerant reader — clients ignore unknown fields |
| Add new `type` value | No version bump | Unknown types are silently ignored by old clients |
| Change existing field type or name | Bump `v` to `2` | Breaking — old clients cannot parse correctly |
| Remove existing field | Bump `v` to `2` | Breaking — old clients may depend on it |
| Remove existing `type` | Bump `v` to `2` | Breaking — old clients may send it |

**Migration window:** During `v1 → v2` rollout, the worker accepts both `v:1` and `v:2` simultaneously for 30+ days. After migration, `v:1` messages receive an `error` with code `4010`.

**Client upgrade detection:** On `error` with code `4010` ("version mismatch"), client shows "Please refresh the page" banner.

### Compatibility Modes (formal contract)

Borrowed from schema-registry vocabulary. CryptoDuels target: **`FULL` compatibility within a major `v` version**, `BACKWARD_TRANSITIVE` across major versions during the migration window.

| Mode | Meaning | When to use |
|------|---------|-------------|
| `BACKWARD` | New worker reads old client messages | Default for inbound — worker upgrades before clients |
| `FORWARD` | Old client reads new worker messages | Default for outbound — workers add fields, old clients ignore |
| `FULL` | Both directions safe | Required for additive changes within same `v` |
| `BACKWARD_TRANSITIVE` | New worker reads ALL prior `v` versions | Required during `v1→v2` rollout window |

**Schema evolution rules (cryptoduels playbook):**
- **Additive only within a `v`** — never rename or delete a field; only add.
- **New fields MUST have a sensible default** the worker substitutes when reading old client messages, and old clients tolerate when reading new worker messages.
- **Tolerant reader on both sides** — Zod 4 schemas use `z.looseObject()` on outbound parsing in clients; worker uses `z.strictObject()` on inbound (security boundary).
- **Renames require an alias period** — emit both `oldField` and `newField` in outbound for one full migration window, then drop `oldField` when bumping `v`.
- **Type widening is safe** (e.g. `number` → `number | string` for amounts), narrowing is breaking.
- **Lint in CI** — every PR that touches `packages/shared/schemas/ws-messages.ts` must pass a schema-diff check (proposed: a script that compares Zod schemas across branches and flags removals/renames).

## Error Message Format

```typescript
// error message payload shape — uses `cid` for client correlation tracking
{
  code: number;
  message: string;
  cid?: string;
}
```

| Code | Name | Description |
|------|------|-------------|
| `4001` | `auth_failed` | Invalid or expired SIWE token |
| `4003` | `forbidden` | Action not permitted for this address |
| `4004` | `not_found` | Referenced duel or resource does not exist |
| `4008` | `heartbeat_timeout` | No ping received within 60s — connection closed |
| `4010` | `invalid_message` | Malformed JSON, missing fields, or unknown `v` |
| `4011` | `rate_limited` | Too many messages from this client |
| `4020` | `already_in_queue` | Client attempted to join queue while already queued |
| `4021` | `already_in_duel` | Client attempted to join queue while in active duel |
| `4022` | `not_in_queue` | `leave_queue` called when not queued |
| `5000` | `internal_error` | Unexpected server error |
| `5001` | `rpc_unavailable` | Ronin RPC unreachable — cannot submit or read tx |

Error `correlationId` is populated when the error is a direct response to a client request with a `correlationId`.

## JSON Serialization Rules

WebSocket JSON cannot natively carry `BigInt`. All on-chain numeric values MUST be serialized as strings.

| Value type | Wire format | Example |
|------------|-------------|---------|
| USDC amount (6 decimals) | `string` raw units | `"10000000"` (= 10 USDC) |
| Ethereum address | `string` checksum | `"0xABCD...ef01"` |
| Transaction hash | `string` hex | `"0xabc123..."` |
| Duel ID (`bytes32`) | `string` hex | `"0x000...001"` |
| VRF seed | `string` hex | `"0xdeadbeef..."` |
| Unix timestamp | `number` ms | `1710000000000` |
| Protocol version | `number` integer | `1` |
| Queue position | `number` integer | `3` |

**BigInt guard (worker):**
```typescript
JSON.stringify(msg, (_, v) => typeof v === 'bigint' ? v.toString() : v)
```

**BigInt guard (frontend):**
Parse USDC strings back to `bigint` only when passing to viem/wagmi. Never store as `number` — precision loss above 2^53.

## Message Size Limits

| Direction | Limit | Enforcement |
|-----------|-------|-------------|
| Inbound (client → server) | 4 KB | `maxPayload: 4 * 1024` on WebSocketServer — `apps/worker/src/ws/server.ts` |
| Outbound (server → client) | 4 KB | Architectural limit — `duel_result` is the largest message |

Exceeding 4 KB inbound is a protocol violation. Legitimate client messages (auth payload, game selection) are < 2 KB.

### DoS defense at WebSocketServer level (`apps/worker/src/ws/server.ts`)

```typescript
const wssOptions = {
  noServer: true,
  maxPayload: 4 * 1024,      // 4 KB — control JSON only
  clientTracking: false,     // We manage sessions ourselves
  perMessageDeflate: false,   // CRIME attack prevention (ws 8.21.2 CVE)
  maxBufferedChunks: 1024,    // DoS defense: limit fragmented chunks
  maxFragments: 256,          // DoS defense: limit fragments per message
};
```

The `maxPayload` option on `ws.WebSocketServer` drops oversized frames at the transport level with close code `1009`, before any JSON parsing. This prevents memory exhaustion attacks via crafted large frames.

**ws 8.21.0+ DoS defense-in-depth**: `maxBufferedChunks` and `maxFragments` prevent fragmented frame attacks where an attacker sends thousands of tiny fragments that pass `maxPayload` but exhaust memory. Per GGA rules, all three options must be set together for any fund-adjacent service.

**ws 8.21.2+ permessage-deflate hardening**: `8.21.2` patched a permessage-deflate vulnerability where attackers with gzip decompression enabled could bypass `maxPayload` limits via inflated frames. CryptoDuels disables compression entirely: `perMessageDeflate: false` on the WebSocketServer config. This is not a workaround — it is the primary defense. Compression adds ~2ms CPU per message (baseline 5ms), and for a P2P gaming platform the throughput benefit is negligible. Per GGA: fund-adjacent services MUST disable permessage-deflate. See https://github.com/websockets/ws/releases/tag/8.21.2 and https://github.com/websockets/ws/releases/tag/8.21.3.

## Heartbeat Protocol

```
Client (every 30s)              Worker
  │──── { type:"ping", ... } ──▶│
  │◀─── { type:"pong", ... } ───│

  No ping for 60s:
                                 │── close(4008, "heartbeat_timeout")
  No pong for 60s:
  │── close + reconnect
```

- **Client** sends `ping` every 30s via `setInterval`.
- **Worker** resets a 60s inactivity timer on every received message (not just pings).
- On timer expiry: worker sends close frame `4008`, then calls `ws.terminate()` (immediate `socket.destroy()` — no 30s close handshake delay).
- **`ws.terminate()` vs `ws.close()`**: `close()` initiates a close handshake with up to 30s delay (`closeTimeout`). For heartbeat timeouts, use `terminate()` for instant teardown. Use `close()` only for graceful shutdown.
- **Client reconnect** on any unexpected close: exponential backoff starting at 1s, cap at 30s.

## In-Band Token Renewal

SIWE sessions are long (hours), but the WS connection can outlive the JWT lifetime. Plan for renewal **without dropping the connection**.

```ts
// Server detects token approaching expiry → push renewal hint
{ type: "auth_renew_required", v: 1, ts: ..., payload: { expiresInMs: 60000 } }

// Client responds with new SIWE re-sign (uses correlationId)
{ type: "auth_renew", v: 1, ts: ..., correlationId: "...", payload: { token: "<new-jwt>" } }

// Server confirms or rejects
{ type: "auth_renewed", v: 1, ts: ..., correlationId: "...", payload: { expiresAt: ... } }
// or
{ type: "error", v: 1, ts: ..., correlationId: "...", payload: { code: 4001, message: "renewal failed" } }
```

Rules:
- Worker pushes `auth_renew_required` when JWT has < 60s left.
- Client has up to 30s to send `auth_renew`. After that, worker closes with `4001`.
- Renewal failure → close with `4001` → client reconnects from scratch (full SIWE).
- During renewal in-flight, hold non-critical messages; reject deposit/withdraw with `4003` until confirmed.
- Cross-ref: `siwe-authentication` skill for nonce + signature mechanics.

## Trace Context Propagation (optional)

For distributed observability (OpenTelemetry), add an **optional** `tc` field to the envelope. WebSocket frames have no headers, so trace context lives inside the payload.

```ts
interface Envelope<T> {
  type: string;
  v: 1;
  ts: number;
  correlationId?: string;
  tc?: { traceparent: string; tracestate?: string }; // W3C trace-context
  payload: T;
}
```

- **Worker**: extract `tc` on inbound, start a span with that parent. Inject the worker's outbound `tc` so frontend can correlate the response.
- **Frontend**: inject the active OTel span context into outbound `tc`.
- **Sampling**: 1% of messages in production, 100% in staging — keeps overhead < 1ms per message.
- **Privacy**: `tc` MUST NOT carry PII or correlationIds outside the trace standard. Use `correlationId` for app-level correlation.

## Performance: Serialize Once, Send Many

When pushing the **same** outbound message to multiple recipients (e.g. `matched` to two players, future broadcasts), serialize ONCE and reuse the buffer. JSON.stringify is the dominant cost in fan-out.

```ts
// GOOD
const payload = JSON.stringify(matchedMsg);
ws1.send(payload);
ws2.send(payload);

// BAD — re-serializes for each recipient
[ws1, ws2].forEach(ws => ws.send(JSON.stringify(matchedMsg)));
```

For per-recipient personalisation (e.g. `opponent` field differs), serialize per-recipient — but in CryptoDuels, `matched` carries the SAME body to both players (each side learns the other's address). Personalisation is the exception, not the rule.

## Schema Validation at the Boundary

**Principle:** validate inbound messages at the WS adapter layer — the moment the raw frame arrives — before dispatching to any domain handler. Never pass unvalidated data into the business logic layer.

```
ws.on('message', rawFrame)
        │
        ▼
  [WS Adapter] ← validate here with z.discriminatedUnion (boundary)
        │
        ├─ success → dispatch to domain handler (payload is typed)
        └─ failure → send error envelope, close with 4010
```

Domain handlers (matchmaking, duel orchestration) receive fully-typed, validated objects. They must NEVER call `safeParse` or `JSON.parse` — that is the adapter's responsibility.

### Inbound discriminated union (Zod 4) — actual codebase patterns

Defined in `packages/shared/src/schemas/ws-messages.ts`, consumed by `apps/worker/src/ws/schemas.ts`.

```typescript
// packages/shared/src/schemas/ws-messages.ts
import { z } from 'zod';

// Forward-compatible version — default 1, accepts v >= 1
const versionField = z.number().int().min(1).default(1).optional();

// ULID: 26 chars, base32-encoded, timestamp-ordered
const ulidField = z.string().ulid('must be a valid ULID v1').max(26);

// Discriminated union with variant-level fields
export const QueueJoinSchema = z.object({
  type: z.literal('queue:join'),
  v: versionField,
  correlationId: ulidField.optional(),
  payload: z.object({
    tier: z.number().int().min(1).max(6),
    gameType: z.literal(3).optional(),   // 3 = CHESS, 4 = PONG
  }),
});

// Discriminated union of ALL valid client messages
export const ClientMessageSchema = z.discriminatedUnion('type', [
  AuthMessageSchema,
  QueueJoinSchema,
  QueueLeaveSchema,
  DuelChooseSchema,
  ChessMoveSchema,
  PongPaddleInputSchema,
  CommitRevealSubmitSchema,
  // ... etc
]);
```

> `z.discriminatedUnion` is O(1) vs O(n) `z.union` — it reads the `type` key first and branches directly. Always prefer it when the discriminator is a literal string.
>
> **CRITICAL — Zod 4.4 breaking changes for message schemas:**
> - `.merge()` is now DEPRECATED and LAUNCHES if the receptor schema has `.refine()` or `.safeRefine()`. **Always use `.extend()`** (which `QueueJoinSchema` already uses — this catalog uses `.extend()` pattern correctly). If migrating legacy code that uses `.merge()`, replace with `.extend({ … })` (no second arg). Source: https://github.com/colinhacks/zod/releases/tag/v4.4.0.
> - `z.undefined()` now makes the property **required** (previously was optional). If a schema previously used `z.undefined()` to exclude a field, replace with `z.void()` on `.transform()` or remove the field entirely. Source: https://github.com/colinhacks/zod/releases/tag/v4.4.0.
> - `z.discriminatedUnion` variants cannot use `.refine()` or `.transform()` — use `.catch()` or pre-process before the union. Source: https://github.com/colinhacks/zod/issues/3237.
> - Zod 4.4.3 fixed a regression where `catch` on object schemas failed for absent keys — ensure all schemas use `catch(default)` as fallback. Source: https://github.com/colinhacks/zod/releases/tag/v4.4.3.
> - `z.enum(['coin_flip','dice','higher_lower'])` preserves TypeScript string literal types better than `z.enum([...]).transform()` — no runtime coercion overhead. Prefer `z.enum` over `z.union` for game type / tier enums.
> - Zod 4.4.0 prototype pollution hardening: catchall paths skip `__proto__` keys automatically (CWE-1321). This means `z.looseObject()` on outbound client-side parsing is safe — but inbound worker-side must still use `z.strictObject()` as the security boundary. Source: https://github.com/colinhacks/zod/releases/tag/v4.4.0.

### safeParse in the WS handler (worker)

```typescript
// apps/worker/src/ws/schemas.ts
import { ClientMessageSchema } from '@cryptoduels/shared/schemas/ws-messages';
import { z } from 'zod';

// BEST PRACTICE — zod 4.5.0: compile AOT once at startup (3–9× faster parse)
const CompiledInboundSchema = z.compile(ClientMessageSchema);

ws.on('message', (raw: Buffer) => {
  // 1. Parse JSON
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.toString());
  } catch {
    ws.close(1008);
    return;
  }

  // 2. Validate schema at the boundary (compiled schema = AOT optimized)
  const result = CompiledInboundSchema.safeParse(parsed);
  if (!result.success) {
    const cid = (parsed as Record<string, unknown>)?.correlationId as string | undefined;
    // send error envelope to client
    return; // do NOT close — schema errors may be client bugs, not attacks
  }

  // 3. Dispatch typed message — result.data is fully typed here
  dispatch(result.data);
});
```

> **Perf note (zod 4.5/4.6)**: `z.compile()` creates an AOT-compiled validator that is 3–9× faster than `safeParse` on valid input (fuente: https://github.com/colinhacks/zod/releases/tag/v4.5.0). Compile the discriminated union ONCE at module scope, not per-message. For the fail path, `safeParse` is already 7.5× faster without stack trace overhead. Also consider `z.validate(schema, input)` (returns boolean, 16× faster on invalid) for quick-reject before extracting the error details — but this only applies if you don't need the error message for the client. Zod 4.6.0 added `.validate()` / `.validateAsync()` to Zod Classic (source: https://github.com/colinhacks/zod/releases) — these are the instance methods on a schema instance (e.g. `schema.validate(input)`), equivalent to `z.validate(schema, input)` but more ergonomic for compiled schemas in hot paths: `const compiled = z.compile(schema); compiled.validate(input)` returns `{ success: boolean, error?: ZodError }`.

Rules:
- `safeParse`, NEVER `parse` — do not throw in the message handler.
- Use `z.compile()` at module scope for AOT optimization — the schema is static, the messages are dynamic.
- Extract `correlationId` from raw (unvalidated) for the error response — lets the client correlate the failure.
- Close the connection only on unrecoverable violations (malformed JSON, version mismatch `4010`). Schema errors on valid JSON are recoverable.

### Standardized error envelope

All validation errors flow through the same envelope. No ad-hoc error shapes.

```typescript
// Error envelope — always this shape on the wire:
{ type: 'error', v: 1, ts: number, correlationId?: string, payload: { code: number; message: string; cid?: string } }
```

Use `createErrorMessage(code, message, cid?)` from worker message factory. The inner `cid` is for the client's `CorrelationManager`; the outer envelope `correlationId` mirrors the request pairing.

### Brand types (optional — high-value boundaries)

Use Zod brands when the same primitive type (string) carries domain semantics and passing the wrong value would be a silent bug:

```typescript
// packages/shared/src/schemas/ws-messages.ts
export const DuelIdSchema  = z.string().regex(/^0x[0-9a-f]{64}$/i).brand<'DuelId'>();
export const AddressSchema = z.string().regex(/^0x[0-9a-fA-F]{40}$/).brand<'Address'>();

export type DuelId  = z.infer<typeof DuelIdSchema>;
export type Address = z.infer<typeof AddressSchema>;
```

Factory functions that accept `DuelId` will reject a plain `string` at compile time, preventing argument-order bugs. Cost: must run `DuelIdSchema.parse(rawId)` once at the boundary — typically at the point the duel ID arrives from the on-chain event listener.

## Reference material

El contenido de profundidad de este documento vive en [`references/anti-patterns.md`](references/anti-patterns.md): Anti-Patterns, Reference Map.
