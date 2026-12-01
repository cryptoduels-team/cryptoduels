---
name: message-protocol-design
description: >-
  WebSocket message protocol design for CryptoDuels. Message envelope
  (type, v, correlationId, payload), request/response over WS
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

> **Refresh 2026-11-17 (familia "WebSocket y protocolo")** — los códigos de error, los códigos de cierre y el heartbeat que documentaba esta skill no existían en el código. Corregidos contra `packages/shared/src/types/ws-error-codes.ts`, `apps/worker/src/ws/close-codes.ts` y `apps/worker/src/ws/heartbeat.ts`; el catálogo se ha reescrito desde `apps/worker/src/ws/schemas.ts` y `packages/shared/src/types/message-server.ts` (§ Message Catalog).
>
> **Seguridad — `ws` DoS por ping-flood: el piso seguro es ≥ 8.23.0.** Pin del repo `^8.23.0` (`apps/worker/package.json`), lockfile `8.23.0`; latest es `8.23.1` (2026-11-27, dentro del rango del pin; sin breaking changes — bug fixes de parsing: window bits no RFC-7692, buffers cross-realm, `Sec-WebSocket-Version` ABNF, [release 8.23.1](https://github.com/websockets/ws/releases/tag/8.23.1)). El worker ya corre la versión fijada de **GHSA-37g9-w4hg-h9qr** (High, CVSS 7.5, afecta <8.23.0): un peer inunda con frames **Ping** mientras deja de leer, el receptor acumula los **Pong** automáticos y muere por OOM ([advisory](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr), [release](https://github.com/websockets/ws/releases/tag/8.23.0)). El fix añade `maxPendingAutoPongs` (default 60, agotado el límite se termina la conexión, error `WS_ERR_TOO_MANY_BUFFERED_PARTS`) ([doc/ws.md](https://github.com/websockets/ws/blob/master/doc/ws.md)). Sin breaking changes. Regla: **nunca bajar el pin por debajo de 8.23.0**; si algún deploy corre una versión vulnerable, mitigar con `autoPong: false` o rate-limit + heartbeats (§ Control frames). La matriz de versiones de `ws` es propiedad de **`ws-protocol`**; aquí solo se afirma el pin del repo y el advisory que toca a este protocolo.
>
> **Se retira un CVE falso.** La iteración anterior afirmaba "CRÍTICO: CVE-2023-54404 — Zod ≤ 4.6.5, memory exhaustion vía `z.array()` sin `.max()`". Ese registro está **REJECTED** en el CNA (sin descripción ni producto afectado, [`cveawg`](https://cveawg.mitre.org/api/cve/CVE-2023-54404)): no es una vulnerabilidad de Zod y desaparece del skill. La regla `.max(N)` en todo `z.array()` de frontera se mantiene como diseño defensivo, sin atribuirle un CVE.
>
> **Verificado 2026-12-01** contra el código del repo (ruta citada en cada sección) y contra fuentes primarias: advisory GHSA-37g9-w4hg-h9qr, releases y `doc/ws.md` de `ws`, RFC 6455, OWASP WebSocket Security Cheat Sheet, `zod.dev`, registry npm. `zod` latest `4.6.7` == pin `^4.6.7`; `ws` latest `8.23.1` (2026-11-27) cubierto por el pin `^8.23.0` (lockfile `8.23.0`); `jose` pin `6.2.15`, latest `6.2.17` (búsqueda de advisories **no concluyente** en la ejecución de 2026-11-17: no se afirma que no existan). Historial: 2026-12-01 (`ws` latest corregido a `8.23.1`), 2026-11-24 (pin `ws` corregido a `^8.23.0` + advisory formal), 2026-11-17 (códigos de error, cierre, heartbeat), 2026-07 (ws 8.21 DoS), 2026-05 (modos de compatibilidad, pipelining, trace context).

# WebSocket Message Protocol Design

## Protocol Overview

CryptoDuels uses **JSON over WSS** for all frontend ↔ worker communication. No Socket.IO — raw `ws` library. Every message follows a standard envelope; the `type` field is the discriminator for routing.

```
Client                          Worker
  │──── JSON text frame ────────▶│
  │     { type, v?, correlationId?, payload }
  │                               │ JSON.parse → safeParse → route by type → handler
  │◀─── JSON text frame ─────────│
  │     { type, correlationId?, payload }
```

**Why JSON over binary (MessagePack/Protobuf):** CryptoDuels messages are small (< 4KB), low-frequency (human-paced duels), and need human-readable debugging. JSON adds < 1ms overhead per message — irrelevant at this scale. Binary formats add schema complexity without measurable benefit.

## Message Envelope

Every message — inbound or outbound — uses this envelope. Hay tres catálogos vivos y **divergen a propósito**: `packages/shared/src/schemas/ws-messages.ts` (contrato compartido + subset commit-reveal), `apps/worker/src/ws/schemas.ts` (el gate real de entrada del worker) y `packages/shared/src/types/message-server.ts` (tipos outbound que consume el frontend). Unificarlos es un cambio de protocolo, no una dedupe (ver `odd/tasks/structural-debt.md` L7 y `data-validation-patterns` §5):

```typescript
import { z } from 'zod';

// packages/shared/src/schemas/ws-messages.ts — validadores reales
export const CorrelationId = z.string().trim().min(1).max(64).refine(
  (val) => uuidPattern.test(val) || isUlid(val),
  { message: 'must be a valid UUID (with or without hyphens) or a ULID (26-char Crockford base32)' },
);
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
| `type` | `string` | Yes | Discriminador `z.discriminatedUnion` (O(1)). Namespaced `dominio:acción`: `queue:join`, `chess:move`, `pong:paddle_input` |
| `v` | `number` | No (default 1) | Protocol version integer. `z.number().int().min(1).default(1).optional()` |
| `correlationId` | `string` | No | Idempotencia + pairing request/response. **No es solo ULID**: el gate del worker usa `CorrelationId`, que acepta UUID (con o sin guiones) o ULID, 1–64 chars. Dedup Redis `SET NX` con clave `playerId:correlationId`, TTL 5 min |
| `payload` | `object` | Varies | Message-specific payload. Wire field is `payload` (not `data`) |

**No existe `ts` en el envelope.** Los tiempos viven dentro de cada `payload` y solo cuando el mensaje los necesita (`expiresInMs`, `timeoutMs`, `whiteTimeMs`, `gracePeriodMs`). Ejemplos de este documento con `ts` en el envelope son legacy y no se implementan.

## Message Catalog — Inbound (Client → Server)

Fuente de verdad del gate: `apps/worker/src/ws/schemas.ts` → `ClientMessageSchema` (`z.discriminatedUnion('type', …)`, 15 variantes), que reutiliza `CorrelationId`, `SiweAuthPayloadSchema` y `SKILL_GAME_TYPE` de `packages/shared`.

| `type` | Payload real | Respuesta |
|--------|--------------|-----------|
| `auth:siwe` | `{ message ≤2048, signature ≤256 }` | `auth:success` \| `auth:error` |
| `auth:resume` | `{ token: 64 hex }`, opcional `lastSeq ≥ 0` | `auth:success` (nuevo `resumeToken`) \| `auth:error` |
| `queue:join` | `{ tier: 1..6, gameType?: 3 \| 4 }` | `queue:joined` |
| `queue:leave` | `{}` | `queue:left` (payload opcional) |
| `duel:choose` | `requestId` **top-level** (1-64 chars) + `{ duelId: decimal, choice: CARA \| CRUZ, timestamp }` | `duel:choice_made` |
| `chess:move` / `chess:resign` / `chess:draw_offer` / `chess:draw_accept` | movimientos y acciones de ajedrez | `chess:*` |
| `pong:paddle_input` / `pong:resign` | input de pong (30 Hz, bucket propio) | `pong:state_snapshot` |
| `commit:submit` / `reveal:submit` | commit-reveal de skill games | `duel:committed` / `duel:revealed` |
| `ack` | `{ correlationId }` | ninguno — cierra el retry de `match:found` |
| `ping` | `{}` | `pong` |

> `requestId` es una **segunda** clave de idempotencia, no un alias de `correlationId`: solo `duel:choose` la exige (top-level, 1-64 chars, recomendado UUIDv7) y el worker deduplica por `playerId:requestId` con Redis `SET NX PX`, aparte del dedup por `playerId:correlationId`.
>
> `duel:cancel` existe **solo** en `packages/shared/src/schemas/ws-messages.ts`: el gate del worker no lo incluye, así que hoy cae en `INVALID_MESSAGE` (4002). No lo documentes como disponible hasta que `ClientMessageSchema` lo acepte.

## Message Catalog — Outbound (Server → Client)

Fuente: `packages/shared/src/types/message-server.ts` (`ServerMessage`). La columna `correlationId` refleja el que el tipo declara **explícitamente** — el retry y el `ack` dependen de esa distinción.

| `type` | `correlationId` | Payload |
|--------|-----------------|---------|
| `auth:success` | sí | `{ address, resumeToken? }` |
| `auth:error` | no (nivel conexión) | `{ code, reason }` |
| `queue:joined` | sí | `{ tier, position (1-based), gameType? }` |
| `queue:left` | no | `{ tier, gameType? }` opcional — ausente en ack idempotente |
| `queue:timeout` | no | `{ tier, gameType? }` — max-wait agotado |
| `queue:position_update` / `queue:heartbeat` | no (push) | `{ position }` / `{ queueDepth }` (cada 5 s) |
| `match:pending` | no (push) | `{ gameType, tier }` — esperando `DuelCreated` on-chain |
| `match:commit_required` | no | `{ role: 'creator'\|'joiner', opponent, gameType, tier, expiresAt (s), expiresInMs (alias deprecado) }` |
| `match:found` | **sí, exige `ack`** | `{ duelId, opponent, gameType, entryAmount }` — el server reintenta 3× cada 5 s |
| `duel:resolving` | no | `{ duelId }` |
| `duel:resolved` | sí | `{ duelId, seed, winner, gameType, resolutionSource?: 'vrf'\|'fallback' }` |
| `duel:cancelled` / `duel:vrf_timeout` | sí | `{ duelId, reason }` / `{ duelId, reason, action, message }` |
| `duel:force_cancelled` | no | `{ duelId, reason: 'emergency'\|'expired' }` |
| `duel:choice_required` / `duel:choice_made` | required sí / made no | `{ duelId, chooser, timeoutMs }` / `{ duelId, choice, wasManual }` |
| `chess:game_start` / `chess:game_over` | sí | `{ duelId, color, opponentAddress, timeMs }` / `{ duelId, winner, reason, replayHash }` |
| `chess:move_made` / `chess:draw_offered` / `chess:opponent_disconnected` | no | `{ duelId, move, fen, whiteTimeMs, blackTimeMs }` / `{ duelId, by }` / `{ duelId, gracePeriodMs }` |
| `pong:game_start` / `pong:state_snapshot` / `pong:score_update` / `pong:game_over` / `pong:opponent_*` | según variante | estado y marcador del juego |
| `matchmaking:stats` | no (broadcast) | stats del lobby |
| `error` | sí cuando responde a una request | `{ code }` (+ `message?`) |
| `pong` | no | `{}` |

Todos los `duelId`, `intentId`, `entryAmount` y `seed` viajan como **string decimal** de un `bigint` (§ JSON Serialization). El catálogo commit-reveal de `packages/shared/src/schemas/ws-messages.ts` (`duel:committed`, `opponent:committed`, `duel:revealed`, `timeout:claimed`, `duel:committed:resolve`) no forma parte de `ServerMessage`: es el subset que consume el motor de commit-reveal.

## Request/Response Pattern

Client sends a message with `correlationId` set (UUID o ULID; el envelope compartido sí exige ULID, el gate del worker acepta ambos — ver § Message Envelope). Server echoes the same `correlationId` in its response. Client matches response to pending request via the `correlationId` map.

```
Client                            Worker
  │─── { type:"queue:join",        │
  │      correlationId:"019ab…", payload:{ tier:1 } } ──▶│
  │                                 │ safeParse → dedup → handler
  │◀─── { type:"queue:joined",     │
  │       correlationId:"019ab…", payload:{ tier:1, position:2 } } ──│
```

Rules:
- Client sets a **10-second timeout** per request. No response → reject promise → show error.
- Server **echoes** `correlationId` only on responses that the type declares as correlated (`queue:joined`, `match:found`, `duel:resolved`, `chess:game_start`, …). Push events (`queue:position_update`, `duel:resolving`, `chess:move_made`) deliberately carry none: a retry arriving after the terminal event would corrupt UI state.
- `match:found` is the exception that proves the rule: it carries `correlationId` and the client MUST reply `{ type: 'ack', correlationId }`; the server retries up to 3× every 5 s.
- Dedup is keyed `playerId:correlationId` in Redis (`SET NX`, 5 min TTL), so a reconnect that replays the same request returns the cached outcome instead of double-processing.
- Implementación: `apps/web/src/ws/hooks/useWebSocket.ts` (dos `Map` en refs: pendientes y timers). No existe ninguna clase `CorrelationManager` — ver `references/protocol-catalog.md` § Pairing en el cliente.

### Pipelining (parallel requests)

WebSocket is full-duplex — do NOT serialize HTTP-style. Multiple in-flight requests with distinct `correlationId`s are explicitly supported and should be the default for independent operations.

```ts
// GOOD — fire in parallel, await all
const [auth, queue, stats] = await Promise.all([
  ws.request('auth:siwe', { message, signature }),
  ws.request('queue:join', { tier: 1 }),
  ws.request('matchmaking:stats', {}),
]);

// BAD — sequential round-trips waste the persistent connection
await ws.request('auth:siwe', { message, signature });
await ws.request('queue:join', { tier: 1 });
```
El pairing del cliente MUST tolerar respuestas fuera de orden — nunca asumas FIFO: en `useWebSocket.ts` el match es por `correlationId` en `pendingRequestsRef`, no por orden de llegada, y no hay cap de in-flight (un cap de 10 era ficción de una iteración anterior). **Con miles de concurrentes, el serializado por jugador lo pone el servidor, no el cliente**: `MessageSerializer` (`apps/worker/src/ws/message-serializer.ts`) encadena promesas por `playerId` — dos mensajes del mismo jugador nunca se procesan en paralelo, y jugadores distintos sí. Pipelining entre jugadores es gratis; paralelismo dentro de un jugador no existe por diseño.

## Fire-and-Forget vs Request/Response

| Pattern | Messages |
|---------|----------|
| **Client request** (debe llevar `correlationId` para dedup) | `queue:join`, `duel:choose`, `chess:move`, `commit:submit`, `reveal:submit`, `ack` |
| **Server push** (sin `correlationId`, unsolicited) | `queue:position_update`, `queue:heartbeat`, `queue:timeout`, `match:pending`, `match:commit_required`, `duel:resolving`, `duel:force_cancelled`, `chess:move_made`, `chess:draw_offered`, `chess:opponent_disconnected`, `matchmaking:stats` |
| **Response only** (echoes `correlationId`) | `auth:success`, `queue:joined`, `match:found`, `duel:resolved`, `duel:cancelled`, `duel:vrf_timeout`, `duel:choice_required`, `chess:game_start`, `chess:game_over`, `error` (when replying to request) |

Server-initiated events are always fire-and-forget. The client must handle them via event listeners, not awaited promises.

## Versioning Strategy

The `v` field in the envelope is an integer, currently `1`. **Ningún handler lee `v` todavía**: los schemas lo aceptan (`z.number().int().min(1).default(1).optional()`) y se ignora. No hay gate de versión, ni rechazo, ni banner de "refresh" — quien lo implemente define el código de error, y **no puede ser `4010`**: ese número es `CONNECTION_THROTTLED` (§ Error Message Format).

| Change type | Action | Rationale |
|-------------|--------|-----------|
| Add optional field to existing `payload` | No version bump | Tolerant reader — el gate descarta claves desconocidas (ver abajo) |
| Add new `type` value | No version bump | Un tipo desconocido produce `error` 4002 (`INVALID_MESSAGE`) sin cerrar la conexión; el cliente lo ignora y sigue |
| Change existing field type or name | Bump `v` to `2` | Breaking — old clients cannot parse correctly |
| Remove existing field | Bump `v` to `2` | Breaking — old clients may depend on it |
| Remove existing `type` | Bump `v` to `2` | Breaking — old clients may send it |

**Migration window (aún no implementada):** durante un `v1 → v2` el worker aceptaría ambos durante 30+ días y después rechazaría `v:1` con un código nuevo del rango 4010-4019. Hoy no existe: si lo diseñas, el gate vive en `ClientMessageSchema`, no en cada handler.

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
- **Tolerant reader por defecto**: en Zod 4, `z.object()` descarta las claves desconocidas (strip). Ni el worker ni `packages/shared` usan `.strictObject()` ni `.looseObject()`, así que un campo extra de un cliente nuevo se ignora en silencio y no rompe el parse — es justo lo que hace barato el rolling deploy. No añadas `.strict()` a un schema de frontera sin bump de `v`.
- **Renames require an alias period** — emit both `oldField` and `newField` in outbound for one full migration window, then drop `oldField` when bumping `v`.
- **Type widening is safe** (e.g. `number` → `number | string` for amounts), narrowing is breaking.
- **Lint in CI (propuesta, no existe hoy)**: no hay script de schema-diff en `scripts/`; el gate real es `pnpm type-check` sobre `ServerMessage`/`ClientMessage` más los tests de `schemas.test.ts`. Si se añade el diff, va ahí, no en prosa.

## Error Message Format

El wire real es mínimo: `sendError()` (`apps/worker/src/ws/send-messages.ts`) emite `{ type: 'error', payload: { code } }`. El tipo `ServerMessage` admite `message?: string`; **no existe `cid` en el payload** ni `ts` en el envelope, y hoy el `correlationId` de la request no se copia al error: si lo necesitas para pairing, es un cambio de protocolo, no un detalle de implementación.

Los códigos son un registro único, nunca literales: `WsErrorCode` en `packages/shared/src/types/ws-error-codes.ts`. El worker sigue usando strings internos (`ErrorCode` en `types/message.ts`) y los traduce en el borde con `ERROR_CODE_MAP`; ningún string llega al wire.

| Code | `WsErrorCode` | Cuándo |
|------|---------------|--------|
| `4000` | `PROTOCOL_ERROR` | Frame o JSON malformado (`INVALID_JSON`) |
| `4001` | `UNAUTHORIZED` | Token SIWE inválido o expirado |
| `4002` | `INVALID_MESSAGE` | Schema inválido, tipo desconocido, tier inválido, no es tu turno, dirección inválida |
| `4003` | `RATE_LIMITED` | Token bucket agotado (3 violaciones → close `4003`) |
| `4008` | `HEARTBEAT_TIMEOUT` | Heartbeat perdido |
| `4010` | `CONNECTION_THROTTLED` | Cap de conexiones por IP excedido |
| `4020` / `4021` / `4022` | `ALREADY_IN_QUEUE` / `ALREADY_IN_DUEL` / `NOT_IN_QUEUE` | Estado de matchmaking inconsistente |
| `4023` / `4024` / `4025` / `4026` | `QUEUE_FULL` / `INSUFFICIENT_BALANCE` / `COOLDOWN_ACTIVE` / `PAIRING_IN_PROGRESS` | Rechazos de `queue:join` |
| `4030` / `4031` | `AUTH_EXPIRED` / `AUTH_FAILED` | Sesión caducada en acción fund-critical / firma SIWE inválida |
| `4040` / `4041` / `4042` / `4043` / `4044` | `DUEL_NOT_FOUND` / `CHOICE_INVALID` / `CHOICE_TIMEOUT` / `CHESS_GAME_NOT_FOUND` / `PONG_GAME_NOT_FOUND` | Errores de duelo y carreras benignas de juego |
| `4500` | `INTERNAL_ERROR` | Fallo inesperado |

> **No existen** `4004 not_found`, `4011 rate_limited` ni `5000`/`5001 internal_error`/`rpc_unavailable`. Estaban inventados en la iteración anterior y se retiran. Un código nuevo se añade a `WsErrorCode` respetando los rangos documentados en la cabecera del archivo (4000-4009 protocolo, 4010-4019 mensaje, 4020-4029 matchmaking, 4030-4039 auth, 4040-4049 juego, 4500 interno).

### Close codes (registro distinto del de errores)

`apps/worker/src/ws/close-codes.ts` — rango 4000-4999 de aplicación (RFC 6455 §7.4.2). **Los mismos números significan otra cosa aquí**: no mezcles ambas tablas en el cliente.

| Code | Constante | Motivo |
|------|-----------|--------|
| `4001` | `AUTH_FAILED` | SIWE fallido, timeout de auth o re-validación fallida |
| `4002` | `SESSION_REPLACED` | Otra conexión con la misma address |
| `4003` | `RATE_LIMITED` | Rate limit persistente |
| `4004` | `HEARTBEAT_TIMEOUT` | Pong perdido |
| `4008` | `POLICY_VIOLATION` | Mensajes malformados persistentes |
| `4009` | `SERVER_SHUTDOWN` | Apagado graceful — el cliente reconecta |
| `4010` | `AUTH_EXPIRED` | Sesión > 30 min en acción fund-critical |

`1005`, `1006` y `1015` son códigos de estado reservados: **nunca** se envían manualmente, solo los reporta la API al leer un cierre (RFC 6455 §7.4.1).

## JSON Serialization Rules

WebSocket JSON cannot natively carry `BigInt`. All on-chain numeric values MUST be serialized as strings — y el formato del repo es **decimal string de un `bigint`**, no hex, ni siquiera para `duelId` o `seed` (lo dicen los tipos: `packages/shared/src/types/message-server.ts`, "Decimal string representation of bigint for JSON-safe wire format").

| Value type | Wire format | Example | Dónde |
|------------|-------------|---------|-------|
| USDC amount (6 decimals) | `string` raw units | `"10000000"` (= 10 USDC) | `entryAmount`, saldos |
| `duelId` (bigint) | `string` **decimal** | `"1042"` | `match:found`, `duel:resolved` |
| Deadline (unix seconds) | `number` | `1737921600` | `match:commit_required.expiresAt` |
| VRF seed (bigint) | `string` **decimal** | `"73829011…"` | `duel:resolved.seed` |
| Ethereum address | `string` `0x`+40 hex, **lowercase canónico** para identidad | `"0xabc…ef01"` | payloads y claves de matchmaking |
| Transaction hash | `string` hex | `"0xabc123…"` | logs y recibos |
| Duración / deadline | `number` ms | `expiresInMs: 60000` | payloads puntuales |
| Protocol version | `number` integer | `1` | envelope `v` |
| Queue position | `number` integer (1-based) | `3` | `queue:joined` |

**Direcciones**: la identidad se normaliza a lowercase (`normalizeAddress` en `packages/shared/src/validation/normalize-address.ts`), pero un input con casing mixto se valida antes con `getAddress` de viem contra su checksum EIP-55 — un checksum inválido se rechaza (`INVALID_ADDRESS` → wire `4002`). Lowercase o UPPERCASE no llevan checksum que verificar y se canonicalizan directamente.

**BigInt guard (worker)** — `JSON.stringify(msg, (_, v) => typeof v === 'bigint' ? v.toString() : v)`: un `bigint` suelto lanza `TypeError` y mata el proceso del worker (no la conexión), así que el guard es el borde, no una comodidad.

## Message Size Limits

| Direction | Limit | Enforcement |
|-----------|-------|-------------|
| Inbound (client → server) | 4 KB | `maxPayload: 4 * 1024` on WebSocketServer — `apps/worker/src/ws/server.ts` |
| Outbound (server → client) | 4 KB | Architectural limit — `duel:resolved` y `pong:state_snapshot` son los mayores |

Exceeding 4 KB inbound is a protocol violation: `ws` drops the frame with close `1009` before any JSON parsing. Legitimate client messages are < 2 KB.

### DoS defense at WebSocketServer level (`apps/worker/src/ws/server.ts`)

```typescript
const wssOptions = {
  noServer: true,
  maxPayload: 4 * 1024,      // 4 KB — control JSON only
  clientTracking: false,     // We manage sessions ourselves
  perMessageDeflate: false,  // CRIME/BREACH — ver nota OWASP abajo
  maxBufferedChunks: 1024,   // DoS: límite de chunks fragmentados antes de ensamblar
  maxFragments: 256,         // DoS: límite de fragmentos por mensaje
};
```

`maxPayload` drops oversized frames at the transport level with close code `1009`, before any JSON parsing. `maxBufferedChunks`/`maxFragments` (ws 8.21.0+) cubren el ataque de miles de fragmentos diminutos que pasan `maxPayload` pero inflan memoria durante el ensamblado.

**Compresión desactivada, por fuente primaria**: OWASP recomienda "Disable permessage-deflate compression unless specifically needed. Compression can introduce security vulnerabilities similar to CRIME/BREACH attacks where compression combined with secret data can leak information" ([cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html)). Para un juego P2P el throughput extra es irrelevante; `perMessageDeflate: false` es la configuración, no un workaround.

### Control frames: el vector que el rate limiter no ve

**El rate limiter de la aplicación no protege los control frames.** `checkRateLimit` (`apps/worker/src/ws/rate-limiter.ts`) corre sobre `msg.type` *después* de `JSON.parse`, dentro de `handlers.ts`; los frames **Ping/Pong/Close** los atiende la librería `ws` antes de tocar ese código. Un cliente que pase el origin allow-list — **incluso sin autenticarse** — puede inundar de Ping y no consume ni un token del bucket.

El pin del repo, `ws ^8.23.0`, ya corre la versión fijada de GHSA-37g9-w4hg-h9qr: `maxPendingAutoPongs` (default 60) acota la acumulación de Pong automáticos por conexión. El ataque solo reaparece si el pin baja de 8.23.0: un peer inunda con Ping mientras deja de leer y el servidor acumula los Pong automáticos hasta el OOM. **Coste por conexión × miles de conexiones concurrentes = el proceso muere mucho antes de que el heartbeat de 30 s reaccione**, y ocurre antes de cualquier autenticación ([advisory](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr), [release 8.23.0](https://github.com/websockets/ws/releases/tag/8.23.0)).

Salidas, en orden de preferencia:

1. **Mantener el piso ≥ 8.23.0** (hoy `^8.23.0`, latest `8.23.1` — [release 8.23.1](https://github.com/websockets/ws/releases/tag/8.23.1)) y fijar `maxPendingAutoPongs` explícito en `wssOptions` solo si se quiere umbral menor que el default 60. Sin breaking changes ([release](https://github.com/websockets/ws/releases/tag/8.23.0), [doc/ws.md](https://github.com/websockets/ws/blob/master/doc/ws.md)).
2. Si algún despliegue corre una versión vulnerable (<8.23.0): `autoPong: false` en `wssOptions` y responder los Ping de **aplicación** en el handler (`handlers.ts` case `'ping'`). El servidor sigue iniciando sus propios pings de heartbeat; los navegadores no envían Ping de protocolo, así que no se rompe ningún cliente real. Es la mitigación que documenta el propio release.
3. Rate-limit sobre el evento `'ping'` del socket como cinturón adicional, nunca como única defensa.

## Heartbeat Protocol

El heartbeat es **servidor-iniciado y de nivel protocolo** (`apps/worker/src/ws/heartbeat.ts`), no un `ping` JSON del cliente:

```
Worker cada 30 s                  Client
  │──── Ping (control frame) ────▶│   (el navegador responde Pong solo, RFC 6455 §5.5.3)
  │◀─── Pong (control frame) ─────│
  │                                │
  │ isAlive === false (1 pong perdido):
  │── close(4004, 'heartbeat timeout') ──▶│
  │── terminate() a los 1 s si sigue abierto ──▶│
```

- **Worker**: recorre `SessionManager` cada `HEARTBEAT_INTERVAL_MS = 30_000`, marca `isAlive = false` al pingar y un Pong lo devuelve a `true`. Un solo pong perdido cierra.
- Cierra con `4004` (`CLOSE_CODES.HEARTBEAT_TIMEOUT`) y programa `ws.terminate()` a `1_000` ms: margen para que el navegador procese el close frame (RFC 6455 §5.5.1) sin dejar sockets colgados en `CLOSING`.
- `terminate()` destruye el socket de inmediato; `close()` inicia un handshake con `closeTimeout` (default 30 s). Heartbeat → `terminate()`; apagado graceful → `close(4009)`.
- **No hay timeout de 60 s ni close `4008`**: `4008` es `POLICY_VIOLATION` y el timeout por pong perdido es 30 s + 1 s (§ Close codes).
- El cliente (`apps/web/src/ws/hooks/useWebSocket.ts`) además manda `{ type: 'ping' }` de aplicación y el worker responde `{ type: 'pong' }`: es un echo de liveness del cliente, **independiente** del heartbeat de protocolo. Ese mensaje sí pasa por el rate limiter.
- **Client reconnect** on any unexpected close: exponential backoff starting at 1s, cap at 30s.

## Session Resumption & Re-Auth

No existe renovación in-band de token: `auth_renew_required` / `auth_renew` / `auth_renewed` no están en el protocolo. Lo que sí hay:

| Mecanismo | Implementación | Wire |
|-----------|----------------|------|
| Resume tras reconexión | `apps/worker/src/ws/resume-tokens.ts` | `auth:resume { token: 64 hex }`, opcional `lastSeq` |
| Re-validación periódica | `apps/worker/src/ws/reauth.ts`, cada 30 min | ningún mensaje: `close(4001, 'Session expired')` si la sesión desapareció o es más vieja que 2 intervalos |
| Re-validación fund-critical | `apps/worker/src/ws/handlers.ts` (`FUND_CRITICAL_TYPES`) | `error { code: 4010 }` + `close(4010, 'Session expired - re-auth required')` |

Reglas del resume token:
- El server lo emite en `auth:success` como `resumeToken` (32 bytes en hex = 64 chars). **Single-use**: Redis `GETDEL` sobre `SHA-256(token)`; el plaintext nunca toca Redis y el TTL es 900 s.
- Si Redis no está disponible, `issue()` devuelve `null`: `auth:success` sale sin `resumeToken` y el cliente debe hacer SIWE completo. Fail-closed, nunca fail-open.
- `lastSeq` pide replay de lo perdido durante la desconexión (ver `apps/worker/src/ws/delivery-manager.ts`). Si no se envía, no hay replay.
- Un `auth:resume` fallido termina en `auth:error` **sin `correlationId`**: los errores de auth son de conexión, no de request. El cliente reconecta y firma SIWE de nuevo.
- Cross-ref: `siwe-authentication` skill for nonce + signature mechanics.

## Trace Context Propagation (optional — no implementado)

Hoy no existe: no hay campo `tc` en ningún schema ni en `ServerMessage`. La propuesta sigue siendo válida para OpenTelemetry, porque los frames WS no llevan headers:

```ts
interface Envelope<T> {
  type: string;
  v?: 1;
  correlationId?: string;
  tc?: { traceparent: string; tracestate?: string }; // W3C trace-context
  payload: T;
}
```

- **Worker**: extraer `tc` en el gate, abrir el span con ese parent e inyectar el `tc` saliente. Mientras no exista, el correlato es el `correlationId` en `enrichContext()` (`handlers.ts`) y `traceparent` solo via el logger.
- **Sampling**: 1% en producción, 100% en staging — por debajo de 1 ms de overhead por mensaje.
- **Privacy**: `tc` NO lleva PII ni correlationIds fuera del estándar de traza.

## Performance: Serialize Once, Send Many

`sendMessage()` (`apps/worker/src/ws/send-messages.ts`) hace `JSON.stringify(payload)` en cada envío. Para mensajes puntuales da igual; para un fan-out con **el mismo cuerpo** el stringify domina el coste.

El caso real del repo es `StatsBroadcaster` (`apps/worker/src/ws/stats-broadcaster.ts`): cada 5 s construye un `matchmaking:stats` idéntico y lo pasa por `notifyPlayer()` para cada sesión — N `JSON.stringify` del mismo objeto, cada 5 s, con miles de jugadores conectados. Ese es el punto donde serializar una vez y reutilizar el string paga:

```ts
// GOOD — un stringify para todos los destinatarios
const body = JSON.stringify(statsMsg);
for (const [address, ws] of this.sessions.entries()) {
  if (ws.readyState === WebSocket.OPEN) ws.send(body);
}

// BAD — re-serializa por destinatario
for (const [address, ws] of this.sessions.entries()) this.sessions.notifyPlayer(address, statsMsg);
```

**La personalización es la norma en los mensajes críticos**: `match:found` y `chess:game_start` llevan campos que difieren por jugador (`opponent`, `color`) y cada destinatario necesita su propio `correlationId` para el `ack`. `duel:resolved` sí es idéntico para los dos, pero pasa por `DeliveryManager` con reintento por jugador: serializar una vez ahí es optimización prematura hasta que el perfil lo pida.

## Schema Validation at the Boundary

**Principle:** validate inbound messages at the WS adapter layer — the moment the raw frame arrives — before dispatching to any domain handler. Never pass unvalidated data into the business logic layer.

```
ws.on('message', rawFrame)
        │
        ▼
  [WS Adapter] ← JSON.parse (try/catch) → ClientMessageSchema.safeParse (boundary)
        │
        ├─ success → dedup por correlationId → dispatch to domain handler (payload is typed)
        └─ failure → error 4000/4002 al cliente y rateLimitViolations++; a las 3 violaciones, close(4003)
```

Domain handlers (matchmaking, duel orchestration) receive fully-typed, validated objects. They must NEVER call `safeParse` or `JSON.parse` — that is the adapter's responsibility (`apps/worker/src/ws/handlers.ts`).

**Un JSON malformado no cierra la conexión**: cuenta como violación. `MAX_VIOLATIONS = 3` (`apps/worker/src/ws/rate-limiter.ts`), compartido con los fallos de schema — un cliente roto se cae a la tercera, no a la primera.

### Inbound discriminated union (Zod 4) — actual codebase pattern

El gate vive en `apps/worker/src/ws/schemas.ts` y solo toma de `packages/shared/src/schemas/ws-messages.ts` los validadores que son contrato común (`CorrelationId`, `SiweAuthPayloadSchema`, `SKILL_GAME_TYPE`).

```typescript
// apps/worker/src/ws/schemas.ts — forma real, no inventada
const optionalCorrelationId = CorrelationId.optional(); // UUID o ULID, 1-64 chars

export const QueueJoinSchema = z.object({
  type: z.literal('queue:join'),
  correlationId: optionalCorrelationId,
  payload: z.object({
    tier: z.number().int().min(1).max(6),
    gameType: SKILL_GAME_TYPE.optional(), // z.literal(readonlyTuple) → 3 | 4 (CHESS | PONG)
  }),
});

export const ClientMessageSchema = z.discriminatedUnion('type', [
  AuthMessageSchema, QueueJoinSchema, QueueLeaveSchema, DuelChooseSchema,
  AckSchema, PingSchema, ChessMoveSchema, ChessResignSchema, ChessDrawOfferSchema,
  ChessDrawAcceptSchema, PongPaddleInputSchema, PongResignSchema,
  CommitSubmitSchema, RevealSubmitSchema,
]);
```

> `z.discriminatedUnion` is O(1) vs O(n) `z.union` — it reads the `type` key first and branches directly. Siempre que el discriminador sea un literal string.
>
> **Cambios de Zod 4.4 que sí tocan un catálogo de mensajes** (verificados en el [release v4.4.0](https://github.com/colinhacks/zod/releases/tag/v4.4.0)):
> - `.merge()` **lanza** si el receptor tiene refinements (antes producía comportamiento ambiguo) → usa `.extend({ … })`, que es lo que hacen los schemas del repo.
> - Una propiedad con `z.undefined()` ahora es **obligatoria**: la clave debe estar presente (el valor puede ser `undefined`). Si querías "campo ausente", elimínalo del objeto.
> - Hardening de prototype pollution: las rutas catchall de objetos saltan las claves `__proto__` ([PR #5898](https://github.com/colinhacks/zod/pull/5898)).
> - Los `.refine()`/`.transform()` sobre una variante de la unión no se aplican como esperas: si un mensaje necesita normalización, hazla en `payload` antes de la unión, no después.

### safeParse in the WS handler (worker)

```typescript
// apps/worker/src/ws/handlers.ts — ruta real de producción
const result = ClientMessageSchema.safeParse(parsed);
if (!result.success) {
  ws.rateLimitViolations++;
  logger.warn('ws:invalid_message', { address: ws.address, errors: formatZodErrorTree(result.error) });
  sendError(ws, 'INVALID_MESSAGE');          // wire: { type:'error', payload:{ code: 4002 } }
  if (ws.rateLimitViolations >= MAX_VIOLATIONS) ws.close(CLOSE_CODES.RATE_LIMITED, 'Rate limit exceeded');
  return; // el mensaje NO se despacha; la conexión sobrevive hasta la 3ª violación
}
```

**Importante para no escribir código fantasma**: `z.compile()` **no está en producción** en este repo. Existe un test de equivalencia (`packages/shared/src/schemas/ws-messages.compile.test.ts`) que garantiza que compilar no cambia datos ni issues, lo que deja la puerta abierta a activarlo — pero hoy el worker llama a `ClientMessageSchema.safeParse` directamente.

Si se activa, la regla del [doc oficial de AOT](https://zod.dev/compile) es compilar **el schema final**, porque los métodos derivados (`.refine()`, `.extend()`, `.optional()`) devuelven schemas sin compilar:

```typescript
const CompiledInbound = z.compile(ClientMessageSchema); // módulo, una vez
// .validate() (zod 4.6.0) es "hasta 35x más rápido que .safeParse().success" SOBRE un schema compilado
if (!CompiledInbound.safeParse(parsed).success) { /* ... */ }
```

Rules:
- `safeParse`, NEVER `parse` — do not throw in the message handler.
- Compilar (o no) es una decisión de rendimiento, no de corrección: el resultado debe ser idéntico, y eso es lo que fija el test de equivalencia.
- `z.validate(schema, input)` devuelve `boolean` sin construir el `ZodError`; úsalo solo cuando no necesites el detalle para el cliente (aquí sí lo necesitas para el log: `formatZodErrorTree`).
- A las 3 violaciones se cierra con `4003` (close code), no con `1008` ni `4010`.

### Standardized error envelope

Todas las validaciones fallidas salen por el mismo camino, `sendError()` (`apps/worker/src/ws/send-messages.ts`), que mapea el `ErrorCode` interno a `WsErrorCode`:

```typescript
// Wire real — sin ts, sin cid, sin message obligatorio:
{ type: 'error', payload: { code: 4002 } }
```

No hay `createErrorMessage()` ni factory de errores: no la inventes. El `correlationId` no se copia al error hoy (§ Error Message Format).

### Brand types (high-value boundaries)

Los brands viven en `packages/shared/src/types/brands.ts`, no en `schemas/ws-messages.ts`:

```typescript
export const DuelIdSchema  = z.string().regex(/^0x[0-9a-fA-F]{64}$/, 'Invalid DuelId (bytes32)').brand<'DuelId'>();
export const AddressSchema = z.string().regex(ADDRESS_PATTERN).refine(isCanonicalAddress, 'Invalid EIP-55 checksum').brand<'Address'>();
export const AmountSchema  = z.bigint().positive('Amount must be positive').brand<'Amount'>();
```

> ⚠️ **Dos formas de `duelId` conviven y no son intercambiables**: el brand `DuelId` es `bytes32` hex (`0x` + 64), pero el `duelId` que viaja por WS es el **decimal string de un `bigint`** (§ JSON Serialization). Al pasar del mensaje al contrato se convierte con `BigInt(msg.payload.duelId)`, no se reutiliza el brand.

Factory functions that accept `DuelId` reject a plain `string` at compile time, preventing argument-order bugs. Cost: `parseDuelId(raw)` once at the boundary — normalmente donde llega el evento on-chain.

## Reference material

El contenido de profundidad de este documento vive en [`references/anti-patterns.md`](references/anti-patterns.md): Anti-Patterns, Reference Map.
