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

> Verificado: 2026-03-20. `ws` latest: **8.19.0**. Nuevo: opcion `closeTimeout` (duración espera cierre graceful, default 30000ms). Node.js 22 LTS tiene WebSocket nativo pero solo cliente — para servidor seguir usando `ws`. No breaking changes en API.

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/ronin-event-subscription.md` — load only when implementing on-chain event subscription inside the WS worker
> - `references/siwe-auth-flow.md` — load only when implementing or debugging the SIWE authentication handshake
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
  perMessageDeflate: false,    // Small messages, compression overhead > savings
});
```

**Key decisions:**
- `noServer: true` — handle auth in the `upgrade` event before accepting the connection
- `clientTracking: false` — we maintain our own `Map<string, WebSocket>` indexed by address
- `perMessageDeflate: false` — compression overhead exceeds savings for messages <1KB
- `maxPayload: 4096` — DoS protection; game messages are ~200 bytes

**ws 8.19.0**: nuevo `closeTimeout` en cliente (ms espera cierre graceful, default 30000). Node.js 22 LTS tiene `WebSocket` global nativo pero solo como cliente — para servidor seguir usando `ws`.

**Required deps**: `ws@^8.19.0`, `viem`, `zod`
**Optional deps**: `bufferutil`, `utf-8-validate` (native masking perf)

---

## Connection Lifecycle

Events to handle on each socket: `message`, `close`, `error`, `pong`.

```typescript
interface AuthenticatedWebSocket extends WebSocket {
  address?: string;
  authenticated: boolean;
  connectedAt: number;
  isAlive: boolean;
  authTimeout?: NodeJS.Timeout;
  rateLimitViolations: number;
}

wss.on("connection", (ws: AuthenticatedWebSocket, request: IncomingMessage) => {
  ws.authenticated = false;
  ws.connectedAt = Date.now();
  ws.isAlive = true;
  ws.rateLimitViolations = 0;

  // ALWAYS register error handler — without it, errors crash the process
  ws.on("error", (err) => {
    console.error(`[ws] Socket error for ${ws.address ?? "unknown"}:`, err.message);
  });

  ws.on("pong", () => { ws.isAlive = true; });

  // Auth timeout: 10s to authenticate or get kicked
  ws.authTimeout = setTimeout(() => {
    if (!ws.authenticated) {
      ws.close(4001, "Auth timeout");
    }
  }, 10_000);

  // Send nonce for SIWE
  const nonce = generateNonce();
  ws.send(JSON.stringify({ type: "nonce", nonce }));

  ws.on("message", (data: Buffer) => {
    if (!ws.authenticated) {
      handleAuthMessage(ws, data, nonce);
      return;
    }
    handleMessage(ws, data);
  });

  ws.on("close", () => {
    if (ws.authTimeout) clearTimeout(ws.authTimeout);
    if (ws.address) {
      removeSession(ws.address);
      matchmakingQueue.removePlayer(ws.address);
    }
  });
});
```

**Critical rule**: Reject ALL non-auth messages until `ws.authenticated === true`.

---

## Authentication (SIWE)

> **Deep dive for SIWE**: See [`siwe-authentication`](../siwe-authentication/SKILL.md) for backend verification with `viem/siwe`, Redis nonce management (GETDEL), JWT session lifecycle, Waypoint JWT validation, and EIP-1271. This section covers only the WS transport layer of auth.

Summarized WS auth flow (full SIWE detail in [references/siwe-auth-flow.md](references/siwe-auth-flow.md)):

1. Client opens WS connection (unauthenticated)
2. Server generates random nonce, stores in `Map<nonce, { createdAt }>`, sends as first message
3. Client builds SIWE message (domain, address, chainId, nonce, issuedAt), signs with wallet
4. Client sends `{ type: "auth", message: "<siwe-string>", signature: "0x..." }`
5. Server verifies with `viem/siwe`: signature, nonce, domain, chainId, expiration
6. If OK → register session (`sessions.set(address, ws)`), invalidate nonce, send `{ type: "auth_success" }`
7. If FAIL → `ws.close(4001, "Authentication failed")`
8. Auth timeout: no auth in 10s → `ws.close(4001, "Auth timeout")`

```typescript
async function handleAuthMessage(ws: AuthenticatedWebSocket, data: Buffer, expectedNonce: string) {
  let parsed: unknown;
  try { parsed = JSON.parse(data.toString()); } catch { return; }

  const result = AuthMessage.safeParse(parsed);
  if (!result.success) { ws.close(4001, "Invalid auth message"); return; }

  try {
    const address = await verifySiwe(result.data.message, result.data.signature, expectedNonce);
    ws.authenticated = true;
    ws.address = address.toLowerCase();
    if (ws.authTimeout) clearTimeout(ws.authTimeout);
    registerSession(ws.address, ws);
    ws.send(JSON.stringify({ type: "auth_success", address: ws.address }));
  } catch (err) {
    ws.close(4001, "Authentication failed");
  }
}
```

**ChainId validation**: 2020 (mainnet) or 202601 (Saigon) — per config.

---

## Player Session Map

```typescript
// apps/worker/src/ws/sessions.ts
const sessions = new Map<string, AuthenticatedWebSocket>();

function registerSession(address: string, ws: AuthenticatedWebSocket): void {
  const existing = sessions.get(address);
  if (existing && existing.readyState === WebSocket.OPEN) {
    existing.close(4002, "New session opened");
  }
  sessions.set(address, ws);
}

function removeSession(address: string): void {
  sessions.delete(address);
}

function notifyPlayer(address: string, payload: object): boolean {
  const ws = sessions.get(address);
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify(payload));
  return true;
}

function notifyPlayers(addresses: string[], payload: object): void {
  const msg = JSON.stringify(payload);
  for (const addr of addresses) {
    const ws = sessions.get(addr);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(msg);
    }
  }
}

function getSession(address: string): AuthenticatedWebSocket | undefined {
  return sessions.get(address);
}

function getOnlineCount(): number {
  return sessions.size;
}
```

**1 session per address** — if a player reconnects, the previous session closes with code 4002. Stringify once in `notifyPlayers` to avoid repeated serialization.

---

## Heartbeat (Ping/Pong)

```typescript
const HEARTBEAT_INTERVAL = 30_000; // 30s

const heartbeatTimer = setInterval(() => {
  for (const ws of sessions.values()) {
    if (!ws.isAlive) {
      ws.terminate();
      if (ws.address) removeSession(ws.address);
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, HEARTBEAT_INTERVAL);
```

- Server sends ping (opcode 0x9), browser responds with pong automatically (WS spec)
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

function handleMessage(ws: AuthenticatedWebSocket, data: Buffer) {
  let parsed: unknown;
  try { parsed = JSON.parse(data.toString()); }
  catch { return sendError(ws, "INVALID_JSON"); }

  // Rate limit check
  if (!checkRateLimit(ws, (parsed as { type?: string }).type)) return;

  const result = ClientMessage.safeParse(parsed);
  if (!result.success) return sendError(ws, "INVALID_MESSAGE");

  // Route to handler based on type
  switch (result.data.type) {
    case "join_queue":
      handleJoinQueue(ws, result.data);
      break;
    case "cancel_queue":
      handleCancelQueue(ws);
      break;
  }
}

function sendError(ws: AuthenticatedWebSocket, code: string, details?: string): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: "error", code, ...(details && { details }) }));
}
```

- Zod validates schema per message type
- `discriminatedUnion` on `type` — efficient and type-safe
- Invalid messages → error response, do NOT disconnect (could be client bug)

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

```typescript
async function shutdown() {
  console.log("[ws] Graceful shutdown initiated");

  // 1. Stop accepting new connections
  server.close();

  // 2. Notify all connected clients
  const closePromises: Promise<void>[] = [];
  for (const [address, ws] of sessions) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.close(4009, "Server shutting down");
    }
  }

  // 3. Stop heartbeat
  clearInterval(heartbeatTimer);

  // 4. Wait for pending operator txs to confirm (nonce queue drain)
  await nonceQueue.drain();

  // 5. Unsubscribe from on-chain events
  unwatch();

  // 6. Close WS server
  wss.close();

  console.log("[ws] Shutdown complete");
  process.exit(0);
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
```

---

## Reconnect (Client-Side Guidance)

The frontend must implement:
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

**Why**: The [CRIME attack](https://en.wikipedia.org/wiki/CRIME) exploits TLS-level or WebSocket-level compression to leak secrets (session tokens, SIWE nonces, addresses) via side-channel. When an attacker can inject data into the same compressed stream that contains secrets, they can observe compressed size changes to guess secret bytes one at a time. This applies to `perMessageDeflate` (RFC 7692) because it compresses each message frame — if a message contains both attacker-controlled input and a secret, compression ratio leaks information.

**Rule**: NEVER enable `perMessageDeflate` in production for authenticated connections. The only acceptable exception is a public broadcast channel that carries zero secrets (e.g., a public price ticker with no session data).

**Server config** (already in Server Setup above, repeated for emphasis):

```typescript
const wss = new WebSocketServer({
  noServer: true,
  maxPayload: 4 * 1024,
  clientTracking: false,
  perMessageDeflate: false, // REQUIRED — prevents CRIME compression attack
});
```

**Additional context**:
- CryptoDuels messages are ~200 bytes — compression saves almost nothing but adds CPU overhead and zlib memory (~300KB per connection)
- Even if messages were large, the security risk outweighs bandwidth savings for authenticated channels
- If you ever add a separate public broadcast `WebSocketServer` (e.g., live duel feed), `perMessageDeflate: true` is acceptable there only if NO secrets appear in the messages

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
| [references/siwe-auth-flow.md](references/siwe-auth-flow.md) | Complete SIWE handshake, nonce management, `siwe` package API | Implementing auth |
| [references/ronin-event-subscription.md](references/ronin-event-subscription.md) | Ronin WS RPC, event filters, polling fallback, replay | Implementing event listener |
| [references/rate-limiting.md](references/rate-limiting.md) | Token bucket full impl, upgrade handler with IP limits | Implementing rate limiting |
| `api-patterns` skill | Message types and formats (join_queue, duel_matched, etc.) | Defining handlers |
| `state-machine-patterns` skill | Worker mirror, side effects, notifyPlayers integration | Integrating state with WS |
| `idempotency-patterns` skill | VRF callback handler, nonce queue, mutex | Processing on-chain events |
| `docs/SPEC.md` section 6 | Backend worker spec, in-memory queues, SIWE | General reference |
| `docs/ARCHITECTURE.md` | Trust model, crash recovery, security rules | General reference |

## Gotchas — Errores Comunes en WebSocket

| # | Gotcha | Consecuencia | Fix |
|---|--------|-------------|-----|
| 1 | No registrar `ws.on('error')` handler | Error sin handler crashea el proceso Node.js | ALWAYS registrar error handler como primer listener |
| 2 | `ws.send()` sin verificar `readyState` | Excepción si socket ya cerrado | Siempre `if (ws.readyState === WebSocket.OPEN)` |
| 3 | Ronin WS RPC sin `X-API-Key` header | Conexión rechazada silenciosamente | Incluir API key en headers de conexión WS |
| 4 | No invalidar nonce después de auth exitoso | Replay attack: reusar firma SIWE | Eliminar nonce del Map tras verificación |
| 5 | Confiar resultado de WS para UI final | Backend/WS no es fuente de verdad | Siempre verificar contra evento on-chain `DuelResolved` |
