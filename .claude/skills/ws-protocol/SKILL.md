---
name: ws-protocol
description: WebSocket protocol for CryptoDuels backend worker — server setup with ws library, SIWE authentication flow, player session map, heartbeat ping/pong, reconnect strategy, on-chain event subscription, notifyPlayers implementation, rate limiting per connection, graceful shutdown, custom close codes, message validation with Zod, queue cleanup on disconnect, backpressure handling. Triggers on WebSocket, ws, real-time, matchmaking, SIWE, heartbeat, ping, pong, reconnect, session, notifyPlayers, on-chain events, worker, backend, connection, socket, upgrade, close code, rate limit, backpressure.
trigger: "cuando trabajes con WebSocket, ws, SIWE auth, heartbeat, matchmaking, o backend worker"
scope: backend
auto_invoke:
  - "configurar servidor WebSocket"
  - "implementar auth SIWE"
  - "manejar heartbeat/reconnect"
  - "suscribir eventos on-chain"
  - "implementar matchmaking real-time"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "apps/worker/**/*"
    - "**/ws/**/*"
    - "**/websocket*"
    - "**/socket*"
  bashPattern:
    - "ws|websocket|worker"
  priority: 80
---

> Verificado: 2026-04-01. `ws` latest: **8.20.0**. Nuevo en 8.20: exporta `PerMessageDeflate` y utilidades para headers `Sec-WebSocket-Extensions`/`Sec-WebSocket-Protocol`. Opcion `closeTimeout` (desde 8.19, default 30000ms). Node.js 24 LTS tiene `WebSocket` nativo estable + `WebSocketStream` (via Undici 7) pero **solo como cliente** — para servidor seguir usando `ws`. Node.js 24 tambien mejora `AbortSignal` perf y `AsyncLocalStorage` (AsyncContextFrame).

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/ronin-event-subscription.md` — load only when implementing on-chain event subscription inside the WS worker
> - `references/siwe-auth-flow.md` — load only when implementing or debugging the SIWE authentication handshake
> - `references/rate-limiting.md` — load only when implementing rate limiting or upgrade handler with IP limits
> - `references/connection-lifecycle.md` — load only when implementing connection handler, session map, heartbeat, or auth handler code
> - `references/delivery-semantics.md` — load only when implementing correlationId ACK system, retry logic, or client-side dedup
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# WebSocket Protocol — CryptoDuels Worker

## Protocol Overview

```
Client connects → Server sends nonce → Client signs SIWE → Server verifies →
→ Session registered (address → ws) → Ready for messages →
→ Heartbeat ping/pong every 30s → On disconnect: cleanup queues + session
```

Connection state lifecycle:

```
CONNECTING → AUTHENTICATING (10s timeout) → AUTHENTICATED → CLOSING → CLOSED
                    ↓ timeout/fail
                  CLOSED (4001)
```

> **Message types and formats**: See `api-patterns` skill. This skill covers the transport protocol, not payloads.
> **State machine transitions**: See `state-machine-patterns` skill for worker mirror and side effects.
> **Idempotency for VRF callbacks**: See `idempotency-patterns` skill for nonce queue and mutex.

---

## Server Setup

```typescript
// apps/worker/src/ws/server.ts
import { WebSocketServer } from "ws";
import { createServer } from "http";

const server = createServer();
const wss = new WebSocketServer({
  noServer: true,              // Auth manual in upgrade event
  maxPayload: 4 * 1024,       // 4KB — control JSON only
  clientTracking: false,       // Own Map<address, ws>
  perMessageDeflate: false,    // REQUIRED — prevents CRIME compression attack
});
```

**Key decisions:**
- `noServer: true` — handle auth in the `upgrade` event before accepting the connection
- `clientTracking: false` — we maintain our own `Map<string, WebSocket>` indexed by address
- `perMessageDeflate: false` — CRIME attack prevention + compression overhead exceeds savings for ~200 byte messages
- `maxPayload: 4096` — DoS protection; game messages are ~200 bytes

**ws 8.20.0**: `closeTimeout` (desde 8.19), exporta `PerMessageDeflate` + utilidades headers (8.20). Node.js 24 LTS tiene `WebSocket` + `WebSocketStream` nativos pero **solo cliente** — `ws` sigue siendo necesario para servidor.

**Node.js 24 LTS relevante para WS workers**: `AbortSignal` creation mas rapido, `AsyncLocalStorage` con `AsyncContextFrame` (request tracing mas eficiente), `URLPattern` global (util para origin matching en upgrade handler).

**Required deps**: `ws@^8.18.0`, `viem@^2.47.6`, `zod@^3.24`
**Optional deps**: `bufferutil`, `utf-8-validate` (native masking perf)

---

## Connection Lifecycle

Events to handle on each socket: `message`, `close`, `error`, `pong`.

Key interface and implementation in [references/connection-lifecycle.md](references/connection-lifecycle.md).

**`AuthenticatedWebSocket` extends WebSocket** with: `address?`, `authenticated`, `connectedAt`, `isAlive`, `authTimeout?`, `rateLimitViolations`.

**Connection handler rules:**
1. Register `error` handler FIRST — without it, errors crash the process
2. Set `isAlive = true`, register `pong` handler
3. Start 10s auth timeout → `ws.close(4001)` if not authenticated
4. Send nonce for SIWE as first message
5. Route messages: unauthenticated → `handleAuthMessage`, authenticated → `handleMessage`
6. On close: clear auth timeout, remove session, remove from matchmaking queue

**Critical rule**: Reject ALL non-auth messages until `ws.authenticated === true`.

---

## Authentication (SIWE)

> **Deep dive for SIWE**: See [`siwe-authentication`](../siwe-authentication/SKILL.md) for backend verification with `viem/siwe`, Redis nonce management (GETDEL), JWT session lifecycle, Waypoint JWT validation, and EIP-1271. This section covers only the WS transport layer of auth.

WS auth flow (code in [references/connection-lifecycle.md](references/connection-lifecycle.md), full SIWE detail in [references/siwe-auth-flow.md](references/siwe-auth-flow.md)):

1. Client opens WS connection (unauthenticated)
2. Server generates random nonce, stores in `Map<nonce, { createdAt }>`, sends as first message
3. Client builds SIWE message (domain, address, chainId, nonce, issuedAt), signs with wallet
4. Client sends `{ type: "auth", message: "<siwe-string>", signature: "0x..." }`
5. Server verifies with `viem/siwe`: signature, nonce, domain, chainId, expiration
6. If OK → register session (`sessions.set(address, ws)`), invalidate nonce, send `{ type: "auth_success" }`
7. If FAIL → `ws.close(4001, "Authentication failed")`
8. Auth timeout: no auth in 10s → `ws.close(4001, "Auth timeout")`

**ChainId validation**: 2020 (mainnet) or 202601 (Saigon) — per config.

---

## Player Session Map

Implementation in [references/connection-lifecycle.md](references/connection-lifecycle.md).

**API**: `registerSession(address, ws)`, `removeSession(address)`, `notifyPlayer(address, payload)`, `notifyPlayers(addresses, payload)`, `getSession(address)`, `getOnlineCount()`.

**Key rules:**
- **1 session per address** — reconnect closes previous session with code 4002
- `notifyPlayers` stringifies once, sends to all (avoid repeated serialization)
- Always check `ws.readyState === WebSocket.OPEN` before sending

---

## Heartbeat (Ping/Pong)

Implementation in [references/connection-lifecycle.md](references/connection-lifecycle.md).

- Server sends WS protocol ping (opcode 0x9) every **30s**, browser responds with pong automatically
- 1 missed pong = `terminate()` — conservative, detects zombies fast
- `clearInterval(heartbeatTimer)` on server shutdown
- Browsers CANNOT send protocol-level pings — only the server initiates them

---

## Message Parsing & Validation

```typescript
import { z } from "zod";

const AuthMessage = z.object({
  type: z.literal("auth"),
  message: z.string(),
  signature: z.string(),
});

const ClientMessage = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("join_queue"),
    gameType: z.number().int().min(0).max(2),
    tierId: z.number().int().min(1).max(3),
  }),
  z.object({ type: z.literal("cancel_queue") }),
]);
```

**Message handler pattern**: Parse JSON → rate limit check → Zod `safeParse` → route by `type` → handler. Invalid messages → error response, do NOT disconnect (could be client bug).

---

## Custom Close Codes

| Code | Name | Meaning |
|------|------|---------|
| 4001 | AUTH_FAILED | SIWE verification failed or auth timeout |
| 4002 | SESSION_REPLACED | Another connection opened session with same address |
| 4003 | RATE_LIMITED | Exceeded message rate limit persistently |
| 4008 | POLICY_VIOLATION | Persistent malformed messages |
| 4009 | SERVER_SHUTDOWN | Graceful shutdown in progress |

Range 4000-4999 is for custom application codes (RFC 6455).

### Standard Close Codes for Smart Reconnection

| Code | Name | Client Behavior |
|------|------|----------------|
| 1012 | Service Restart | Reconnect immediately — server is restarting (deploy), will be back shortly |
| 1013 | Try Again Later | Reconnect with exponential backoff — server is overloaded, back off to reduce pressure |

**Usage**: Send `1012` during Railway zero-downtime deploys (graceful shutdown signals restart, not permanent down). Send `1013` when connection count exceeds soft limit or memory pressure is high.

### Reserved Codes — NEVER Send Manually

| Code | Name | Why Reserved |
|------|------|-------------|
| 1005 | No Status Received | Assigned by runtime when close frame has no status code |
| 1006 | Abnormal Closure | Assigned by runtime when connection drops without close frame (e.g., network loss) |
| 1015 | TLS Handshake Failure | Assigned by TLS layer, never reaches application code |

Sending these manually violates RFC 6455 and causes undefined behavior in browsers.

### Application Code Range

Codes 4000-4999 are free for application use (RFC 6455 §7.4.2). CryptoDuels uses 4001-4009 (see table above). When adding new codes, use the next sequential value and document in this table.

### Client-Side Backpressure Monitoring

Use `ws.bufferedAmount` to detect when the outbound buffer is building up faster than the network can drain. If `bufferedAmount` exceeds a threshold (e.g., 64KB), pause sending non-critical messages (queue updates) until it drops. This prevents OOM on slow mobile connections and avoids the browser silently dropping frames.

```typescript
// Before sending non-critical messages
if (ws.bufferedAmount > 64 * 1024) {
  // Skip or queue — backpressure detected
  return;
}
ws.send(payload);
```

---

## Rate Limiting per Connection

Token bucket algorithm per connection. Full implementation in [references/rate-limiting.md](references/rate-limiting.md).

| Message Type | Capacity | Refill/sec |
|-------------|----------|-----------|
| `join_queue` | 3 | 1 |
| `cancel_queue` | 3 | 1 |
| Other | 10 | 5 |

Key rules:
- 3 rate-limit violations → `ws.close(4003)` (persistent abuse)
- Max connections per IP: 3 (enforced in upgrade handler)
- Max connections per address: 1 (enforced in session map)
- `WeakMap` for buckets — auto-cleanup when socket is GC'd

---

## On-Chain Event Subscription

Summary (deep dive in [references/ronin-event-subscription.md](references/ronin-event-subscription.md)):

The worker subscribes to `CryptoDuelsVault` contract events via Ronin WS RPC:
- `DuelCreated(duelId, player1, player2, gameType, amount)`
- `DuelResolved(duelId, winner, prize)`
- `DuelCancelled(duelId, player)`

**Ronin WS gotchas** (from CLAUDE.md):
- Endpoint requires `X-API-Key` header (gotcha #9)
- Limit: 10 req/s, 100 subs/day
- HTTP polling as fallback if WS disconnects
- Replay from last processed block on reconnect

Event → update internal state → `notifyPlayers()` to affected addresses.

---

## Graceful Shutdown

Shutdown sequence (in order):
1. `server.close()` — stop accepting new connections
2. Notify all clients with `ws.close(4009, "Server shutting down")`
3. `clearInterval(heartbeatTimer)`
4. `await nonceQueue.drain()` — wait for pending operator txs
5. `unwatch()` — unsubscribe from on-chain events
6. `wss.close()`
7. `process.exit(0)`

Register on both `SIGTERM` and `SIGINT`.

---

## Reconnect (Client-Side Guidance)

- **Exponential backoff with jitter**: `delay = min(baseDelay * 2^attempt + random(0, 1000), 30000)`
- **Mandatory re-auth**: new connection = new SIWE nonce, new signature
- **Message queue**: buffer messages during disconnect, flush on reconnect
- **Max retries**: 10 attempts before showing error UI to the user
- **State recovery**: on reconnect, server sends current player state (queue position, active duel)
- **Don't retry on 4009** (server shutdown) — wait for deploy to complete

---

## Upgrade Handler with Connection Limits

Origin validation + IP connection limits. Full implementation in [references/siwe-auth-flow.md](references/siwe-auth-flow.md) (SIWE handshake) and [references/rate-limiting.md](references/rate-limiting.md) (token bucket + upgrade handler).

Steps:
1. Origin validation (prevent CSWSH) — reject non-allowed origins
2. IP connection limit — max 3 per IP, respond 429
3. Track IP count, decrement on close
4. `wss.handleUpgrade` → `wss.emit("connection")`

---

## Compression Security

`perMessageDeflate: false` is **mandatory** on the `WebSocketServer` for all authenticated connections.

**Why**: The [CRIME attack](https://en.wikipedia.org/wiki/CRIME) exploits compression to leak secrets (session tokens, SIWE nonces, addresses) via side-channel. When attacker-controlled data shares a compressed stream with secrets, compression ratio changes reveal secret bytes.

**Rules:**
- NEVER enable `perMessageDeflate` in production for authenticated connections
- Only acceptable exception: public broadcast channel with zero secrets (e.g., price ticker)
- CryptoDuels messages are ~200 bytes — compression saves nothing but adds CPU + ~300KB/connection zlib memory

---

## Delivery Semantics

At-most-once (fire-and-forget) for non-critical messages. For critical messages (funds, duel outcomes), we layer `correlationId` + ACK on top. Full implementation in [references/delivery-semantics.md](references/delivery-semantics.md).

**Summary:**
- Server sends critical message with unique `correlationId`
- Client ACKs with `{ type: "ack", correlationId }`
- Server retries unACKed messages (5s timeout, max 3 retries) → **at-least-once**
- Client deduplicates by `correlationId` with TTL set → effectively **exactly-once**

| Message Type | Guarantee | ACK Required |
|-------------|-----------|-------------|
| `duel_resolved` | Exactly-once (via dedup) | Yes |
| `balance_update` | Exactly-once (via dedup) | Yes |
| `duel_created` | Exactly-once (via dedup) | Yes |
| `queue_update` | At-most-once | No |
| `heartbeat` (pong) | At-most-once | No |
| `error` | At-most-once | No |
| `auth_success` | At-most-once | No |

On reconnect, server re-sends any pending ACK messages for the player's address.

---

## Anti-Patterns

| Anti-Pattern | Correct Approach |
|-------------|-----------------|
| Socket.IO | `ws` library (CLAUDE.md mandate) |
| Auth in query params (`?token=...`) | SIWE as first message post-connect |
| Trust WS data for duel result | Verify against on-chain event (`GAMES.md`) |
| `ws.send()` without checking `readyState` | Always `if (ws.readyState === WebSocket.OPEN)` |
| No `error` handler on socket | `ws.on('error', handler)` ALWAYS — without it, errors crash the process |
| App-level ping/pong JSON messages | Use WS protocol ping/pong (opcode 0x9/0xA) |
| One connection per duel | One persistent connection per session |
| No auth timeout | 10s timeout, then `ws.close(4001)` |
| `JSON.stringify()` per player in broadcast | Stringify once, send to all |

---

## Reference Map

| Reference | Content | When to read |
|-----------|---------|-------------|
| [references/connection-lifecycle.md](references/connection-lifecycle.md) | AuthenticatedWebSocket interface, connection handler, session map, heartbeat, auth handler | Implementing connection/session code |
| [references/delivery-semantics.md](references/delivery-semantics.md) | correlationId ACK mechanism, client dedup, server retry, delivery guarantee details | Implementing reliable delivery |
| [references/siwe-auth-flow.md](references/siwe-auth-flow.md) | Complete SIWE handshake, nonce management, `siwe` package API | Implementing auth |
| [references/ronin-event-subscription.md](references/ronin-event-subscription.md) | Ronin WS RPC, event filters, polling fallback, replay | Implementing event listener |
| [references/rate-limiting.md](references/rate-limiting.md) | Token bucket full impl, upgrade handler with IP limits | Implementing rate limiting |
| `api-patterns` skill | Message types and formats (join_queue, duel_matched, etc.) | Defining handlers |
| `state-machine-patterns` skill | Worker mirror, side effects, notifyPlayers integration | Integrating state with WS |
| `idempotency-patterns` skill | VRF callback handler, nonce queue, mutex | Processing on-chain events |
| `docs/SPEC.md` section 6 | Backend worker spec, in-memory queues, SIWE | General reference |
| `docs/ARCHITECTURE.md` | Trust model, crash recovery, security rules | General reference |

## Message Injection Prevention

Every inbound WebSocket message is untrusted input — treat it with the same rigor as HTTP request bodies.

### Mandatory Zod Validation

**EVERY** inbound WS message MUST pass Zod schema validation before any processing:

```typescript
// apps/worker/src/ws/message-handler.ts
const result = ClientMessage.safeParse(parsed);
if (!result.success) {
  logger.warn({ errors: result.error.issues, address: ws.address }, 'invalid WS message');
  ws.close(4003, 'INVALID_MESSAGE');
  return;
}
```

**Key rules:**
- Parse JSON first — if `JSON.parse` throws, close with 4003 immediately
- Then validate with Zod `safeParse` — never use `.parse()` (throws, harder to handle)
- Invalid messages → log the validation errors (for debugging) + disconnect with code **4003** (INVALID_MESSAGE)
- Do NOT echo client data in error responses — an attacker could use reflection for injection or information leakage
- Use `.strip()` (Zod default) to remove unknown keys — never `.passthrough()` on untrusted input

### Response Sanitization

Never construct server→client messages by echoing or interpolating client-provided data:

```typescript
// BAD — reflects client input, potential injection
ws.send(JSON.stringify({ type: 'error', detail: `Invalid game: ${msg.gameType}` }));

// GOOD — use predetermined error codes
ws.send(JSON.stringify({ type: 'error', code: 'INVALID_GAME_TYPE' }));
```

### Server Authority Principle

RULE: NEVER trust client-sent values for: tier, amount, gameType, duelId. Server MUST look up the player's actual queue entry, balance, and duel state from Redis/memory.

- Client sends intent ("I want to join tier 2"), server validates ("does this player have enough balance for tier 2?").
- Even if client sends `{ tier: 99, amount: "999999999999" }`, server rejects with validation error.
- This is defense-in-depth: even if Zod schema validation passes, semantic validation must follow.

```typescript
// BAD — trusts client amount
const amount = msg.amount; // attacker sends 999999999999

// GOOD — server derives amount from tier config
const tier = TIER_CONFIG[msg.tierId];
if (!tier) return sendError(ws, 'INVALID_TIER');
if (playerBalance < tier.entryAmount) return sendError(ws, 'INSUFFICIENT_BALANCE');
const amount = tier.entryAmount; // server-authoritative
```

### Rate Limit Reinforcement

Max **60 messages/minute** per connection (global, across all message types). This is enforced via the token bucket in [references/rate-limiting.md](references/rate-limiting.md). The per-type limits (§ Rate Limiting per Connection) are stricter subsets within this global cap.

After 3 rate-limit violations → `ws.close(4003)` (persistent abuse, same as invalid messages).

---

## Timing Attack Mitigation

Authentication and session operations must not leak information through response timing.

### Constant-Time Nonce Comparison

SIWE verification includes checking the nonce. Use constant-time comparison to prevent timing attacks that could enumerate valid nonces:

```typescript
import { timingSafeEqual } from 'crypto';

function safeNonceCompare(provided: string, stored: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(stored);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
```

### Uniform Auth Error Responses

Do NOT reveal whether a nonce exists, is expired, or is invalid. All auth failures return the same error:

```typescript
// BAD — leaks state information
if (!nonceExists) ws.close(4001, 'Nonce not found');
if (nonceExpired) ws.close(4001, 'Nonce expired');
if (sigInvalid)   ws.close(4001, 'Invalid signature');

// GOOD — same response regardless of failure reason
ws.close(4001, 'Authentication failed');
```

**Why**: Different error messages (or different response times for each case) let an attacker enumerate valid nonces, determine if a nonce was recently issued, or distinguish between signature verification paths.

### Consistent Response Timing

Auth verification should not short-circuit early on failure. Even when the nonce check fails, run the full verification pipeline (or add a constant delay) so that response time does not vary based on which step failed:

```typescript
async function verifyAuth(message: string, signature: string): Promise<AuthResult> {
  const nonceValid = safeNonceCompare(extractedNonce, storedNonce);
  const sigValid = await verifySiweMessage(message, signature); // always run
  const domainValid = checkDomain(message);                      // always run

  if (!nonceValid || !sigValid || !domainValid) {
    return { success: false }; // no detail about which check failed
  }
  return { success: true, address: extractedAddress };
}
```

---

## Game State Sync Protocol

CryptoDuels has TWO sync models depending on game type:

### VRF Games (Coin Flip, Dice, Higher/Lower) — No Real-Time Sync

No bidirectional game state needed. Flow is purely event-driven:

```
Client → Server: { type: "join_queue", gameType: 0, tierId: 1 }
Server → Client: { type: "match_found", duelId, opponent }
Server → Client: { type: "duel_resolving", duelId }     // VRF requested
Server → Client: { type: "duel_resolved", correlationId, duelId, winner, seed, gameType }  // exactly-once via ACK
```

Animation is cosmetic — the result is already determined on-chain before the client even starts animating.

### Skill Games (Pong, Chess) — Real-Time Bidirectional Sync

| Direction | Message | Rate |
|-----------|---------|------|
| Client → Server | `{ type: "game:input", payload: { action: "move_paddle", y: 150, seq: 42, t: 1234567890 } }` | Up to 60/sec |
| Server → Client | `{ type: "game:state", payload: { ball: {x,y,vx,vy}, paddles: [{y},{y}], score: [3,2], tick: 1200 } }` | 20Hz (every 50ms) |
| Server → Client | `{ type: "game:end", correlationId, payload: { winner, replayHash, finalScore } }` | Exactly-once via ACK |

**State authority**: Server sends authoritative state. Client interpolates between updates for smooth rendering. Client prediction is optional (for responsiveness) but server state always wins on conflict.

**Anti-patterns**:
- Client-authoritative state ("I scored a point") — NEVER accept outcome claims from client
- Sending full state at 60Hz — use 20Hz with client interpolation
- No sequence numbers on inputs — makes replay log reconstruction impossible

> Cross-ref: `blockchain-game-security` skill §6 Hybrid Resolution Model for how skill game results reach the contract.
> Cross-ref: `add-game` skill §10 Skill Game Security Checklist for input validation rules.

---

## Gotchas — Errores Comunes en WebSocket

| # | Gotcha | Consecuencia | Fix |
|---|--------|-------------|-----|
| 1 | No registrar `ws.on('error')` handler | Error sin handler crashea el proceso Node.js | ALWAYS registrar error handler como primer listener |
| 2 | `ws.send()` sin verificar `readyState` | Excepción si socket ya cerrado | Siempre `if (ws.readyState === WebSocket.OPEN)` |
| 3 | Ronin WS RPC sin `X-API-Key` header | Conexión rechazada silenciosamente | Incluir API key en headers de conexión WS |
| 4 | No invalidar nonce después de auth exitoso | Replay attack: reusar firma SIWE | Eliminar nonce del Map tras verificación |
| 5 | Confiar resultado de WS para UI final | Backend/WS no es fuente de verdad | Siempre verificar contra evento on-chain `DuelResolved` |
