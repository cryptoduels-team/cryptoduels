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

> **Refresh 2026-11-05 (deep)** — `ws` latest es **8.22.2** (2026-11-10): usa `http.websocketMask()`/`http.websocketUnmask()` nativos en lugar de `bufferutil` (menos dependencias en el server del worker), `Sender.frame()` ya no retorna chunks vacíos — si algún consumidor trataba el chunk vacío como fin de flujo, cambia la semántica — y corrige IPC URL truncada en `:` ([release](https://github.com/websockets/ws/releases/tag/ws@8.22.1)). El fallback a `bufferutil` queda deprecated. **Node `v24.22.1` (2026-10-21) es release de seguridad con 10 CVEs y es el nuevo piso del worker**: incluye Brotli RCE `CVE-2026-111497`, bypass de hostname TLS `CVE-2026-105483`/`CVE-2026-106069`, truncación NUL en DNS `CVE-2026-105482`, bypasses del permission model, reutilización de sockets keep-alive y poisoning de snapshot en `crypto.randomUUID()`; arrastra Undici, c-ares, root certs y OpenSSL ([security release](https://github.com/nodejs/nodejs.org/blob/main/apps/site/pages/en/blog/vulnerability/october-2026-security-releases.md)). **CRÍTICO para clientes WS**: `CVE-2026-85024` —el cliente WebSocket de `undici` con `permessage-deflate` crashea **todo el proceso** Node al recibir un mensaje comprimido malformado que cruza el límite de tamaño; el `InflateRaw` interno cae sin listener, así que no se puede interceptar con handlers del cliente; fix en undici `6.28.1`/`7.29.1`/`8.10.2`, incluido en Node `v24.22.1` y `v22.23.4` ([GHSA-3wwx-pv8p-q78v](https://github.com/advisories/GHSA-3wwx-pv8p-q78v), [NVD](https://nvd.nist.gov/vuln/detail/CVE-2026-85024)) — aplica a cualquier cliente WS del frontend/web que consuma el worker. Node 20 EOL 30-mar-2026; Node 22 EOL 30-abr-2027; Node 24 EOL 30-abr-2028; Node 26 LTS desde 28-oct-2026 ([previous releases](https://nodejs.org/en/about/previous-releases)). Zod **4.6.7** corrige CVE-2023-54404 (memory exhaustion vía `z.array()` sin `.max()`); `z.validate(schema, input)` es hasta ~35× más rápido que `.safeParse().success` en el path de rechazo y es la forma correcta de validar mensajes entrantes ([blog 4.6](https://zod.dev/blog/zod-4-6)).
>
> Verificado: 2026-11-10. `ws` latest: **8.22.2** (sin v9 release; `verifyClient` discouraged → use `noServer: true` + `handleUpgrade` en upgrade event, patrón ya aplicado abajo). **8.22.2**: bugfixes — URL userinfo ahora se percent-decode correctamente (#2352, [fuente](https://github.com/websockets/ws/pull/2352)); constructor de WebSocket ya no muta objetos `url.URL` de `http:/https:` (#2353, [fuente](https://github.com/websockets/ws/pull/2353)). **8.22.0**: feature `protocols` option en el constructor — permite definir supported protocols directamente en `new WebSocketServer({ protocols: [...] })` en vez de filtrar en `upgrade` event; bugfix: `websocket.close()` con args invalidos ya no transiciona a `CLOSING` (#2337, [fuente](https://github.com/websockets/ws/releases/tag/8.22.0)). **8.21.3**: permessage-deflate hardening — server ahora rechaza correctamente ofertas de cliente donde `client_max_window_bits < configured clientMaxWindowBits` (CVE-related DoS via compression negotiation, commit e97a20e). **8.21.2**: compatibilidad con Node.js 22.23.2+ (fix de regression en Node 22.23.2+). **8.21.1 bugfix**: empty fragments now counted toward limit (evita DoS por frames vacíos); default values de `maxBufferedChunks` y `maxFragments` reduced (mas restrictivo por defecto). **8.21.0**: `maxBufferedChunks` (default reducido) y `maxFragments` (default reducido) — limitan fragmentos acumulados antes de ensamblar, previenen DoS por memory exhaustion (CVE-related). Opcion `closeTimeout` (desde 8.19, default 30000ms). **8.20.1 security fix**: `ws.close(reason)` con `TypedArray` como reason exponía memoria sin inicializar al peer remoto — usar siempre `string` o `Buffer`. **8.20.0**: exporta `PerMessageDeflate` class y utilidades headers. Node.js 24 LTS tiene `WebSocket` nativo estable + `WebSocketStream` (via Undici 7) pero **solo como cliente** — para servidor seguir usando `ws`. Node.js 24 tambien mejora `AbortSignal` perf y `AsyncLocalStorage` (AsyncContextFrame; bug fix critico ene-2026 ya en 24.x — ver `error-handling-patterns`). **Node.js 20 alcanzó EOL el 30-abr-2026** — migrar a Node.js 22 LTS o 24 LTS obligatorio. Refresh oct 2026: §Close Code 4010 AUTH_EXPIRED, §Zod 4.6 + CVE-2023-54404. **Zod 4.5 perf** (de `zod-4`): `z.compile()` AOT 3-9× más rápido en parse (aplicable al handler de mensajes WS entrantes — compilar schemas una vez al arrancar, no per-message); `z.validate(schema, input)` boolean check 16× más rápido en inválidos; `safeParse` path de fallo 7.5× más rápido sin stack trace (https://github.com/colinhacks/zod/releases/tag/v4.5.0).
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
  maxBufferedChunks: 1024,     // ws 8.21+ DoS protection (actual config: 1024 vs ws default 5 in 8.21.1)
  maxFragments: 256,           // ws 8.21+ DoS protection (actual config: 256 vs ws default 4 in 8.21.1)
});
```

**Key decisions:**
- `noServer: true` — handle auth in the `upgrade` event before accepting the connection
- `clientTracking: false` — we maintain our own `Map<string, WebSocket>` indexed by address
- `perMessageDeflate: false` — CRIME attack prevention + compression overhead exceeds savings for ~200 byte messages
- `maxPayload: 4096` — DoS protection; game messages are ~200 bytes

**ws 8.21.x-8.22.2**: `maxBufferedChunks` (default reducido en 8.21.1 a 5) + `maxFragments` (default reducido en 8.21.1 a 4) — proteccion DoS contra memory exhaustion por fragmentos acumulados. **8.21.1**: empty fragments now counted toward limit (evita frames vacíos acumulandose). CryptoDuels usa valores mayores (1024/256) para tolerar burst legitimate de mensajes. **8.22.0**: nueva opcion `protocols` en el constructor de `WebSocketServer` — permite definir supported protocols directamente sin filtrar en el evento `upgrade` (ve § Sub-Protocol Versioning). `closeTimeout` (desde 8.19), exporta `PerMessageDeflate` + utilidades headers (8.20). Node.js 24 LTS tiene `WebSocket` + `WebSocketStream` nativos pero **solo cliente** — `ws` sigue siendo necesario para servidor.

**Node.js 24 LTS relevante para WS workers**: `AbortSignal` creation mas rapido, `AsyncLocalStorage` con `AsyncContextFrame` (request tracing mas eficiente), `URLPattern` global (util para origin matching en upgrade handler). **Node.js 20 llegó a EOL el 30-abr-2026** — si el worker corre en 20, el upgrade a 22 LTS o 24 LTS no es opcional.

**Required deps**: `ws@^8.22.2` (npm latest 8.22.2), `viem@^2.55.0`, `zod@^4.6` (npm latest 4.6.7 — ver § ZOD CVE ADVISORY abajo)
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
2. Server generates random nonce via `nonceManager.generate()` (crypto.randomBytes(32).toString('hex')), stores in Redis with TTL, sends as first message
3. Client builds SIWE message (domain, address, chainId, nonce, issuedAt), signs with wallet
4. Client sends `{ type: "auth", message: "<siwe-string>", signature: "0x..." }`
5. Server verifies with `viem/siwe`: signature, nonce, domain, chainId, expiration
6. If OK → register session (`sessions.set(address, ws)`), invalidate nonce, send `{ type: "auth_success" }`
7. If FAIL → `ws.close(4001, "Authentication failed")`
8. Auth timeout: no auth in 10s → `ws.close(4001, "Auth timeout")`

**ChainId validation**: 2020 (mainnet) or 202601 (Saigon) — per config.

**Session expiry (re-auth)**: Authenticated sessions have a token that expires after ~30 min. On critical actions (e.g., creating a duel), the server validates the token age and closes with `ws.close(4010, 'Session expired')` if it has expired — the client must re-authenticate via SIWE. Full reauth flow in [references/siwe-auth-flow.md](references/siwe-auth-flow.md).

---

## Player Session Map

Implementation in [references/connection-lifecycle.md](references/connection-lifecycle.md).

**API**: `SessionManager.register(address, ws)`, `SessionManager.remove(address)`, `notifyPlayer(address, payload)`, `notifyPlayers(addresses, payload)`, `SessionManager.get(address)`, `getOnlineCount()`.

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

**Zod 4.5 performance tip** ([source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)): Compile schemas once at startup with `z.compile(schema)` — the AOT-compiled validator is 3-9× faster per parse than raw `safeParse` on the hot path. For high-frequency WS messages (skill-game inputs at 60Hz), this measurably reduces per-message latency. `z.validate(schema, input)` returns a boolean 16× faster on invalid input — useful for fast-reject before the full parse in rate-limit checks.

**Zod 4.6 deprecations**: `flatten()` / `format()` → use `treeifyError()` / `flattenError()` instead. `z.array()` without length constraint → use `.nonempty()` with `.max()` (see CVE below).

**ZOD CVE ADVISORY — CVE-2023-54404**

> **Source**: https://www.cve.org/CVERecord?id=CVE-2023-54404

**Affected**: Zod ≤ 4.6.5 · **Fixed**: 4.6.6+ (latest: 4.6.7)

Zod schemas using `z.array()` or `z.tuple()` **without a `.max()` length constraint** allow attackers to submit arbitrarily large arrays, exhausting server memory during validation.

- **Current pin**: `^4.6` in `apps/worker/package.json` resolves to vulnerable range (4.6.0 → 4.6.5)
- **Action**: bump to `^4.6.6` or `>=4.6.6` when feasible
- **Defense-in-depth**: all Zod schemas should use `.max()` on arrays (even after upgrade)
- **Immediate risk for CryptoDuels**: LOW — current WS schemas use no `z.array()` patterns (all `z.object` / `z.discriminatedUnion` / `z.string` / `z.number`), so arrays without `.max()` are not an attack surface here
- **Future-proofing**: any new schema adding `z.array()` must include `.max()` on length

> Source: https://github.com/colinhacks/zod/releases/tag/v4.6.6

---

## Custom Close Codes

| Code | Name | Meaning |
|------|------|---------|
| 4001 | AUTH_FAILED | SIWE verification failed or auth timeout |
| 4002 | SESSION_REPLACED | Another connection opened session with same address |
| 4003 | RATE_LIMITED | Exceeded message rate limit persistently |
| 4008 | POLICY_VIOLATION | Persistent malformed messages |
| 4009 | SERVER_SHUTDOWN | Graceful shutdown in progress |
| 4010 | AUTH_EXPIRED | Session expired — SIWE token older than ~30 min, re-auth required |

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

Codes 4000-4999 are free for application use (RFC 6455 §7.4.2). CryptoDuels uses 4001-4010 (see table above). When adding new codes, use the next sequential value and document in this table.

**ws 8.22.0 bugfix**: `websocket.close()` con argumentos invalidos (ej. reason no-string, code fuera de rango) ya no transiciona el estado a `CLOSING` (#2337, [fuente](https://github.com/websockets/ws/releases/tag/8.22.0)). Antes, pasar un code no-valid podia poner el socket en estado `CLOSING` sin cerrar realmente la conexion — ahora se queda en `OPEN` y el error se propaga. **Implicacion para CryptoDuels**: asegurar que todos los `ws.close()` usen codes validos (uint16 1000-4999) y reasons string — el bugfix evita silent failures si se pasa un valor invalido. Verificar en § Graceful Shutdown (4009), § Authentication (4001), § Reauth (4010), § Player Session Map (4002).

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
- **Multi-instance**: `WeakMap` is per-process. If worker runs multiple Railway replicas, rate limits MUST be backed by Redis (sliding window or token bucket via Lua script) to enforce limits across replicas. See `redis-patterns` §Rate Limiting.

---

## On-Chain Event Subscription

Summary (deep dive in [references/ronin-event-subscription.md](references/ronin-event-subscription.md)):

The worker subscribes to `CryptoDuelsVault` contract events via Ronin WS RPC:
- `DuelCreated(duelId, player1, player2, gameType, amount)`
- `DuelResolved(duelId, winner, prize)`
- `DuelCancelled(duelId, player)`

**Ronin WS gotchas** (from AGENTS.md):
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
7. Wait for Railway `drainingSeconds` (default 30s) — active connections get a chance to finish in-flight operations before `process.exit(0)`. Railway sends SIGTERM, waits `drainingSeconds`, then SIGKILL.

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

**Real client IP behind proxy**: Railway/Cloudflare/Nginx terminate TLS and forward to the worker. The actual implementation uses `extractClientIp()` from [extract-client-ip.ts](https://github.com/cryptoduels/cryptoduels/blob/main/apps/worker/src/ws/extract-client-ip.ts) — it reads `X-Forwarded-For` ONLY when the TCP peer is in `trustedProxyCidrs` (a configurable allowlist, not a simple boolean). Key security properties:
- **Defensive defaults**: `trustProxy=false` → always uses `socket.remoteAddress`, XFF ignored. `trustProxy=true` with no CIDRs → falls back to TCP peer (NOT trusting XFF).
- **Right-to-left XFF parsing**: the rightmost hop NOT in the trusted CIDR set is the real client — proxy appends at the END of XFF, not the beginning.
- **Hardened bounds**: 1024-byte max header cap, 20-hop max chain depth, IPv4-mapped IPv6 normalization.
- **Never fails open**: returns `'unknown'` only when `remoteAddress` itself is undefined.

> Do NOT implement your own XFF parsing — use the shared `extractClientIp()` module to avoid spoofing.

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
// Origin validation via OriginValidator class (auth/origin-validator.ts)
// Configured via deps.config.allowedOrigins.isAllowedOrigin(origin)
// Supports exact matches + suffix patterns (e.g. *.cryptoduels-teams-projects.vercel.app)

server.on("upgrade", (req, socket, head) => {
  const origin = req.headers.origin;
  // Reject missing or non-allowed origins
  if (!origin || !this.deps.config.allowedOrigins.isAllowedOrigin(origin)) {
    logger.warn({ origin, ip: req.socket.remoteAddress }, "ws: rejected origin");
    socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
    socket.destroy();
    return;
  }
  // ... continue with IP rate limit + handleUpgrade
});
```

**Reglas:**
- **Allow-list via OriginValidator class**, NEVER reflejar `req.headers.origin` o aceptar `*`
- **Reject si `origin` falta** — clientes browser legitimos siempre lo envian; clientes server-to-server pueden saltarse esta capa con un header API key adicional
- **Logueo de rechazos** — patron de probing puede indicar ataque dirigido
- **Sub-protocol como segundo factor**: CryptoDuels usa `Sec-WebSocket-Protocol: cryptoduels-v1` (ver § Sub-Protocol Versioning); el upgrade handler verifica que coincida — atacante CSRF no puede setear este header arbitrariamente desde browser sin la API `WebSocket(url, [protocols])`, lo cual exige codigo cliente cooperativo

**Cross-ref**: ver `security-hardening-app` skill para CSP/CORS de la app web (Next.js), y `siwe-authentication` para defense-in-depth en auth layer.

---

## Sub-Protocol Versioning

CryptoDuels usa `Sec-WebSocket-Protocol` para versionar el contrato WS (independiente de la app version). Cliente lista versiones en orden de preferencia (`["cryptoduels-v2", "cryptoduels-v1"]`); servidor elige la primera soportada. Mismatch → HTTP `426 Upgrade Required` con header de versiones soportadas.

**ws 8.22.0 `protocols` option**: El constructor de `WebSocketServer` ahora acepta una opcion `protocols: string[]` que define los protocols soportados directamente (commit 8b918b01, [fuente](https://github.com/websockets/ws/releases/tag/8.22.0)). Para CryptoDuels, se usa como alternativa al filtrado manual en el `upgrade` event:

```typescript
const wss = new WebSocketServer({
  noServer: true,
  protocols: ["cryptoduels-v1"],  // ws 8.22.0 — selecciona automaticamente
  // ... otras opts
});
```

Con `noServer: true`, el upgrade handler debe pasar la lista de protocols soportados:

```typescript
server.on("upgrade", (req, socket, head) => {
  const origin = req.headers.origin;
  if (!origin || !isAllowedOrigin(origin)) {
    socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
    socket.destroy();
    return;
  }
  // ws 8.22.0: pasar protocols[] como segundo parametro
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit("connection", ws, req);
  });
});
```

La opcion `protocols` es la via preferida en ws 8.22.0+ para sub-protocol versioning — maneja la seleccion automatica segun el order que el cliente envia en `Sec-WebSocket-Protocol`, y rechaza conexiones sin matching protocol con `426 Upgrade Required`. **Bumpear version cuando**: cambio breaking en envelope, flow de auth (ej. SIWE → WebAuthn), o close codes con semantica diferente. **NO bumpear** para `type` de mensajes aditivos o campos opcionales en payloads.

> Ver detalle en `references/sub-protocol-versioning.md` (patron completo cliente+servidor, reglas WHATWG strict check, ejemplo de upgrade handler).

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
| Socket.IO | `ws` library (AGENTS.md mandate) |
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
| `docs/product/SPEC.md` section 6 | Backend worker spec, in-memory queues, SIWE | General reference |
| `docs/product/ARCHITECTURE.md` | Trust model, crash recovery, security rules | General reference |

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
