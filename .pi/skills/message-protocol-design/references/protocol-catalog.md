# Protocol Catalog — derivado del código

> **Generado a mano el 2026-11-17 desde el código**, no desde documentación previa. Fuentes:
> `apps/worker/src/ws/schemas.ts` (gate inbound), `packages/shared/src/schemas/ws-messages.ts` (contrato compartido),
> `packages/shared/src/types/message-server.ts` + `message-client.ts` (shapes), `apps/worker/src/ws/send-messages.ts`
> (wire real de `error`), `packages/shared/src/types/ws-error-codes.ts`, `apps/worker/src/ws/close-codes.ts`.
>
> Si este archivo y el código discrepan, **manda el código** y este archivo se corrige en el siguiente refresh.
> Ya no hay `data`, ni `ts` en el envelope, ni `cid`, ni `MessageType` enum con `join_queue`/`auth_ok`.

## Envelope

```typescript
// packages/shared/src/schemas/ws-messages.ts
const versionField = z.number().int().min(1).default(1).optional();
export const CorrelationId = z.string().trim().min(1).max(64)
  .refine((v) => uuidPattern.test(v) || isUlid(v));   // UUID (con/sin guiones) o ULID

export const WsEnvelopeSchema = z.object({
  type: z.string().min(1),
  v: versionField,
  correlationId: z.string().ulid().max(26).optional(), // el envelope compartido sí exige ULID
});
```

El gate del worker no usa `WsEnvelopeSchema`: cada variante declara su propio `correlationId: CorrelationId.optional()` (UUID o ULID). Esa es la forma que importa en la frontera.

## Inbound (Client → Server) — payloads exactos

| `type` | Campos |
|--------|--------|
| `auth:siwe` | `payload: { message (1-2048), signature (1-256) }` |
| `auth:resume` | `payload: { token (64 hex) }`, `lastSeq?: int ≥ 0` (top-level) |
| `queue:join` | `payload: { tier: 1..6, gameType?: 3 \| 4 }` |
| `queue:leave` | sin payload |
| `duel:choose` | `requestId` (top-level, 1-64), `payload: { duelId: BigIntDecimal, choice: 'CARA' \| 'CRUZ', timestamp: int > 0 }` |
| `ack` | `correlationId` (top-level, 1-64) — sin payload |
| `ping` | sin payload |
| `chess:move` | `payload: { duelId, move (2-10, UCI/SAN), fen (10-100) }` |
| `chess:resign` / `chess:draw_offer` / `chess:draw_accept` | `payload: { duelId }` |
| `pong:paddle_input` | `payload: { duelId, sequenceNumber: uint32, paddleY: finite -10000..10000 }` |
| `pong:resign` | `payload: { duelId }` |
| `commit:submit` / `reveal:submit` | `payload: { duelId, txHash: /^0x[a-fA-F0-9]{64}$/ }` |

`BigIntDecimal` = `z.string().regex(/^\d+$/).max(78)` → **decimal**, no hex.

`gameType` ausente en `queue:join` = bucket **instant**: los tipos 0/1/2/5 (`COIN_FLIP`/`DICE`/`HIGHER_LOWER`/`ROCK_PAPER_SCISSORS`) se asignan al emparejar. El schema solo acepta la preselección `3 | 4` (`CHESS`/`PONG`, `SKILL_GAME_TYPES`).

Notas de diseño que el schema no dice:
- `pong:paddle_input.paddleY` es la **Y absoluta objetivo**, no un delta; el server hace clamp. `sequenceNumber` es uint32 monótono: duplicados y retrocesos se descartan, huecos ≤ 5 se aceptan en silencio y > 5 se aceptan con log.
- `duel:choose` tiene dos claves de idempotencia: `correlationId` (dedup general) y `requestId` (dedup específica, recomendada UUIDv7 / RFC 9562).

## Outbound (Server → Client)

`ServerMessage` en `packages/shared/src/types/message-server.ts`. Todos los `duelId`, `entryAmount`, `seed` e `intentId` son **decimal string** de un `bigint`.

| Grupo | `type` | Campos del payload |
|-------|--------|--------------------|
| Auth | `auth:success` | `address`, `resumeToken?` (64 hex, single-use, TTL 900 s) |
| Auth | `auth:error` | `code: WsErrorNumber`, `reason` — sin `correlationId` (nivel conexión) |
| Cola | `queue:joined` | `tier`, `position` (1-based), `gameType?` |
| Cola | `queue:left` | opcional: `tier`, `gameType?` (ausente en ack idempotente) |
| Cola | `queue:timeout` | `tier`, `gameType?` |
| Cola (push) | `queue:position_update` | `position` |
| Cola (push, 5 s) | `queue:heartbeat` | `queueDepth` |
| Match | `match:pending` | `gameType`, `tier` |
| Match | `match:commit_required` | `role: 'creator'\|'joiner'`, `opponent`, `gameType`, `tier`, `expiresInMs` |
| Match | `match:join_ready` | `intentId`, `opponent`, `gameType`, `tier` |
| Match | `match:found` | `duelId`, `opponent`, `gameType`, `entryAmount` — exige `ack`, retry 3× cada 5 s |
| Duelo | `duel:resolving` | `duelId` |
| Duelo | `duel:resolved` | `duelId`, `seed`, `winner`, `gameType`, `resolutionSource?: 'vrf'\|'fallback'` |
| Duelo | `duel:cancelled` | `duelId`, `reason` |
| Duelo | `duel:vrf_timeout` | `duelId`, `reason: 'vrf_timeout'`, `action: 'cancel_required'`, `message` |
| Duelo | `duel:force_cancelled` | `duelId`, `reason: 'emergency'\|'expired'` |
| Duelo | `duel:choice_required` | `duelId`, `chooser`, `timeoutMs` |
| Duelo | `duel:choice_made` | `duelId`, `choice`, `wasManual` |
| Ajedrez | `chess:game_start` | `duelId`, `color: 'white'\|'black'`, `opponentAddress`, `timeMs` |
| Ajedrez | `chess:move_made` | `duelId`, `move`, `fen`, `whiteTimeMs`, `blackTimeMs` |
| Ajedrez | `chess:game_over` | `duelId`, `winner \| null`, `reason: checkmate\|timeout\|resign\|draw\|stalemate`, `replayHash` |
| Ajedrez | `chess:draw_offered` | `duelId`, `by` |
| Ajedrez | `chess:opponent_disconnected` | `duelId`, `gracePeriodMs` |
| Pong | `pong:game_start`, `pong:state_snapshot`, `pong:score_update`, `pong:game_over`, `pong:opponent_disconnected`, `pong:opponent_reconnected` | estado/marcador (ver tipos) |
| Lobby | `matchmaking:stats` | `totalWaiting`, `totalInDuel`, `online` |
| Transporte | `pong` | vacío — respuesta a `{ type: 'ping' }` |
| Transporte | `error` | `{ code }` (+ `message?` opcional no emitido hoy) |

## Dedup, retry y pairing

| Mecanismo | Clave | Dónde | TTL |
|-----------|-------|-------|-----|
| Dedup de mensaje | `playerId:correlationId` (`SET NX`) | `apps/worker/src/ws/dedup.ts` | 5 min |
| Dedup de `duel:choose` | `playerId:requestId` (`SET NX PX`) | `apps/worker/src/ws/handlers.ts` | ventana corta |
| Replay de respuesta idempotente | `request-id-registry` (guarda el outcome) | `apps/worker/src/ws/request-id-registry.ts` | ventana de request |
| Entrega at-least-once | `DeliveryManager` para `match:found`, `duel:resolved`, `duel:cancelled` | `apps/worker/src/ws/delivery-manager.ts` | hasta 3 intentos |
| Serialización por jugador | cadena de promesas por `playerId` | `apps/worker/src/ws/message-serializer.ts` | — |

## Pairing en el cliente (no hay clase `CorrelationManager`)

El cliente vive en `apps/web/src/ws/hooks/useWebSocket.ts` y hace el pairing con dos `Map` en refs: pendientes (`correlationId` → `{ ts, resolved }`) y timers. Timeout por request: `CLIENT_REQUEST_TIMEOUT_MS = 10_000`. No existe la clase `CorrelationManager` que documentaban versiones anteriores de este archivo: si alguien la busca, esto es lo que hay.

## Retirado de este catálogo (nombres que ya no existen)

`auth`, `auth_ok`, `queued`, `queue_left`, `join_queue`, `leave_queue`, `matched`, `duel_created`, `duel_pending_vrf`, `duel_result`, `balance_updated`, `MessageType` enum, `CoinFlipOutcome`/`DiceOutcome`. Si un documento los cita, está obsoleto.
