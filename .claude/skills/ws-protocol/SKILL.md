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

## Critical Rules

- WebSocketServer config: `noServer: true`, `clientTracking: false`, `perMessageDeflate: false` (CRIME), `maxPayload: 4096`. NEVER `verifyClient` (deprecated in ws 8.x — use `noServer: true` + `handleUpgrade`).
- Validate `Origin` header against allow-list inside the `upgrade` event before accepting the socket — CSWSH defense. CVE-2026-34403 (nginx-ui critical) and CVE-2026-22689 (Mailpit) confirm missing/permissive `CheckOrigin` is vector #1 in 2026.
- Reject ALL non-auth messages until `ws.authenticated === true`. Register `error` handler FIRST or unhandled errors crash the process. Auth timeout 10s → `ws.close(4001)`; no auth in 10s = close.
- 1 session per address — reconnect closes the previous socket with code 4002. Always guard `ws.readyState === WebSocket.OPEN` before `ws.send()`. `notifyPlayers` stringifies once, then loops sends.
- Heartbeat: server emits WS protocol ping (opcode 0x9) every 30s; 1 missed pong → `terminate()`. Browsers CANNOT initiate protocol pings — only the server. Backpressure: skip non-critical sends when `ws.bufferedAmount > 64KB`.
- Rate limit per (connection, messageType) via token bucket: `join_queue`/`cancel_queue` capacity 3 refill 1/s, default capacity 10 refill 5/s. 3 violations → `ws.close(4003)`. Max 3 connections per IP (upgrade handler), 1 per address (session map). Use `WeakMap` for buckets.
- Close codes — application range is 4000-4999 (RFC 6455). CryptoDuels uses 4001 AUTH_FAILED, 4002 SESSION_REPLACED, 4003 RATE_LIMITED, 4008 POLICY_VIOLATION, 4009 SERVER_SHUTDOWN. NEVER send 1005/1006/1015 manually (reserved by runtime). Use 1012 for deploy restart (client reconnects immediately), 1013 for overload (exponential backoff).
- NEVER log WS payloads or auth tokens — log only connection events (connect, auth, close, rate-limit-violation) with discrete fields. SIWE: `chainId` must be 2020 (mainnet) or 202601 (Saigon); validate `domain`, `uri`, `chainId`, `expirationTime` server-side; nonce is server-generated single-use.
- Required: `ws@^8.20.1`, `viem@^2.47.6`, `zod@^3.24`. `ws.close(reason)` accepts only `string` or `Buffer` — NEVER `TypedArray` (8.20.1 security: exposes uninitialized memory). Node.js 20 EOL 2026-04-30; worker MUST run on 22 LTS or 24 LTS.
- Graceful shutdown order (SIGTERM/SIGINT): `server.close()` → notify clients with 4009 → `clearInterval(heartbeatTimer)` → `await nonceQueue.drain()` → `unwatch()` on-chain events → `wss.close()` → `process.exit(0)`. Draining target: 30s.

> Verificado: 2026-05-22. `ws` latest: **8.20.1** (sin v9 release; `verifyClient` discouraged → use `noServer: true` + `handleUpgrade`). 8.20: exporta `PerMessageDeflate` + headers utils; `closeTimeout` desde 8.19 (default 30000ms). **8.20.1 security rules**: (1) `ws.close(reason)` — usar siempre `string` o `Buffer`, NUNCA `TypedArray` (expone memoria sin inicializar); (2) validar headers count en upgrade handler (crash vía headers > `maxHeadersCount`). Node.js 24 LTS: `WebSocket` nativo solo cliente — `ws` sigue obligatorio para servidor. **Node.js 20 EOL 30-abr-2026** — migrar a 22 LTS o 24 LTS.
>
> **Hallazgos 2026-05 sin cambios en API:**
> - **CSWSH activo en 2026** — CVE-2026-34403 (nginx-ui critical) y CVE-2026-22689 (Mailpit) confirman que `CheckOrigin` faltante o que retorna `true` sigue siendo vector #1. El upgrade handler de CryptoDuels ya valida origin contra allow-list — ver § Upgrade Handler.
> - **Ronin Sky Mavis sunsetting Skynet** — Sky Mavis recomienda migracion a providers third-party (Chainstack, Tatum, Tenderly, dRPC) **antes de Q1 2026**. Endpoint `wss://api-gateway.skymavis.com/rpc/socket` con `X-API-Key` sigue activo durante la transicion pero deprecado. Plan: provider dedicado para mainnet. Ver `references/ronin-event-subscription.md`.
> - **Saigon ya migro a L2 (OP Stack)** desde 2026-02-05 (block 45528550) — chainId **202601** (skill ya correcto). Mainnet migracion Q1-Q2 2026 — chainId 2020 en mainnet L1 sigue valido hasta corte.
> - **Pino v10 GA mayo 2026** (de `logging-best-practices`) — usar para structured logging del worker.
> - **viem `BaseError.walk()`** (de `error-handling-patterns`) — util para diagnosticar errores de `webSocket()` transport en viem.
> - **Zod 4** (de `zod-4`) — `flatten`/`format` deprecated, usar `treeifyError`/`flattenError` en handlers de validacion de mensajes WS.

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/ronin-event-subscription.md` — load only when implementing on-chain event subscription inside the WS worker
> - `references/siwe-auth-flow.md` — load only when implementing or debugging the SIWE authentication handshake
> - `references/rate-limiting.md` — load only when implementing rate limiting or upgrade handler with IP limits
> - `references/connection-lifecycle.md` — load only when implementing connection handler, session map, heartbeat, or auth handler code
> - `references/delivery-semantics.md` — load only when implementing correlationId ACK system, retry logic, or client-side dedup
> - `references/game-state-sync.md` — load only when implementing skill-game (Pong/Chess) bidirectional sync or VRF resolution flow details
> - `references/security-hardening.md` — load only when implementing message validation, server authority checks, constant-time SIWE compare, or auth response timing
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

**Node.js 24 LTS relevante para WS workers**: `AbortSignal` creation mas rapido, `AsyncLocalStorage` con `AsyncContextFrame` (request tracing mas eficiente), `URLPattern` global (util para origin matching en upgrade handler). **Node.js 20 llegó a EOL el 30-abr-2026** — si el worker corre en 20, el upgrade a 22 LTS o 24 LTS no es opcional.

**Required deps**: `ws@^8.20.1`, `viem@^2.47.6`, `zod@^3.24`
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

### Anti-pattern: ungated disconnect side-effects on SESSION_REPLACED

When a player reconnects, the server-side `register` closes the old socket with code 4002 (SESSION_REPLACED). The OLD socket's `close` event then fires — **but the player is NOT actually disconnected** (the new socket holds the active session).

If ANY disconnect side-effect (forfeit timer, queue removal, mutex release, on-chain settlement trigger) runs WITHOUT first checking `sessions.get(addr) === ws` for the just-closed socket, that side-effect fires for a player who is still online. For Pong, this manifested as a 5s spurious forfeit timer that auto-lost the duel on a legitimate reconnect (engram review #2083 — feature/pong-p2b-wiring R1).

**Rule**: all disconnect cleanup MUST be gated on session identity:

```typescript
ws.on('close', () => {
  if (!ws.address) return;
  const addr = ws.address;
  const currentSession = this.sessions.get(addr);
  if (currentSession !== ws) return;  // SESSION_REPLACED — skip ALL side-effects

  // Only now are we sure the player is actually gone:
  this.pongManager?.handleDisconnect(addr, hrtime.bigint());
  this.sessions.remove(addr);
  cancelQueueTimeout(addr);
  // ... etc
});
```

If even ONE side-effect runs outside the guard, the worst-case is a silent fund-loss path for the player who just reconnected.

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

**`ws` 8.20 perMessageDeflate gotcha**: si decides habilitar (NO recomendado), `serverMaxWindowBits: 8-12` reduce memoria zlib pero requiere que cliente acepte el window size negociado. Default sin cap puede usar 15 (~32KB por conexion). Tambien: en Linux con alta concurrencia, `concurrencyLimit` (default 10) puede generar backpressure si tienes >100 conexiones simultaneas comprimiendo — preferir `perMessageDeflate: false`.

---

## Origin Validation (CSWSH Defense)

**CSWSH (Cross-Site WebSocket Hijacking)** sigue siendo vector activo en 2026 — CVE-2026-34403 (nginx-ui critical RCE) y CVE-2026-22689 (Mailpit) ambas causadas por `CheckOrigin` faltante o que retorna `true` ciegamente. WebSockets NO estan protegidos por Same-Origin Policy del browser — un sitio malicioso puede abrir WS hacia tu worker si tienes cookies de sesion en el navegador del usuario.

**CryptoDuels NO usa cookies para auth** (usamos SIWE post-connect), lo que reduce drasticamente el riesgo, PERO el origin check sigue siendo defense-in-depth obligatoria:

```typescript
// apps/worker/src/ws/upgrade-handler.ts
const ALLOWED_ORIGINS = new Set([
  "https://cryptoduels.app",
  "https://www.cryptoduels.app",
  // Dev:
  ...(process.env.NODE_ENV === "development" ? ["http://localhost:3000"] : []),
]);

server.on("upgrade", (req, socket, head) => {
  const origin = req.headers.origin;
  // Reject missing or non-allowed origins
  if (!origin || !ALLOWED_ORIGINS.has(origin)) {
    logger.warn({ origin, ip: req.socket.remoteAddress }, "ws: rejected origin");
    socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
    socket.destroy();
    return;
  }
  // ... continue with IP rate limit + handleUpgrade
});
```

**Reglas:**
- **Allow-list explicito**, NEVER reflejar `req.headers.origin` o aceptar `*`
- **Reject si `origin` falta** — clientes browser legitimos siempre lo envian; clientes server-to-server pueden saltarse esta capa con un header API key adicional
- **Logueo de rechazos** — patron de probing puede indicar ataque dirigido
- **Sub-protocol como segundo factor**: CryptoDuels usa `Sec-WebSocket-Protocol: cryptoduels-v1` (ver § Sub-Protocol Versioning); el upgrade handler verifica que coincida — atacante CSRF no puede setear este header arbitrariamente desde browser sin la API `WebSocket(url, [protocols])`, lo cual exige codigo cliente cooperativo

**Cross-ref**: ver `security-hardening-app` skill para CSP/CORS de la app web (Next.js), y `siwe-authentication` para defense-in-depth en auth layer.

---

## Sub-Protocol Versioning

CryptoDuels usa `Sec-WebSocket-Protocol` para versionar el contrato WS (independiente de la app version). Cliente lista versiones en orden de preferencia (`["cryptoduels-v2", "cryptoduels-v1"]`); servidor elige la primera soportada. Mismatch → HTTP `426 Upgrade Required` con header de versiones soportadas.

**Bumpear version cuando**: cambio breaking en envelope, flow de auth (ej. SIWE → WebAuthn), o close codes con semantica diferente. **NO bumpear** para `type` de mensajes aditivos o campos opcionales en payloads.

**CRÍTICO**: el subprotocolo es versioning, NO un gate de autenticación. CVE-2026-35523 demostró que gating auth en el subprotocolo permite bypass enviando el subprotocolo legacy. Auth siempre vía SIWE post-connect, independiente del subprotocolo negociado.

> Ver detalle en `references/sub-protocol-versioning.md` (patron completo cliente+servidor, reglas WHATWG strict check, patrón auth-bypass via subprotocolo legacy).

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
| [references/game-state-sync.md](references/game-state-sync.md) | VRF games event flow, skill games 60Hz/20Hz bidirectional sync, bandwidth budgets | Implementing skill-game sync (Pong/Chess) |
| [references/security-hardening.md](references/security-hardening.md) | Zod safeParse, server authority, constant-time SIWE compare, uniform auth errors, consistent timing | Implementing message validation or auth hardening |
| [references/sub-protocol-versioning.md](references/sub-protocol-versioning.md) | Sec-WebSocket-Protocol versioning patron cliente+servidor, WHATWG strict check, upgrade handler, naming/bumping rules | Implementing or bumping protocol version |
| `api-patterns` skill | Message types and formats (join_queue, duel_matched, etc.) | Defining handlers |
| `state-machine-patterns` skill | Worker mirror, side effects, notifyPlayers integration | Integrating state with WS |
| `idempotency-patterns` skill | VRF callback handler, nonce queue, mutex | Processing on-chain events |
| `docs/SPEC.md` section 6 | Backend worker spec, in-memory queues, SIWE | General reference |
| `docs/ARCHITECTURE.md` | Trust model, crash recovery, security rules | General reference |

## Security Hardening (Injection + Timing)

Every inbound WS message is untrusted input. Layered defense:

1. **Mandatory Zod `safeParse`** on all inbound messages → invalid → `ws.close(4003)`. Never `.parse()` (throws). Never `.passthrough()`. Use Zod 4 `treeifyError`/`flattenError` for log-friendly errors (NOT deprecated `flatten`/`format`).
2. **Server authority**: NEVER trust client-sent `tier`, `amount`, `gameType`, `duelId`. Server derives all monetary/state values from its own config + Redis lookup. Client sends intent only.
3. **Response sanitization**: never echo client data in errors — use predetermined codes (`INVALID_GAME_TYPE`, not `Invalid game: ${msg.gameType}`).
4. **Constant-time nonce comparison** with `crypto.timingSafeEqual` to prevent SIWE nonce enumeration.
5. **Uniform auth errors**: all SIWE failures → `ws.close(4001, 'Authentication failed')`. Never reveal whether nonce was missing, expired, or invalid.
6. **Consistent timing**: run full SIWE verify pipeline even when an early step fails (no short-circuit) — equalizes response time so attacker cannot infer which check failed.
7. **Global rate cap**: 60 msg/min per connection (token bucket); 3 violations → `ws.close(4003)`.

Full code patterns + rationale → [references/security-hardening.md](references/security-hardening.md).

---

## Game State Sync Protocol

CryptoDuels has TWO sync models depending on game type:

- **VRF games** (Coin Flip, Dice, Higher/Lower) — no real-time sync; event-driven flow ending in `duel_resolved` (exactly-once via ACK). Animation is cosmetic over `seed`.
- **Skill games** (Pong, Chess) — bidirectional sync. Client → Server inputs at up to 60Hz with `seq` + `t`; Server → Client authoritative `game:state` snapshots at 20Hz; `game:end` with replay hash exactly-once.

**Server is always authoritative**. Client interpolates/predicts but loses on conflict. NEVER accept outcome claims from the client.

Full specs (message shapes, bandwidth budgets, anti-patterns, compression notes) → [references/game-state-sync.md](references/game-state-sync.md).

> Cross-ref: `blockchain-game-security` §6 Hybrid Resolution Model · `add-game` §10 Skill Game Security Checklist.

---

## Gotchas — Errores Comunes en WebSocket

| # | Gotcha | Consecuencia | Fix |
|---|--------|-------------|-----|
| 1 | No registrar `ws.on('error')` handler | Error sin handler crashea el proceso Node.js | ALWAYS registrar error handler como primer listener |
| 2 | `ws.send()` sin verificar `readyState` | Excepción si socket ya cerrado | Siempre `if (ws.readyState === WebSocket.OPEN)` |
| 3 | Ronin WS RPC sin `X-API-Key` header | Conexión rechazada silenciosamente | Incluir API key en headers de conexión WS |
| 4 | No invalidar nonce después de auth exitoso | Replay attack: reusar firma SIWE | Eliminar nonce del Map tras verificación |
| 5 | Confiar resultado de WS para UI final | Backend/WS no es fuente de verdad | Siempre verificar contra evento on-chain `DuelResolved` |
| 6 | Sin heartbeat ping/pong activo | Sockets en TCP `CLOSE_WAIT` acumulan memoria sin límite — documentado abr-2026 a ~14 MB/s hasta >24 GB | `terminate()` en `isAlive === false` cada 30s es la única defensa efectiva (no TCP keepalive); implementación ya en § Heartbeat |
| 7 | Monitorizar `bufferedAmount` con `drain` sobre TLS | `ws._socket.on('drain')` **no dispara de forma fiable sobre wss** (issue ws#1643) — el polling cada send es la única estrategia portátil | Usar `setInterval` o comprobación síncrona de `bufferedAmount` antes de cada send; en non-TLS sí funciona el `drain` event sobre `ws._socket` |
| 8 | Usar `Sec-WebSocket-Protocol` como gate de auth | Pattern CVE-2026-35523 — un cliente puede negociar un subprotocolo antiguo que bypasee hooks de auth | El subprotocolo versiona el contrato WS, NUNCA reemplaza SIWE. Auth siempre post-connect independiente del subprotocolo; ver `references/sub-protocol-versioning.md` |
