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

> **Refresh 2026-12-01** — `ws` latest = **8.23.1** (2026-11-27): hardening de parsing — window bits no conforme a RFC 7692 ya no aceptado (#2355), `SharedArrayBuffer`/`ArrayBuffer` cross-realm ya no se mask in place (#2358), errores en redirect request manejados (#2359), `Sec-WebSocket-Version` no conforme a ABNF RFC 6455 rechazado (#2367) ([releases](https://github.com/websockets/ws/releases)). Sin advisories nuevos que alcancen 8.23.x ([advisories](https://github.com/websockets/ws/security/advisories?state=published)). El pin del worker `^8.23.0` ya resuelve a 8.23.1 — sin acción; tabla de estado en § Advisories `ws`.
>
> **Refresh 2026-11-17 (deep)** — 🔴 **`ws` 8.22.2 —el pin exacto del worker hasta 2026-11-17— es vulnerable**: `ws >=8.0.0 <8.23.0` sufre un DoS de agotamiento de memoria; un peer inunda con frames **Ping** mientras pausa sus reads y el servidor acumula los Pongs auto-enviados hasta OOM. **`ws` 8.23.0** (2026-11-12) corrige el vector y añade la opción de constructor **`maxPendingAutoPongs`**, que acota los Pongs automáticos en buffer, sin breaking changes frente a 8.22.2 ([release](https://github.com/websockets/ws/releases/tag/8.23.0), [doc `ws.md`](https://github.com/websockets/ws/blob/master/doc/ws.md)). **Piso obligatorio: `ws` >=8.23.0.** Workaround solo si el bump no cabe en la ventana: `autoPong: false` + heartbeats. **Los frames de control (Ping/Pong) NO pasan por el rate limiter de la aplicación**: el token bucket de § Rate Limiting no cubre este vector. El buffer es **por socket**, así que el fix escala con el número de conexiones: 4 000 sockets acumulando Pongs es la diferencia entre degradación y el proceso entero caído, y con varias instancias en Railway cada réplica arrastra el mismo riesgo. El vector tiene advisory repo-local **GHSA-37g9-w4hg-h9qr** (High, CVSS 7.5, afecta `>=8.0.0 <8.23.0`, fijado en 8.23.0, publicado 2026-11-12; sin número CVE asignado en el propio advisory — el 404 que se vio en 2026-11-17 era de la URL *global* `github.com/advisories/...`, no del advisory): [fuente](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr). **`maxPendingAutoPongs` no es un número mágico**: es un tope **por socket** con default **60**; al superarse, `ws` corta la conexión con error code `WS_ERR_TOO_MANY_BUFFERED_PARTS` (útil para edge-case tests del flood) en vez de seguir bufferizando. Fijarlo explícito en el constructor (no confiar en el default de la librería) y por debajo de lo que el tráfico legítimo necesita — un browser no envía Pings a nivel de protocolo, así que cualquier valor >0 solo absorbe ruido de peers anómalos o proxies.
>
> **Historial 2026-11-05** — `ws` 8.22.2 usa `http.websocketMask()`/`http.websocketUnmask()` nativos en lugar de `bufferutil` (menos dependencias en el server del worker), `Sender.frame()` ya no retorna chunks vacíos — si algún consumidor trataba el chunk vacío como fin de flujo, cambia la semántica — y corrige IPC URL truncada en `:` ([release](https://github.com/websockets/ws/releases/tag/ws@8.22.1)). El fallback a `bufferutil` queda deprecated. **Node `v24.22.1` (2026-10-21) es release de seguridad con 10 CVEs y es el nuevo piso del worker**: incluye Brotli RCE `CVE-2026-111497`, bypass de hostname TLS `CVE-2026-105483`/`CVE-2026-106069`, truncación NUL en DNS `CVE-2026-105482`, bypasses del permission model, reutilización de sockets keep-alive y poisoning de snapshot en `crypto.randomUUID()`; arrastra Undici, c-ares, root certs y OpenSSL ([security release](https://github.com/nodejs/nodejs.org/blob/main/apps/site/pages/en/blog/vulnerability/october-2026-security-releases.md)). **CRÍTICO para clientes WS**: `CVE-2026-85024` —el cliente WebSocket de `undici` con `permessage-deflate` crashea **todo el proceso** Node al recibir un mensaje comprimido malformado que cruza el límite de tamaño; el `InflateRaw` interno cae sin listener, así que no se puede interceptar con handlers del cliente; fix en undici `6.28.1`/`7.29.1`/`8.10.2`, incluido en Node `v24.22.1` y `v22.23.4` ([GHSA-3wwx-pv8p-q78v](https://github.com/advisories/GHSA-3wwx-pv8p-q78v), [NVD](https://nvd.nist.gov/vuln/detail/CVE-2026-85024)) — aplica a cualquier cliente WS del frontend/web que consuma el worker. Node 20 EOL 30-mar-2026; Node 22 EOL 30-abr-2027; Node 24 EOL 30-abr-2028; Node 26 LTS desde 28-oct-2026 ([previous releases](https://nodejs.org/en/about/previous-releases)). `zod` latest `^4.6.7` == pin del worker ([releases](https://github.com/colinhacks/zod/releases)); `z.validate(schema, input)` es hasta ~35× más rápido que `.safeParse().success` en el path de rechazo y es la forma correcta de validar mensajes entrantes ([blog 4.6](https://zod.dev/blog/zod-4-6)).
>
> Verificado: 2026-12-01 (refrescador: `ws` latest 8.23.1, sin breaking; pin `^8.23.0` resuelve 8.23.1; GHSA-37g9-w4hg-h9qr mitigado, default `maxPendingAutoPongs`=60). **Historial `ws` 8.21→8.22.2**: **8.22.2** (sin v9 release; `verifyClient` discouraged → use `noServer: true` + `handleUpgrade` en upgrade event, patrón ya aplicado abajo). **8.22.2**: bugfixes — URL userinfo ahora se percent-decode correctamente (#2352, [fuente](https://github.com/websockets/ws/pull/2352)); constructor de WebSocket ya no muta objetos `url.URL` de `http:/https:` (#2353, [fuente](https://github.com/websockets/ws/pull/2353)). **8.22.0**: feature `protocols` option en el constructor — permite definir supported protocols directamente en `new WebSocketServer({ protocols: [...] })` en vez de filtrar en `upgrade` event; bugfix: `websocket.close()` con args invalidos ya no transiciona a `CLOSING` (#2337, [fuente](https://github.com/websockets/ws/releases/tag/8.22.0)). **8.21.3**: permessage-deflate hardening — server ahora rechaza correctamente ofertas de cliente donde `client_max_window_bits < configured clientMaxWindowBits` (CVE-related DoS via compression negotiation, commit e97a20e). **8.21.2**: compatibilidad con Node.js 22.23.2+ (fix de regression en Node 22.23.2+). **8.21.1 bugfix**: empty fragments now counted toward limit (evita DoS por frames vacíos); default values de `maxBufferedChunks` y `maxFragments` reduced (mas restrictivo por defecto). **8.21.0**: `maxBufferedChunks` (default reducido) y `maxFragments` (default reducido) — limitan fragmentos acumulados antes de ensamblar, previenen DoS por memory exhaustion (CVE-related). Opcion `closeTimeout` (desde 8.19, default 30000ms). **8.20.1 security fix**: `ws.close(reason)` con `TypedArray` como reason exponía memoria sin inicializar al peer remoto — usar siempre `string` o `Buffer`. **8.20.0**: exporta `PerMessageDeflate` class y utilidades headers. Node.js 24 LTS tiene `WebSocket` nativo estable + `WebSocketStream` (via Undici 7) pero **solo como cliente** — para servidor seguir usando `ws`. Node.js 24 tambien mejora `AbortSignal` perf y `AsyncLocalStorage` (AsyncContextFrame; bug fix critico ene-2026 ya en 24.x — ver `error-handling-patterns`). **Node.js 20 alcanzó EOL el 30-abr-2026** — migrar a Node.js 22 LTS o 24 LTS obligatorio. Refresh oct 2026: §Close Code 4010 AUTH_EXPIRED. Retirado: `CVE-2023-54404` está **REJECTED** en el CNA ([cveawg](https://cveawg.mitre.org/api/cve/CVE-2023-54404)) — no citarlo en ningún contexto de Zod. **Zod 4.5 perf** (de `zod-4`): `z.compile()` AOT 3-9× más rápido en parse (aplicable al handler de mensajes WS entrantes — compilar schemas una vez al arrancar, no per-message); `z.validate(schema, input)` boolean check 16× más rápido en inválidos; `safeParse` path de fallo 7.5× más rápido sin stack trace (https://github.com/colinhacks/zod/releases/tag/v4.5.0).
>
> **Hallazgos 2026-05 sin cambios en API:**
> - **OWASP WebSocket Security Cheat Sheet** (vigente 2026): `permessage-deflate` deshabilitado salvo necesidad explícita (CRIME/BREACH), WSS obligatorio, origin allow-list, auth por primer mensaje, rate limiting, ping/pong para conexiones muertas y log de eventos de seguridad. Sobre tokens: *"prefer sending the token in the first message over WSS. Avoid tokens in URL query strings because they can leak into access logs"* — exactamente el patrón de esta skill ([fuente](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html)).
> - **CSWSH activo en 2026** — CVE-2026-34403 (nginx-ui critical) y CVE-2026-22689 (Mailpit) confirman que `CheckOrigin` faltante o que retorna `true` sigue siendo vector #1. El upgrade handler de CryptoDuels ya valida origin contra allow-list — ver § Upgrade Handler.
> - **Ronin Skynet: transición cerrada** — Sky Mavis pedía migrar a providers third-party (Chainstack, Tatum, Tenderly, dRPC) antes de Q1 2026; ese plazo ya pasó y el worker apunta a un provider configurable (`RONIN_WS_URL` / `RONIN_RPC_URL`), sin endpoint hardcodeado. El antiguo `wss://api-gateway.skymavis.com/rpc/socket` **no** es el transporte actual. El detalle vive en `on-chain-event-listener`.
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
  maxBufferedChunks: 1024,     // ws 8.21+ DoS protection (config real: 1024 vs default 5 en 8.21.1)
  maxFragments: 256,           // ws 8.21+ DoS protection (config real: 256 vs default 4 en 8.21.1)
  maxPendingAutoPongs: 10,     // ws 8.23.0+ — acota Pongs auto en buffer (DoS Ping-flood; default 60)
});
```

> **`@types/ws` aún no declara `maxPendingAutoPongs`**: `apps/worker/src/ws/server.ts` aplica un cast targeted solo sobre ese campo (extendiendo el tipo de opciones) para no perder el chequeo parcial del resto del constructor. No es un cast a `any`: los otros campos siguen verificados. Si `@types/ws` declara la opción, retirar el cast.

**Key decisions:**
- `noServer: true` — handle auth in the `upgrade` event before accepting the connection
- `clientTracking: false` — we maintain our own `Map<string, WebSocket>` indexed by address
- `perMessageDeflate: false` — CRIME attack prevention + compression overhead exceeds savings for ~200 byte messages
- `maxPayload: 4096` — DoS protection; game messages are ~200 bytes

**Verificado contra `apps/worker/src/ws/server.ts` (2026-12-01)**: `noServer: true`, `maxPayload: 4 * 1024`, `clientTracking: false`, `perMessageDeflate: false`, `maxBufferedChunks: 1024`, `maxFragments: 256`, `maxPendingAutoPongs: 10` (con cast targeted, ver arriba). No hay opción `protocols` ni `autoPong` en el código real.

**ws 8.21.x-8.22.2**: `maxBufferedChunks` (default reducido en 8.21.1 a 5) + `maxFragments` (default reducido en 8.21.1 a 4) — proteccion DoS contra memory exhaustion por fragmentos acumulados. **8.21.1**: empty fragments now counted toward limit (evita frames vacíos acumulandose). CryptoDuels usa valores mayores (1024/256) para tolerar burst legitimate de mensajes. **8.22.0**: nueva opcion `protocols` en el constructor de `WebSocketServer` — permite definir supported protocols directamente sin filtrar en el evento `upgrade` (ve § Sub-Protocol Versioning). `closeTimeout` (desde 8.19), exporta `PerMessageDeflate` + utilidades headers (8.20). Node.js 24 LTS tiene `WebSocket` + `WebSocketStream` nativos pero **solo cliente** — `ws` sigue siendo necesario para servidor.

**Node.js 24 LTS relevante para WS workers**: `AbortSignal` creation mas rapido, `AsyncLocalStorage` con `AsyncContextFrame` (request tracing mas eficiente), `URLPattern` global (util para origin matching en upgrade handler). **Node.js 20 llegó a EOL el 30-abr-2026** — si el worker corre en 20, el upgrade a 22 LTS o 24 LTS no es opcional.

**Required deps**: `ws@>=8.23.0` (pin real del worker: `^8.23.0`, el lockfile resuelve **8.23.0** (8.23.1 entra al próximo `pnpm install` que regenere el lockfile) — latest sin advisories abiertos, ver banner y § Advisories `ws`), `viem@2.57.16`, `zod@^4.6.7`
**Optional deps**: `bufferutil`, `utf-8-validate` (native masking perf — desde 8.22.1 `http.websocketMask()`/`http.websocketUnmask()` nativos los reemplazan en el server; el fallback queda deprecated)

---

## Connection Lifecycle

Events to handle on each socket: `message`, `close`, `error`, `pong`.

Key interface and implementation in [references/connection-lifecycle.md](references/connection-lifecycle.md).

**`AuthenticatedWebSocket` extends WebSocket** with (verificado contra `apps/worker/src/ws/types.ts`): `address?`, `authenticated`, `connectedAt`, `isAlive`, `authTimeout?`, `rateLimitViolations`, `expectedNonce?`, `releaseIpCapSlot?` (devuelve el cupo por IP al autenticar), `lastAuthValidation` (0 = sin validar → fuerza re-auth en la primera acción fund-critical), `lastSeq?`, `reauthTimer?`.

**Connection handler rules:**
1. Register `error` handler FIRST — without it, errors crash the process
2. Set `isAlive = true`, register `pong` handler
3. Start 10s auth timeout → `ws.close(4001)` if not authenticated
4. Send nonce for SIWE as first message
5. Route messages: unauthenticated → `handleAuthMessage`, authenticated → `handleMessage`
6. On close: clear `authTimeout` + `reauthTimer`, y **solo si este socket sigue siendo la sesión activa** (`sessions.get(addr) === ws`) remover sesión, mutex, serializer, cooldown de Redis y salir de la cola de matchmaking — una reconexión legítima que reemplazó a este socket no debe disparar forfeit timers ni borrar la cola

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

**Session expiry (re-auth)**: `lastAuthValidation` se sella en el auth SIWE y se refresca en el timer de `reauth.ts`. Antes de ejecutar un `type` de `FUND_CRITICAL_TYPES` (`queue:join`, `chess:resign`, `pong:resign`, commit-reveal), si `lastAuthValidation === 0` o han pasado >`AUTH_SESSION_LIFETIME_MS` (30 min) → `sendError('AUTH_EXPIRED')` + `ws.close(4010, 'Session expired - re-auth required')`. Detalle en [references/siwe-auth-flow.md](references/siwe-auth-flow.md).

---

## Player Session Map

Implementation in [references/connection-lifecycle.md](references/connection-lifecycle.md).

**API**: `SessionManager.register(address, ws)`, `SessionManager.remove(address)`, `notifyPlayer(address, payload)` (devuelve `false` si no está online o si hay backpressure), `notifyPlayers(addresses, payload)`, `SessionManager.get(address)`, `markGameType`/`clearGameType` (umbral de backpressure por juego), `closeAll(code, reason)`, `values()` (usado por el heartbeat), `getOnlineCount()`.

**Key rules:**
- **1 session per address** — reconnect closes previous session with code 4002
- `notifyPlayers` stringifies once, sends to all (avoid repeated serialization)
- Always check `ws.readyState === WebSocket.OPEN` before sending

---

## Heartbeat (Ping/Pong)

Implementado en `apps/worker/src/ws/heartbeat.ts` (clase `Heartbeat`). Detalle del handler en [references/connection-lifecycle.md](references/connection-lifecycle.md).

- **Servidor-iniciado, a nivel de protocolo**: `ws.ping()` (opcode 0x9) cada **30 s**; el browser responde con pong (0xA) automáticamente y `ws.on('pong')` pone `isAlive = true`
- Antes de cada ping: `ws.isAlive = false`. Un tick sin pong → `ws.close(4004, 'heartbeat timeout')` y **`terminate()` a 1 s** como red de seguridad para clientes que ignoran el close frame (RFC 6455 §5.5.1)
- El close code propio es **`4004` (`HEARTBEAT_TIMEOUT`)** — permite al cliente distinguir un timeout por política de una desconexión inexplicada (`1006`)
- **El heartbeat es transporte puro**: no hay timeout de 60 s y un mensaje de aplicación tipo `{type:'ping'}` **no** reinicia `isAlive`. Ese tipo existe y está atendido (`handlers.ts:334` responde `{type:'pong'}` contra `PingSchema`), pero es un keepalive/medición de latencia de la aplicación, no el mecanismo que mantiene viva la conexión: un cliente que solo mande `{type:'ping'}` muere con `4004` igual
- Cada socket se procesa en su propio `try/catch`: un socket muerto no puede tumbar el `setInterval` y con él todas las conexiones
- Ambos timers (`setInterval` y el `setTimeout` de terminate) van con `.unref()` — no bloquean el exit en shutdown
- `heartbeat.stop()` (`clearInterval`) en el shutdown ordenado; el estado `CLOSING` **sí** entra en la lógica (`ws.readyState !== CLOSED`), para que un socket atascado en el handshake de cierre también reciba `terminate()`

**Por qué aguanta miles de conexiones**: un solo `setInterval` recorre el `SessionManager` completo por tick (no un timer por socket), y `ping()` sobre un socket con `bufferedAmount` alto es una escritura de 2 bytes — el coste por tick es el del fan-out, no el de la red. El flip a `isAlive = false` antes de cada ping es lo que convierte el heartbeat en la defensa real contra sockets zombie, no el TCP keepalive.

**Ping-flood**: un peer que inunda con frames Ping **no** se ve frenado por el rate limiter de la aplicación (ver § Rate Limiting) y cada Ping genera un Pong autogenerado; ver el banner de `maxPendingAutoPongs`. El heartbeat no mitiga ese vector: solo mataría al peer tras perder un Pong, y en un flood de Ping el peer responde.

- Browsers CANNOT send protocol-level pings — solo el servidor los inicia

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

**Message handler pattern**: `JSON.parse` en `try/catch` → `ClientMessageSchema.safeParse` → chequeo de rate limit por `msg.type` → dedup por `correlationId`/`requestId` → re-auth si el tipo está en `FUND_CRITICAL_TYPES` → handler. **Mensaje inválido NO cierra la conexión**: responde envelope `WsErrorCode.INVALID_MESSAGE` (4002) / `INVALID_JSON`, incrementa `rateLimitViolations`, y solo cierra con **4003** al llegar a `MAX_VIOLATIONS` (3) — podría ser un bug del cliente, no un ataque.

**Zod 4.5 performance tip** ([source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)): Compile schemas once at startup with `z.compile(schema)` — the AOT-compiled validator is 3-9× faster per parse than raw `safeParse` on the hot path. For high-frequency WS messages (skill-game inputs at 60Hz), this measurably reduces per-message latency. `z.validate(schema, input)` returns a boolean 16× faster on invalid input — useful for fast-reject before the full parse in rate-limit checks.

**Zod 4.6 deprecations**: `flatten()` / `format()` → use `treeifyError()` / `flattenError()` instead. El código real ya usa `formatZodErrorTree` en `apps/worker/src/ws/zod-errors.ts`.

**Arrays sin `.max()`** — higiene, no CVE. `z.array()` o `z.tuple()` sin cota de longitud aceptan arrays arbitrariamente grandes y el coste se paga en memoria durante la validación. Los schemas WS actuales no usan `z.array()` (todo `z.object` / `z.discriminatedUnion` / `z.string` / `z.number`), así que hoy no es superficie de ataque, pero cualquier schema nuevo con `z.array()` lleva `.max()`.

> ⚠️ **No citar `CVE-2023-54404`**: está **REJECTED** en el CNA ([cveawg](https://cveawg.mitre.org/api/cve/CVE-2023-54404)). Refresh de familia 2026-11 retiró ese identificador; el pin real del worker es `zod@^4.6.7`, igual que el `latest` ([releases](https://github.com/colinhacks/zod/releases)).

---

## Custom Close Codes

| Code | Name | Meaning |
|------|------|---------|
| 4001 | AUTH_FAILED | SIWE verification failed or 10 s auth timeout |
| 4002 | SESSION_REPLACED | Another connection opened session with same address |
| 4003 | RATE_LIMITED | 3 rate-limit violations (`MAX_VIOLATIONS = 3`) |
| 4004 | HEARTBEAT_TIMEOUT | Missed pong → close, `terminate()` 1 s después |
| 4008 | POLICY_VIOLATION | Malformed messages persistentes |
| 4009 | SERVER_SHUTDOWN | Graceful shutdown in progress |
| 4010 | AUTH_EXPIRED | `lastAuthValidation` > 30 min en una acción fund-critical → re-auth |

Fuente de verdad en código: `apps/worker/src/ws/close-codes.ts` (`CLOSE_CODES`). **Tabla espejo: si añades un código, edita ambos.**

**No confundir con `WsErrorCode`** (`packages/shared/src/types/ws-error-codes.ts`): esos son el `code` **del envelope de error** dentro de un mensaje JSON, no códigos de close. Rangos reales: `4000-4009` transporte, `4010-4019` mensaje/request, `4020-4029` matchmaking, `4030-4039` auth, `4040-4049` juego, `4500` interno. Ejemplos en uso: `4001 UNAUTHORIZED`, `4002 INVALID_MESSAGE`, `4003 RATE_LIMITED`, `4008 HEARTBEAT_TIMEOUT`, `4010 CONNECTION_THROTTLED`, `4030 AUTH_EXPIRED`, `4031 AUTH_FAILED`, `4500 INTERNAL_ERROR`. **Siempre `WsErrorCode` en el envelope; nunca strings ad-hoc en el wire.**

> ⚠️ **`4008` está duplicado a propósito y significa cosas distintas en cada tabla**: como close code es `POLICY_VIOLATION`; como `WsErrorCode` es `HEARTBEAT_TIMEOUT`. El comentario del registry (“no ping received within 60s”) está **stale**: el heartbeat real es servidor-iniciado cada 30 s y cierra con `4004`. No lo uses como especificación — la fuente es `heartbeat.ts`.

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

Codes 4000-4999 are free for application use (RFC 6455 §7.4.2 — sin errata publicada que cambie el handshake ni los rangos de close code, [fuente](https://www.rfc-editor.org/rfc/rfc6455)). CryptoDuels usa 4001-4010 (ver tabla arriba). When adding new codes, use the next sequential value and document in this table.

**ws 8.22.0 bugfix**: `websocket.close()` con argumentos invalidos (ej. reason no-string, code fuera de rango) ya no transiciona el estado a `CLOSING` (#2337, [fuente](https://github.com/websockets/ws/releases/tag/8.22.0)). Antes, pasar un code no-valid podia poner el socket en estado `CLOSING` sin cerrar realmente la conexion — ahora se queda en `OPEN` y el error se propaga. **Implicacion para CryptoDuels**: asegurar que todos los `ws.close()` usen codes validos (uint16 1000-4999) y reasons string — el bugfix evita silent failures si se pasa un valor invalido. Verificar en § Graceful Shutdown (4009), § Authentication (4001), § Reauth (4010), § Player Session Map (4002).

### Backpressure (server-side, el que importa)

`SessionManager.notifyPlayer/notifyPlayers` leen `ws.bufferedAmount` **antes** de enviar y descartan el mensaje si supera el umbral, con log (`ws:backpressure`, `ws:broadcast_skipped`). Umbrales reales (
`apps/worker/src/ws/sessions.ts`):

| Sesión | Umbral | Por qué |
|--------|--------|---------|
| Default (lobby, cola, chess) | `64 * 1024` | chess a 2 msg/s tarda minutos en llenarlo |
| Duelo de Pong (`markGameType(addr, 'pong')`) | `PONG_BACKPRESSURE_THRESHOLD` = `8 * 1024` | a 30 Hz el buffer de 64 KB se llena en segundos — el umbral bajo hace que el warn salte **dentro** de la ventana de gracia de 5 s |

```typescript
// apps/worker/src/ws/sessions.ts (patrón real, dentro de notifyPlayer)
if (ws.bufferedAmount > threshold) {
  logger.warn('ws:backpressure', { address, buffered: ws.bufferedAmount, threshold });
  return false; // mensaje descartado, no encolado
}
ws.send(JSON.stringify(payload));
```

**Consecuencias que hay que asumir**: el mensaje se **descarta**, no se encola. Para los tipos con ACK de § Delivery Semantics eso es aceptable (el retry lo recupera); para los at-most-once (snapshots de Pong) el cliente debe converger con el siguiente snapshot. Con miles de conexiones esto es lo que evita que un cliente con red lenta convierta su backlog en OOM del proceso entero — el buffer es por socket y el coste de un peer lento no puede trasladarse a los demás.

**Nunca** hagas `ws.send()` a pelo fuera de `SessionManager` sin este chequeo.

---

## Rate Limiting per Connection

Token bucket per connection. Implementación real en `apps/worker/src/ws/rate-limiter.ts` (detalle en [references/rate-limiting.md](references/rate-limiting.md)). **Buckets verificados 2026-11-17:**

| Bucket (key = `msg.type`) | Capacity | Refill/sec |
|---------------------------|----------|-----------|
| `auth` (`AUTH_MESSAGE_BUCKET`, pre-auth) | 5 | 1 |
| `queue:join` | 3 | 1 |
| `queue:leave` | 3 | 1 |
| `duel:choose` | 2 | 1 |
| `pong:paddle_input` (exento del global) | 40 | 30 |
| `_default` (cualquier otro tipo) | 10 | 5 |
| `__global__` (60 msg/min, salvo exentos) | 60 | 1 |

Key rules:
- `MAX_VIOLATIONS = 3` → `ws.close(4003)` (persistent abuse)
- El bucket pre-auth existe porque cada mensaje pre-auth cuesta ECDSA + Redis + RPC; el cap global de 60/min también aplica ahí (auth **no** está exento)
- `GLOBAL_EXEMPT_TYPES` = solo `pong:paddle_input`: su régimen natural (30 Hz) es incompatible con 60 msg/min
- Max connections per IP: **3** (`MAX_CONNECTIONS_PER_IP`, default en `env-schema.ts`), en el upgrade handler; el slot se libera al autenticar (`releaseIpCapSlot`) o al cerrar, nunca ambos
- Max connections per address: 1 (session map, cierra la anterior con 4002)
- `WeakMap` for buckets — auto-cleanup when socket is GC'd
- **Multi-instance**: `WeakMap` is per-process. Con varias réplicas en Railway, los límites por conexión siguen siendo correctos (la conexión vive en una sola réplica), pero cualquier límite agregado por IP/jugador necesita Redis (sliding window o token bucket en Lua). Ver `redis-patterns` §Rate Limiting.
- ⚠️ **Los frames de control no se rate-limitan aquí**: `ws` responde los Ping automáticamente antes de que exista un mensaje de aplicación. Un flood de Ping se defiende con `ws >=8.23.0` + `maxPendingAutoPongs` (ver banner), no con este token bucket.

---

## On-Chain Event Subscription

Summary (deep dive in [references/ronin-event-subscription.md](references/ronin-event-subscription.md)):

The worker subscribes to `CryptoDuelsVault` events with **viem `watchContractEvent`** sobre un `publicClient` con transport `webSocket(wsUrl)` (`apps/worker/src/events/listener.ts`, `ws-manager.ts`):
- `DuelCreated`, `SkillDuelResolved`, `Deposited`, `Withdrawn`, … — la lista exacta vive en `apps/worker/src/events/types.ts`; no la dupliques de memoria

**Gotchas reales del transporte WS a Ronin** (verificado 2026-11-17 contra `apps/worker/src/operator/clients.ts`):
- **`viem`'s `webSocket()` transport NO soporta custom headers** — no hay `X-API-Key` en el handshake. La API key del provider va como **query param**, construida por `buildWsUrl()`; por eso el WS solo se crea si `RONIN_WS_URL` empieza por `wss://` y **la URL completa con la key nunca se loguea**
- Los límites (req/s, subs) son **del provider configurado**, no de Skynet — cifras autoritativas en `on-chain-event-listener`
- Fallback: polling HTTP con `getLogs` (chunks de 200 bloques en Ronin inclusive) cuando el WS cae
- Replay desde el último bloque procesado (checkpoint en Redis) al reconectar; eventos deduplicados por llave de log

Event → update internal state → `notifyPlayers()` to affected addresses.

> **Impacto en el fan-out**: un solo evento on-chain puede despertar a dos jugadores en instancias distintas del worker. El `SessionManager` es por proceso: si la sesión del peer vive en otra réplica, `notifyPlayer` devuelve `false` y el mensaje se pierde salvo que el broadcast pase por Redis pub/sub. Ver `event-driven-architecture` § cross-worker pub/sub (fail-closed).

---

## Graceful Shutdown

Secuencia real (`apps/worker/src/bootstrap.ts` → `createShutdownHandler`, default `DRAINING_SECONDS = 30`):

1. Parar productores de estado: reapers, tick de matchmaking, bot timers, balance monitor, `chessResolver`, clock ticker
2. `healthServer.setState('draining')` — readiness falla antes que liveness, para que el LB deje de mandar tráfico
3. `sessions.closeAll(CLOSE_CODES.SERVER_SHUTDOWN, 'Server shutting down')` — todos los clientes reciben **4009**
4. `heartbeat.stop()` (los timers son `unref()`, no bloquean)
5. `await nonceQueue.drain(20_000)` — no abandonar txs del operator
6. `eventListener.stop()` + `deliveryManager.clear()` + `stopAllBulkheads(10_000)`
7. `disconnectRedis()` → `wsServer.close()` → `healthServer.close()` + `closeIdleConnections()`
8. `shutdownTelemetry()` al final, después de parar todos los productores de spans

Railway manda **SIGTERM**, espera `drainingSeconds` y luego **SIGKILL**. El handler registra `process.once('SIGTERM')` **y** `process.once('SIGINT')`, y hay un **hard-exit watchdog** a `drainingSeconds - 2` s: si el drain cuelga, el proceso sale igual en vez de esperar el SIGKILL.

**Drain con sesiones abiertas**: `closeAll()` envía el close frame pero no espera el handshake de cierre; un cliente que no contesta queda hasta que el watchdog lo mata. Es aceptable — el cliente debe reconectar y re-autenticar (ver § Reconnect). Ninguna sesión abierta se migra entre instancias: el estado vive en Redis, no en el socket.

---

## Reconnect (Client-Side Guidance)

- **Exponential backoff with jitter**: `delay = min(baseDelay * 2^attempt + random(0, 1000), 30000)` — el jitter no es cosmético: sin él, un redeploy de Railway reconecta a miles de clientes en el mismo tick y el worker revive saturado de handshakes SIWE (cada uno con ECDSA + Redis + RPC)
- **Mandatory re-auth**: new connection = new SIWE nonce, new signature
- **Message queue**: buffer messages during disconnect, flush on reconnect
- **Max retries**: 10 attempts before showing error UI to the user
- **State recovery**: on reconnect, server sends current player state (queue position, active duel). El estado vive en Redis, así que una reconexión puede caer en **otra instancia** del worker — no asumas afinidad de proceso
- **Don't retry on 4009** (server shutdown) — wait for the deploy to complete
- **4002 `SESSION_REPLACED` no se reintenta**: significa que ya hay otra conexión viva para esa address. Un solo socket por jugador; un bucle de reconexión con la misma address produce 4002 en cascada y se percibe como kick

**Contrato de reconexión por close code** (el servidor define la semántica; el cliente la consume):

| Close code | ¿Reintentar? | Política |
|-----------|--------------|----------|
| `1006` / `1011` | Sí | backoff con jitter — red o crash |
| `1012` Service Restart | Inmediato | redeploy; esperar <5 s |
| `1013` Try Again Later | Sí | backoff largo, el servidor está saturado |
| `4001` AUTH_FAILED | Sí, con circuit breaker | 3 fallos → abrir circuito, no spamear firmas |
| `4002` SESSION_REPLACED | **No** | ya hay una sesión viva para esa address |
| `4003` RATE_LIMITED | Sí, **tras esperar** | backoff mínimo > refill del bucket; reintentar en bucle perpetúa el bloqueo |
| `4004` HEARTBEAT_TIMEOUT | **Sí** | red caída o socket zombi — es transitorio, no sanción |
| `4008` POLICY_VIOLATION | **No** | abuso persistente |
| `4009` SERVER_SHUTDOWN | Sí | tras el drain del deploy |
| `4010` AUTH_EXPIRED | Sí | re-auth SIWE completo antes de reintentar la acción |

> ⚠️ **Drift detectado en el cliente web (2026-11-17, fuera del alcance de esta skill)**: `apps/web/src/ws/lib/close-policy.ts` define `NO_RETRY_CLOSE_CODES = {4002, 4003, 4004, 4008}` y documenta **4004 como "anticheat violation — terminal"**, mientras el worker usa 4004 para `HEARTBEAT_TIMEOUT`. Efecto real: un hipo de red que dispara el heartbeat deja al jugador desconectado permanentemente hasta recargar, y el mismo set bloquea el reintento (legítimo) tras 4003. La tabla de arriba es la fuente de verdad del servidor; el `close-policy.ts` debe alinearse **con un cambio de código y su test**, no con una edición de esta skill.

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
- **Logueo de rechazos** — patron de probing puede indicar ataque dirigido (`ws:origin_rejected`, `ws:ip_limit`)
- **Segundo factor real disponible**: `Sec-WebSocket-Protocol` **no** está implementado (ver § Sub-Protocol Versioning) — no lo cuentes como capa activa. La defensa en profundidad hoy es: origin allow-list + SIWE en el primer mensaje + cap de conexiones por IP.
- **El slot de IP se libera al autenticar**: `releaseIpCapSlot()` devuelve el cupo pre-auth para que una NAT compartida no bloquee a usuarios legítimos; es idempotente y el handler de `close` no lo decrementa dos veces.

**Cross-ref**: ver `security-hardening-app` skill para CSP/CORS de la app web (Next.js), y `siwe-authentication` para defense-in-depth en auth layer.

---

## Sub-Protocol Versioning (NO implementado)

**Estado real (verificado 2026-11-17)**: el worker **no negocia sub-protocolo**. `rg 'Sec-WebSocket-Protocol|cryptoduels-v1' apps packages` no devuelve nada y `apps/worker/src/ws/server.ts` no pasa la opción `protocols`. La versión del contrato WS viaja en el envelope del mensaje (`v`), no en el handshake — ver `message-protocol-design`. **No añadas `Sec-WebSocket-Protocol` como defensa**: hoy no existe, y describirlo como aplicado es drift.

Si se adopta, la vía es la opción `protocols` del constructor de `WebSocketServer` (`ws` 8.22.0, [release](https://github.com/websockets/ws/releases/tag/8.22.0)):

```typescript
const wss = new WebSocketServer({
  noServer: true,
  perMessageDeflate: false,
  protocols: ["cryptoduels-v1"], // ws 8.22.0 — selecciona el primero que el cliente ofrezca
});
```

**Ojo con la firma**: `wss.handleUpgrade(request, socket, head, callback)` **no** acepta una lista de protocols — los protocols se declaran en el constructor, no en el upgrade. Un mismatch lo resuelve `ws` antes de emitir `connection`.

**Bumpear versión cuando**: cambio breaking en envelope, flow de auth (ej. SIWE → WebAuthn), o semántica de close codes. **NO bumpear** para `type` aditivos o campos opcionales en payloads.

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
| App-level ping/pong JSON **as the heartbeat** | Use WS protocol ping/pong (opcode 0x9/0xA) for liveness; app-level `{type:'ping'}` only measures latency |
| One connection per duel | One persistent connection per session |
| No auth timeout | 10s timeout, then `ws.close(4001)` |
| `JSON.stringify()` per player in broadcast | Stringify once, send to all |

---

## Reference Map

| Reference | Content | When to read |
|-----------|---------|-------------|
| [references/connection-lifecycle.md](references/connection-lifecycle.md) | AuthenticatedWebSocket interface, connection handler, session map, heartbeat, auth handler | Implementing connection/session code |
| [references/delivery-semantics.md](references/delivery-semantics.md) | correlationId ACK mechanism, client dedup, server retry, delivery guarantee details | Implementing reliable delivery |
| [references/siwe-auth-flow.md](references/siwe-auth-flow.md) | Complete SIWE handshake, nonce management, `viem/siwe` API | Implementing auth |
| [references/ronin-event-subscription.md](references/ronin-event-subscription.md) | Ronin WS RPC, event filters, polling fallback, replay | Implementing event listener |
| [references/rate-limiting.md](references/rate-limiting.md) | Token bucket full impl, upgrade handler with IP limits | Implementing rate limiting |
| [references/game-state-sync.md](references/game-state-sync.md) | VRF games event flow, skill games 60Hz/20Hz bidirectional sync, bandwidth budgets | Implementing skill-game sync (Pong/Chess) |
| [references/security-hardening.md](references/security-hardening.md) | Zod safeParse, server authority, constant-time SIWE compare, uniform auth errors, consistent timing | Implementing message validation or auth hardening |
| `api-patterns` skill | Message types and formats (join_queue, duel_matched, etc.) | Defining handlers |
| `state-machine-patterns` skill | Worker mirror, side effects, notifyPlayers integration | Integrating state with WS |
| `idempotency-patterns` skill | VRF callback handler, nonce queue, mutex | Processing on-chain events |
| `docs/product/SPEC.md` section 6 | Backend worker spec, in-memory queues, SIWE | General reference |
| `docs/product/ARCHITECTURE.md` | Trust model, crash recovery, security rules | General reference |

## Security Hardening (Injection + Timing)

Every inbound WS message is untrusted input. Layered defense:

1. **Mandatory Zod `safeParse`** on all inbound messages. Inválido → envelope `WsErrorCode.INVALID_MESSAGE` (`4002`) + `sendError`, y **solo** `ws.close(4003)` al llegar a `MAX_VIOLATIONS` (3). Nunca `.parse()` (throws), nunca `.passthrough()`, nunca un close code de transporte para un fallo de payload. Usa `treeifyError`/`flattenError` (via `formatZodErrorTree`) para logs, no el deprecado `flatten`/`format`.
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
| 3 | Meter la API key del provider en un header del WS | viem `webSocket()` **no soporta custom headers**: el handshake se rechaza o se ignora en silencio | Key como query param vía `buildWsUrl()` y **nunca** loguear la URL completa |
| 4 | No invalidar nonce después de auth exitoso | Replay attack: reusar firma SIWE | Eliminar nonce del Map tras verificación |
| 5 | Confiar resultado de WS para UI final | Backend/WS no es fuente de verdad | Siempre verificar contra evento on-chain `DuelResolved` |
| 6 | Sin heartbeat ping/pong activo | Sockets en TCP `CLOSE_WAIT` acumulan memoria sin límite — documentado abr-2026 a ~14 MB/s hasta >24 GB | Servidor-iniciado cada 30s, `isAlive` flag, close `4004` + `terminate()` a 1s (§ Heartbeat) |
| 7 | Asumir que el rate limiter frena un flood de frames **Ping** | Los control frames no pasan por el token bucket: el peer pausa reads, el servidor acumula Pongs auto y termina en OOM | `ws >=8.23.0` + `maxPendingAutoPongs` ([release](https://github.com/websockets/ws/releases/tag/8.23.0)) |
| 8 | Cliente que nunca completa SIWE | Ocupa un slot pre-auth y RAM hasta el timeout; una NAT con varios de esos bloquea a usuarios legítimos | Timeout de 10s → `close(4001)`; el slot se libera al autenticar (`releaseIpCapSlot`) o al cerrar, nunca dos veces |
| 9 | Usar un ping JSON de aplicación como heartbeat | No reinicia `isAlive`: el servidor mata la conexión con 4004 aunque el cliente "pingue" | Heartbeat solo de protocolo; si necesitas latencia, mídela con un mensaje de aplicación aparte |

### Advisories `ws` — estado contra el pin `^8.23.0` (resuelve 8.23.1, 2026-12-01)

| Advisory | Severidad | Afecta | Fix | Estado |
|----------|-----------|--------|-----|--------|
| [GHSA-37g9-w4hg-h9qr](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr) — DoS memory-exhaustion por ping-flood (Pongs auto en buffer) | High (7.5) | `>=8.0.0 <8.23.0` | 8.23.0 (2026-11-12) | Mitigado — pin `^8.23.0` + `maxPendingAutoPongs: 10` |
| [GHSA-96hv-2xvq-fx4p](https://github.com/advisories/GHSA-96hv-2xvq-fx4p) / CVE-2026-48779 — DoS por fragmentos mínimos | High | `<8.21.0` | 8.21.0 (2026-05) | Mitigado — no alcanza al pin actual |
| [GHSA-58qx-3vcg-4xpx](https://github.com/advisories/GHSA-58qx-3vcg-4xpx) / CVE-2026-45736 — memoria sin inicializar en `close()` con `TypedArray` como reason | Moderate | `<8.20.1` | 8.20.1 (2026-05) | Mitigado — no alcanza al pin actual |

Sin advisories publicados nuevos que alcancen 8.23.x ([fuente](https://github.com/websockets/ws/security/advisories?state=published)). Regla invariable: `close()` siempre con `reason` `string` (nunca `TypedArray`) y codes uint16 1000-4999.
