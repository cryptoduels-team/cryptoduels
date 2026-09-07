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

> Verificado: 2026-09-08. Zod ^4.5 (resuelve a 4.5.4) para validacion de mensajes (ver skill `zod-4`). ws 8.21.3 (latest, 2026-08) — `maxBufferedChunks`/`maxFragments` DoS defense (BLOCKER per GGA), `ws.terminate()` para heartbeat timeout. 8.21.2: permessage-deflate vulnerability fix (CVE), CryptoDuels ya tiene perMessageDeflate: false como defensa en profundidad. 8.21.1 bugfix: empty fragments cuentan hacia limite; defaults reducidos (fuente: https://github.com/websockets/ws/releases/tag/8.21.1). 8.21.3 hotfix (fuente: https://github.com/websockets/ws/releases/tag/8.21.3). Protocolo de mensajes vigente. Zod 4.5.0 perf (fuente: https://github.com/colinhacks/zod/releases/tag/v4.5.0): `z.compile()` AOT 3–9× más rápido en parse (aplicable al handler de mensajes WS entrantes — compilar el `InboundMessageSchema` una vez en startup, no en cada frame); `z.validate(schema, input)` boolean check 16× más rápido en inválidos (útil para quick-reject sin construir error object); `safeParse` path de fallo 7.5× más rápido sin stack trace (ya usamos `safeParse` — fail path acelerado automáticamente). Zod 4.5.0 breaking NO aplicables a CryptoDuels: `z.iso.datetime()` ahora exige segundos (no usamos); `.min()`/`.max()` cuentan code points (nuestros strings son ASCII puro); `__proto__` stripped en catchall (ya cubierto por 4.4.0). Zod 4.4.0 BREAKING aplicables: `.merge()` DEPRECATED — migrar a `.extend()` (fuente: https://github.com/colinhacks/zod/releases/tag/v4.4.0); `z.undefined()` ahora hace propiedad REQUERIDA (fuente: https://github.com/colinhacks/zod/releases/tag/v4.4.0); `z.discriminatedUnion` no soporta `.refine()`/`.transform()` en sub-schemas (fuente: https://github.com/colinhacks/zod/issues/3237); prototype pollution hardening — catchall paths skip `__proto__` keys (CWE-1321, BLOCKER per GGA security). Zod 4.4.3: fix regression handling de catch para keys objetuales ausentes (fuente: https://github.com/colinhacks/zod/releases/tag/v4.4.3).
>
> Refresh 2026-05 (primera iteración): añadidos modos de compatibilidad formales (BACKWARD/FORWARD/FULL), pipelining sobre WS, trace context propagation opcional, in-band token renewal, y micro-pattern serialize-once-broadcast-many.
>
> Refresh 2026-05 (segunda iteración — deep): añadida sección "Schema Validation at the Boundary" con patrón `z.discriminatedUnion` + `safeParse`, boundary-validation principle, y `maxPayload` DoS enforcement. Zod schemas en `references/protocol-catalog.md`. Principios evergreen sin cambios.
>
> Refresh 2026-07 (deep): ws 8.21.0 DoS defense (`maxBufferedChunks`/`maxFragments`), `ws.terminate()` para heartbeat, `z.uuid()` para cid, BigInt replacer crash warning, nuevos anti-patterns.

# WebSocket Message Protocol Design

## Protocol Overview

CryptoDuels uses **JSON over WSS** for all frontend ↔ worker communication. No Socket.IO — raw `ws` library. Every message follows a standard envelope; the `type` field is the discriminator for routing.

```
Client                          Worker
  │──── JSON text frame ────────▶│
  │     { type, v, ts, cid?, data }
  │                               │ parse → route by type → handler
  │◀─── JSON text frame ─────────│
  │     { type, v, ts, cid?, data }
```

**Why JSON over binary (MessagePack/Protobuf):** CryptoDuels messages are small (< 4KB), low-frequency (human-paced duels), and need human-readable debugging. JSON adds < 1ms overhead per message — irrelevant at this scale. Binary formats add schema complexity without measurable benefit.

## Message Envelope

Every message — inbound or outbound — uses this envelope:

```typescript
interface Envelope<T = unknown> {
  type: string;   // discriminator — routes to handler
  v: 1;           // protocol version integer (bump on breaking change)
  ts: number;     // Unix ms timestamp (Date.now()) — set by sender
  cid?: string;   // correlationId — UUID v4, present on requests and their responses
  data: T;        // payload — shape varies by type
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `type` | `string` | Yes | Message type identifier (snake_case) |
| `v` | `number` | Yes | Protocol version. Currently `1` |
| `ts` | `number` | Yes | Unix timestamp in milliseconds |
| `cid` | `string` | No | Correlation ID (UUID). Present for request/response pairs |
| `data` | `object` | Yes | Payload. `{}` for empty messages |

## Message Catalog — Inbound (Client → Server)

| Type | `data` shape | Response | Pattern |
|------|--------------|----------|---------|
| `auth` | `{ token: string }` | `auth_ok` \| `error` | Request/Response |
| `join_queue` | `{ gameType: GameType, tier: Tier }` | `queued` \| `error` | Request/Response |
| `leave_queue` | `{}` | `queue_left` \| `error` | Request/Response |
| `ping` | `{}` | `pong` | Request/Response |

`GameType`: `"coin_flip" | "dice" | "higher_lower"`
`Tier`: `"1" | "5" | "10" | "25" | "100"` (USDC entry amount)

## Message Catalog — Outbound (Server → Client)

| Type | `data` shape | Trigger |
|------|--------------|---------|
| `auth_ok` | `{ address: string, sessionId: string }` | Successful SIWE auth |
| `auth_error` | `{ code: number, message: string }` | Failed auth |
| `queued` | `{ position: number, gameType: GameType, tier: Tier }` | Joined matchmaking queue |
| `queue_left` | `{}` | Left queue successfully |
| `matched` | `{ duelId: string, opponent: string, gameType: GameType, tier: Tier, entryAmount: string }` | Two players matched |
| `duel_created` | `{ duelId: string, txHash: string }` | Operator submitted `createDuel` tx |
| `duel_pending_vrf` | `{ duelId: string }` | On-chain tx confirmed, VRF requested |
| `duel_result` | `{ duelId: string, winner: string, loser: string, prize: string, fee: string, seed: string, gameOutcome: GameOutcome }` | VRF fulfilled, duel resolved |
| `duel_cancelled` | `{ duelId: string, reason: string }` | Duel cancelled (timeout, error) |
| `balance_updated` | `{ balance: string }` | Player vault balance changed |
| `error` | `{ code: number, message: string, cid?: string }` | Error (generic or in response to request) |
| `pong` | `{}` | Response to client `ping` |

`entryAmount`, `prize`, `fee`, `balance`: always `string` (USDC in 6-decimal raw units as string — see Serialization Rules).

Full TypeScript types and factory functions: see `references/protocol-catalog.md`.

## Request/Response Pattern

Client sends a message with `cid` set to a UUID v4. Server echoes the same `cid` in its response. Client matches response to pending request via the `cid` map.

```
Client                           Worker
  │─── { type:"join_queue",        │
  │      cid:"abc-123", ... } ────▶│
  │                                 │ process...
  │◀─── { type:"queued",           │
  │       cid:"abc-123", ... } ────│
```

Rules:
- Client sets a **10-second timeout** per request. No response → reject promise → show error.
- Server **always** echoes `cid` on direct responses. Never on unsolicited push events.
- `error` message includes `cid` when it is responding to a specific request.
- Implementation: `references/protocol-catalog.md` → `CorrelationManager`.

### Pipelining (parallel requests)

WebSocket is full-duplex — do NOT serialize HTTP-style. Multiple in-flight requests with distinct `cid`s are explicitly supported and should be the default for independent operations.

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

`CorrelationManager` MUST handle out-of-order responses — never assume FIFO. The `cid` is the only ground truth for matching response → request. Per-player request cap (10 in-flight) prevents queue exhaustion.

## Fire-and-Forget vs Request/Response

| Pattern | Messages |
|---------|----------|
| **Request/Response** (client sends `cid`) | `auth`, `join_queue`, `leave_queue`, `ping` |
| **Server push** (no `cid`, unsolicited) | `matched`, `duel_created`, `duel_pending_vrf`, `duel_result`, `duel_cancelled`, `balance_updated` |
| **Response only** (server echoes `cid`) | `auth_ok`, `queued`, `queue_left`, `pong`, `error` (when replying to request) |

Server-initiated events are always fire-and-forget. The client must handle them via event listeners, not awaited promises.

## Versioning Strategy

The `v` field in the envelope is an integer, currently `1`.

| Change type | Action | Rationale |
|-------------|--------|-----------|
| Add optional field to existing `data` | No version bump | Tolerant reader — clients ignore unknown fields |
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
| `FULL` | Both directions safe | Required for additive `data` changes within same `v` |
| `BACKWARD_TRANSITIVE` | New worker reads ALL prior `v` versions | Required during `v1→v2` rollout window |

**Schema evolution rules (cryptoduels playbook):**
- **Additive only within a `v`** — never rename or delete a field; only add.
- **New fields MUST have a sensible default** the worker substitutes when reading old client messages, and old clients tolerate when reading new worker messages.
- **Tolerant reader on both sides** — Zod 4 schemas use `z.looseObject()` on outbound parsing in clients; worker uses `z.strictObject()` on inbound (security boundary).
- **Renames require an alias period** — emit both `oldField` and `newField` in outbound for one full migration window, then drop `oldField` when bumping `v`.
- **Type widening is safe** (e.g. `number` → `number | string` for amounts), narrowing is breaking.
- **Lint in CI** — every PR that touches `packages/shared/messages/*` must pass a schema-diff check (proposed: a script that compares Zod schemas across branches and flags removals/renames).

## Error Message Format

```typescript
// error message data shape
{ code: number; message: string; cid?: string }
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

Error `cid` is populated when the error is a direct response to a client request with a `cid`.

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
| Inbound (client → server) | 1 KB | Worker closes with code `1009` on oversized frame |
| Outbound (server → client) | 4 KB | Architectural limit — `duel_result` is the largest message |

Exceeding 1KB inbound is a protocol violation. Legitimate client messages (auth token, game selection) are < 200 bytes.

**Enforcement at WebSocketServer level (DoS prevention):**
```typescript
// apps/worker/src/ws/server.ts
new WebSocketServer({
  server: httpServer,
  maxPayload: 1024,          // 1 KB — terminates frame before reaching handler
  maxBufferedChunks: 1024,   // ws 8.21.0+ — prevents fragmented frame DoS (default 1M)
  maxFragments: 256,         // ws 8.21.0+ — max fragments per message (default 131K)
});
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
{ type: "auth_renew_required", v: 1, ts: ..., data: { expiresInMs: 60000 } }

// Client responds with new SIWE re-sign (uses cid)
{ type: "auth_renew", v: 1, ts: ..., cid: "...", data: { token: "<new-jwt>" } }

// Server confirms or rejects
{ type: "auth_renewed", v: 1, ts: ..., cid: "...", data: { expiresAt: ... } }
// or
{ type: "error", v: 1, ts: ..., cid: "...", data: { code: 4001, message: "renewal failed" } }
```

Rules:
- Worker pushes `auth_renew_required` when JWT has < 60s left.
- Client has up to 30s to send `auth_renew`. After that, worker closes with `4001`.
- Renewal failure → close with `4001` → client reconnects from scratch (full SIWE).
- During renewal in-flight, hold non-critical messages; reject deposit/withdraw with `4003` until confirmed.
- Cross-ref: `siwe-authentication` skill for nonce + signature mechanics.

## Trace Context Propagation (optional)

For distributed observability (Sentry, OpenTelemetry), add an **optional** `tc` field to the envelope. WebSocket frames have no headers, so trace context lives inside the payload.

```ts
interface Envelope<T> {
  type: string;
  v: 1;
  ts: number;
  cid?: string;
  tc?: { traceparent: string; tracestate?: string }; // W3C trace-context
  data: T;
}
```

- **Worker**: extract `tc` on inbound, start a span with that parent. Inject the worker's outbound `tc` so frontend can correlate the response.
- **Frontend**: inject the active Sentry/OTel span context into outbound `tc`.
- **Sampling**: 1% of messages in production, 100% in staging — keeps overhead < 1ms per message.
- **Privacy**: `tc` MUST NOT carry PII or correlationIds outside the trace standard. Use `cid` for app-level correlation.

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
        ├─ success → dispatch to domain handler (data is typed)
        └─ failure → send error envelope, close with 4010
```

Domain handlers (matchmaking, duel orchestration) receive fully-typed, validated objects. They must NEVER call `safeParse` or `JSON.parse` — that is the adapter's responsibility.

### Inbound discriminated union (Zod 4)

Defined in `packages/shared` so worker and tests share the same schema. No barrel imports — import from the explicit file path.

```typescript
// packages/shared/src/ws/schemas.ts
import { z } from 'zod';

const EnvelopeBase = z.object({
  v:   z.literal(1),
  ts:  z.number().int().positive(),
  cid: z.uuid().optional(),
});

const AuthSchema       = EnvelopeBase.extend({ type: z.literal('auth'),       data: z.object({ token: z.string().min(1).max(2048) }) });
const JoinQueueSchema  = EnvelopeBase.extend({ type: z.literal('join_queue'), data: z.object({ gameType: z.enum(['coin_flip','dice','higher_lower']), tier: z.enum(['1','5','10','25','100']) }) });
const LeaveQueueSchema = EnvelopeBase.extend({ type: z.literal('leave_queue'),data: z.object({}) });
const PingSchema       = EnvelopeBase.extend({ type: z.literal('ping'), data: z.object({}) });

export const InboundMessageSchema = z.discriminatedUnion('type', [
  AuthSchema,
  JoinQueueSchema,
  LeaveQueueSchema,
  PingSchema,
]);

export type InboundMessage = z.infer<typeof InboundMessageSchema>;
```

> `z.discriminatedUnion` is O(1) vs O(n) `z.union` — it reads the `type` key first and branches directly. Always prefer it when the discriminator is a literal string.
>
> **CRITICAL — Zod 4.4 breaking changes for message schemas:**
> - `.merge()` is now DEPRECATED and LAUNCHES if the receptor schema has `.refine()` or `.safeRefine()`. **Always use `.extend()`** (which `EnvelopeBase.extend({ type, data })` already does — this catalog uses `.extend()` pattern correctly). If migrating legacy code that uses `.merge()`, replace with `.extend({ … })` (no second arg). Source: https://github.com/colinhacks/zod/releases/tag/v4.4.0.
> - `z.undefined()` now makes the property **required** (previously was optional). If a schema previously used `z.undefined()` to exclude a field, replace with `z.void()` on `.transform()` or remove the field entirely. Source: https://github.com/colinhacks/zod/releases/tag/v4.4.0.
> - `z.discriminatedUnion` variants cannot use `.refine()` or `.transform()` — use `.catch()` or pre-process before the union. Source: https://github.com/colinhacks/zod/issues/3237.
> - Zod 4.4.3 fixed a regression where `catch` on object schemas failed for absent keys — ensure all schemas use `catch(default)` as fallback. Source: https://github.com/colinhacks/zod/releases/tag/v4.4.3.
> - `z.enum(['coin_flip','dice','higher_lower'])` preserves TypeScript string literal types better than `z.enum([...]).transform()` — no runtime coercion overhead. Prefer `z.enum` over `z.union` for game type / tier enums.
> - Zod 4.4.0 prototype pollution hardening: catchall paths skip `__proto__` keys automatically (CWE-1321). This means `z.looseObject()` on outbound client-side parsing is safe — but inbound worker-side must still use `z.strictObject()` as the security boundary. Source: https://github.com/colinhacks/zod/releases/tag/v4.4.0.

### safeParse in the WS handler (worker)

```typescript
// apps/worker/src/ws/adapter.ts
import { InboundMessageSchema } from '@cryptoduels/shared/ws/schemas';
import { createErrorMessage, serialize } from './message-factory';
import { WsErrorCode } from '@cryptoduels/shared/ws/error-codes';

// BEST PRACTICE — zod 4.5.0: compile AOT once at startup (3–9× faster parse)
const CompiledInboundSchema = z.compile(InboundMessageSchema);

ws.on('message', (raw: Buffer) => {
  // 1. Parse JSON
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.toString());
  } catch {
    ws.send(serialize(createErrorMessage(WsErrorCode.INVALID_MESSAGE, 'Malformed JSON')));
    ws.close(1008);
    return;
  }

  // 2. Validate schema at the boundary (compiled schema = AOT optimized)
  const result = CompiledInboundSchema.safeParse(parsed);
  if (!result.success) {
    const cid = (parsed as Record<string, unknown>)?.cid as string | undefined;
    ws.send(serialize(createErrorMessage(WsErrorCode.INVALID_MESSAGE, 'Schema validation failed', cid)));
    return; // do NOT close — schema errors may be client bugs, not attacks
  }

  // 3. Dispatch typed message — result.data is fully typed here
  dispatch(result.data);
});
```

> **Perf note (zod 4.5.0)**: `z.compile()` creates an AOT-compiled validator that is 3–9× faster than `safeParse` on valid input (fuente: https://github.com/colinhacks/zod/releases/tag/v4.5.0). Compile the discriminated union ONCE at module scope, not per-message. For the fail path, `safeParse` is already 7.5× faster without stack trace overhead. Also consider `z.validate(schema, input)` (returns boolean, 16× faster on invalid) for quick-reject before extracting the error details — but this only applies if you don't need the error message for the client.

Rules:
- `safeParse`, NEVER `parse` — do not throw in the message handler.
- Use `z.compile()` at module scope for AOT optimization — the schema is static, the messages are dynamic.
- Extract `cid` from raw (unvalidated) for the error response — lets the client correlate the failure.
- Close the connection only on unrecoverable violations (malformed JSON, version mismatch `4010`). Schema errors on valid JSON are recoverable.

### Standardized error envelope

All validation errors flow through the same envelope. No ad-hoc error shapes.

```typescript
// Error envelope — always this shape on the wire:
{ type: 'error', v: 1, ts: number, cid?: string, data: { code: number; message: string; cid?: string } }
```

Use `createErrorMessage(code, message, cid?)` from `message-factory.ts`. The inner `data.cid` is for the client's `CorrelationManager`; the outer envelope `cid` mirrors the request pairing.

### Brand types (optional — high-value boundaries)

Use Zod brands when the same primitive type (string) carries domain semantics and passing the wrong value would be a silent bug:

```typescript
// packages/shared/src/ws/schemas.ts
export const DuelIdSchema  = z.string().regex(/^0x[0-9a-f]{64}$/i).brand<'DuelId'>();
export const AddressSchema = z.string().regex(/^0x[0-9a-fA-F]{40}$/).brand<'Address'>();

export type DuelId  = z.infer<typeof DuelIdSchema>;
export type Address = z.infer<typeof AddressSchema>;
```

Factory functions that accept `DuelId` will reject a plain `string` at compile time, preventing argument-order bugs. Cost: must run `DuelIdSchema.parse(rawId)` once at the boundary — typically at the point the duel ID arrives from the on-chain event listener.

## Anti-Patterns

| Anti-Pattern | Why Wrong | Correct Approach |
|--------------|-----------|-----------------|
| Send raw strings without envelope | No routing, no versioning | Always use `{ type, v, ts, data }` |
| Use `number` for USDC amounts | Precision loss > 2^53 | Use `string` for all on-chain values |
| Send addresses lowercase | Chain indexers are case-sensitive | Always checksum with `getAddress()` |
| Omit `cid` on requests | Cannot correlate responses | Always attach UUID `cid` on requests |
| Await WS message without timeout | Hangs forever on server failure | 10s timeout, reject + show error |
| Poll with rapid messages | Wastes connection, hits rate limit | Use server push for state changes |
| Skip validation on inbound messages | Type confusion, injection risk | Validate with Zod/schema before handler |
| Broadcast duel state to all clients | Leaks opponent's private data | Send personalized messages per player |
| Use `JSON.parse` without try/catch | Crashes on malformed frame | Wrap in try/catch, close `4010` on error |
| Hardcode `v:1` check in handlers | Breaks when `v` bumps | Route by `type`, validate `v` separately |
| Use session-level auth only | Auth bypassed after handshake | Re-validate auth on sensitive operations |
| Send `duel_result` before tx confirmed | Client shows unconfirmed outcome | Wait for on-chain event before pushing |
| Set `maxPayload` without `maxBufferedChunks`/`maxFragments` | Fragmented frame DoS attack (ws 8.21.0+) | Set all three together |
| Use `ws.close()` for heartbeat timeout | 30s close handshake delay before teardown | Use `ws.terminate()` for instant disconnect |
| Use `z.string().uuid()` for correlation IDs | Deprecated in Zod 4, permissive validation | Use `z.uuid()` (RFC 9562/4122 compliant) |
| Omit JSON.stringify replacer for BigInt | HARD CRASH — `TypeError` kills the entire worker process | Always use `(_, v) => typeof v === 'bigint' ? v.toString() : v` |
| Use `ws.close()` code `1000` on rate-limit | 1000 = "Normal Closure" — misleading | Use `1008` (Policy Violation) per RFC 6455 |
| Use `z.merge()` for message schemas | Zod 4.4+ deprecated — throws if receptor has `.refine()`, breaking all message schemas | Use `z.object().extend({ … })` pattern (already the pattern here) |
| Pass raw WS frame to Zod without JSON.parse try/catch | Prototype pollution vector — Zod catchall skips `__proto__` but raw JSON injection can still corrupt envelope structure (CWE-1321, BLOCKER per GGA) | Always JSON.parse in try/catch, then validate with Zod discriminatedUnion at the boundary |
| Enable permessage-deflate (gzip compression) | ws 8.21.2 vulnerability: inflated frames bypass `maxPayload` limits — attackers exhaust memory via compressed DoS (CWE-400) | Set `perMessageDeflate: false` on WebSocketServer config. Fund-adjacent services MUST disable compression. CryptoDuels already does this. |
| Call `safeParse` on every WS frame without `z.compile()` | 3–9× slower validation on every message (zod 4.5.0 perf) — wasted CPU at the hot path | Compile the schema ONCE at module scope: `const compiled = z.compile(InboundMessageSchema)` then use `compiled.safeParse()` |

## Reference Map

| File | Contents |
|------|----------|
| `references/protocol-catalog.md` | Full TypeScript types, factory functions, CorrelationManager, message router |
| `.opencode/skills/ws-protocol/SKILL.md` | Worker WebSocket server setup, SIWE auth flow, connection lifecycle |
| `.opencode/skills/siwe-authentication/SKILL.md` | SIWE token generation and validation |
| `.opencode/skills/data-validation-patterns/SKILL.md` | Zod schemas, inbound message validation |
| `docs/SPEC.md` | Authoritative spec — matchmaking flow, duel lifecycle |
