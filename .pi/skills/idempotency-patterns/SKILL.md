---
name: idempotency-patterns
description: Patrones de idempotencia para operaciones on-chain, VRF callbacks, y WebSocket handlers en TypeScript. Exactly-once semantics, deduplicacion, retry-safe operations.
trigger: "cuando implementes idempotencia, deduplicacion, retry-safe, o exactly-once semantics"
scope: shared
last_verified: 2026-11-24
auto_invoke:
  - "implementar idempotencia"
  - "disenar operaciones retry-safe"
  - "deduplicar VRF callbacks"
  - "exactly-once en WebSocket handlers"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/stripe-pattern.md` — load only when implementing idempotency key patterns inspired by Stripe's API design
> - `examples/idempotency-examples.md` — load only when the user asks for concrete code examples
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-11-24. Stack: Solidity 0.8.38 (Hardhat 3), worker Node 24 (viem 2.57.16 pin del repo, 2.58.0 estable; ioredis 6.x, latest 6.1.0), Redis 8.2.x desplegado (IDMP exige servidor ≥8.6; TTL por miembro de set exige ≥8.12), Ronin VRF nativo. Adaptado a CryptoDuels.
>
> **Refresh 2026-11-24**: ioredis 6.1.0 (2026-11-23) es el latest — soporta los comandos de Redis 8.12 (PR #2261); el BREAKING de la rama 6.x sigue siendo el de 6.0.0 (Node ≥20, RESP3 por defecto). Redis 8.12 GA (2026-11-22) añade expiración por miembro de set (`SEXPIRE`/`SPEXPIRE`/`STTL`/`SPTTL`), relevante para los sets de dedupe de esta skill — ver nueva sección y su gate de despliegue. `redis-parser` NO es dependencia de ioredis 6.x (deps: debug, denque, redis-errors, @ioredis/commands, standard-as-callback), así que el CVE de ese paquete no aplica a este repo. Fuente: https://github.com/redis/ioredis/releases · https://github.com/redis/redis/releases · https://registry.npmjs.org/ioredis
>
> **Refresh 2026-11-17**: viem 2.56.x → 2.57.16 (2.58.0 estable 2026-11-17), sin breaking changes en los patrones de esta skill. Tres cambios que sí tocan idempotencia: `waitForTransactionReceipt` acepta `signal` (2.57.18), `NonceManager.reset` acepta `nonce` (2.57.15) y `sendTransactionSync` ya no libera el nonce cuando el nodo aceptó la tx pero cortó la espera del receipt (2.57.15). Corregida la sección de streams: `NOMKSTREAM` **no** es idempotencia; la idempotencia real es `XADD ... IDMP` desde Redis 8.6. Fuente: https://github.com/wevm/viem/releases · https://redis.io/docs/latest/commands/xadd/

# Idempotency Patterns

Patrones para garantizar que operaciones pueden reintentarse sin efectos secundarios no deseados.

> **Invariante crítico CryptoDuels — NUNCA violar**:
> - NUNCA double-deposit: un depósito ya procesado debe ser silenciosamente ignorado.
> - NUNCA double-resolve: un duelo ya resuelto no puede distribuir el premio dos veces.
> - Si llega un duplicado: **log estructurado + skip silencioso**. No lanzar error visible al cliente — la primera operación fue exitosa.
>
> Cualquier patrón de esta skill que no respete esta invariante es un bug de producción con pérdida económica real.

### Aplicabilidad en CryptoDuels

| Operacion | Necesita idempotency? | Razon |
|-----------|:---------------------:|-------|
| `ACTIVE → RESOLVED` (VRF callback) | SI | Late callback duplicada = doble pago al ganador |
| `createDuel` (operator tx) | SI | Retry de tx no debe crear 2 duelos |
| `withdraw` (player) | SI | Re-envio no debe duplicar transferencia |
| Matchmaking (join queue) | Recomendado | Retry del WS no debe crear entradas duplicadas |
| Lectura (balances, history) | NO | Naturalmente idempotente |

## Idempotency Key Generation

Hash determinista SHA-256 con `node:crypto`. Misma entrada = misma clave siempre.

Esta función actúa también como **request fingerprint**: si el mismo `key` llega con parámetros distintos, es un uso incorrecto (el cliente cambió el intent). Stripe devuelve HTTP 400 en ese caso — mismo comportamiento recomendado aquí. Ver `references/stripe-pattern.md`.

```typescript
// pattern: not yet in the repo — the live paths key on `eventKey`
// (create-duel-saga-idempotency.ts) and on client `requestId`
// (ws/request-id-registry.ts). Add this only when a path needs a fingerprint
// derived from server-side params, not a client-supplied id.
import { createHash } from 'node:crypto'

/** Serializacion canonica: claves ordenadas en TODOS los niveles. */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entries
    .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`)
    .join(',')}}`
}

/** Genera clave de idempotencia determinista. */
export function generateIdempotencyKey(opts: {
  entityId: string
  action: string
  params?: Record<string, unknown>
}): string {
  const content = `${opts.entityId}:${opts.action}:${canonicalJson(opts.params ?? {})}`
  return createHash('sha256').update(content).digest('hex').slice(0, 32)
}

// Ejemplo
const key = generateIdempotencyKey({
  entityId: 'duel-42',
  action: 'resolve',
  params: { winner: '0xabc...', seed: '12345' },
})
```

> **Trampa**: `JSON.stringify(params, Object.keys(params).sort())` **no** ordena nada. El segundo argumento de `JSON.stringify` es una whitelist de propiedades que filtra en todos los niveles: `{a:{b:1}}` serializa como `{"a":{}}`, asi que dos params distintos colisionan en la misma clave y la dedup descarta una operacion legitima. Ordena las claves a mano (arriba).

## On-Chain Idempotency (Smart Contract)

El contrato CryptoDuelsVault tiene idempotencia nativa via `DuelStatus`:

```solidity
// contracts/src/CryptoDuelsVault.sol
function _fulfillRandomSeed(bytes32 requestId, uint256 randomSeed) internal override {
    uint256 duelId = requestIdToDuelId[requestId];
    Duel storage duel = duels[duelId];

    // IDEMPOTENCY: solo procesar si el duelo sigue ACTIVE
    if (duel.status != DuelStatus.ACTIVE) return; // Late/duplicate callback — silently ignore

    // Resolver el duelo
    address winner = GameResolver.resolve(duel.gameType, randomSeed, duel.player1, duel.player2);
    duel.status = DuelStatus.RESOLVED;
    duel.winner = winner;

    // Transferir prize (fee ya descontado en createDuel)
    uint256 prize = duel.amount * 2 - duel.fee;
    balances[winner] += prize;

    emit DuelResolved(duelId, winner, prize);
}
```

**Propiedad clave**: `DuelStatus.ACTIVE` es el guard. Una vez resuelto, callbacks duplicadas son no-ops.

## On-Chain Event Dedup (Worker — eventKey)

Cada evento EVM es globalmente único por `txHash + logIndex`. El worker usa una clase en-memoria `ProcessedEvents` (`apps/worker/src/events/processed-events.ts`) para deduplicar eventos del procesador de logs on-chain.

```typescript
// apps/worker/src/events/processed-events.ts
export const MAX_PROCESSED_EVENTS = 10_000;

export class ProcessedEvents {
  private readonly seen = new Set<string>();

  // claim — marca como procesado, devuelve false si ya se vio. La clave incluye
  // el flag `removed` para reorgs: mismo txHash:logIndex con removed:true es un
  // evento de deshacer, NO un duplicado del original.
  claim(transactionHash: string, logIndex: number, removed: boolean): boolean {
    const key = `${transactionHash}:${logIndex}:${removed ? 'r' : 'a'}`
    if (this.seen.has(key)) return false
    this.seen.add(key)
    // Eviccion rolling: cuando se supera el tope, borrar la mitad mas antigua.
    if (this.seen.size > this.max) {
      const entries = Array.from(this.seen)
      for (const stale of entries.slice(0, entries.length - this.max / 2)) {
        this.seen.delete(stale)
      }
    }
    return true
  }

  // release(...) permite a un retry reintentar; has(...) consulta sin claimar.
}
```

**Cada proceso**: la deduplicacion es in-memory por instancia. Un worker unico (como en la deploy actual) no tiene problema de race-conditions. En multi-worker, un evento podria procesarse dos veces (una por worker); las sagas son idempotentes por `duelId`, asi que el efecto secundario se cancela. El contrato tambien tiene `DuelStatus.ACTIVE` como doble barrera.

**Reorgs**: el flag `removed` es parte de la clave. Cuando la cadena hace rollback, el mismo `txHash:logIndex` llega con `removed: true` — se trata como un evento distinto y se procesa para deshacer la operacion.

**Si esperas un receipt antes de procesar**: viem ≤ 2.57.16 devolvia un receipt **descartado** por reorg mientras esperaba confirmaciones; corregido en 2.57.17. Con el pin actual (2.57.16) un `waitForTransactionReceipt` con `confirmations` puede cerrar sobre un receipt que ya no existe — el `removed: true` del log sigue siendo la unica fuente segura. Fuente: https://github.com/wevm/viem/releases/tag/viem%402.57.17

> Patrón completo con pipeline transaccional → `saga-orchestration §6`. En CryptoDuels el guard real de la saga no es este Set en memoria sino **el valor de retorno de `SADD`** (`claimProcessed` en `create-duel-saga-idempotency.ts`): un check previo (SISMEMBER o `has()`) es check-then-act y deja pasar dos sagas concurrentes.

## Redis-Backed Idempotency (Worker)

> **ioredis 6.0.0 — RESP3 default** (BREAKING para connexiones existentes):
> ioredis 6.x cambia el wire protocol a RESP3 por defecto. Para mantener RESP2
> (el protocolo que usan todos los ejemplos de esta skill), configurar explícitamente:
>
> ```typescript
> const redis = new Redis({
>   protocol: 2,  // Mantener RESP2 (default en ioredis 5.x)
> })
> ```
>
> Sin esta configuracion, las llamadas a comandos pueden recibir respuestas con
> formato serializado diferente (arrays map vs array plain). Ver:
> https://github.com/redis/ioredis/releases/tag/v6.0.0

Para operaciones del worker que no son atomicas on-chain. El worker **ya tiene** esta pieza viva: `apps/worker/src/ws/request-id-registry.ts` (`claimForReplay` + `storeOutcome`). Se usan **dos claves** por request, no una:

| Clave | Comando | Para que |
|---|---|---|
| `idem:req:{scope}:{requestId}` | `SET 1 PX <window> NX` | claim atomico, first-writer-wins |
| `idem:out:{scope}:{requestId}` | `SET <json> PX <window>` | outcome real, escrito **despues** de que el handler termina |

**Tres estados, no dos**: `first` (ejecutar), `replay` (reenviar el outcome almacenado), `inFlight` (claim tomado, sin outcome → **no ejecutar**). Colapsar `inFlight` en `replay` es el bug que paga dos veces: el reintento leeria el sentinel de "en proceso" y lo trataria como resultado final.

```typescript
// apps/worker/src/ws/request-id-registry.ts — real, no ilustrativo
export type ClaimResult =
  | { kind: 'first' }                    // ganaste el claim → ejecuta el handler
  | { kind: 'replay'; outcome: Outcome } // ya hay outcome → reenvia, no ejecutes
  | { kind: 'inFlight' }                 // claim sin outcome → NO ejecutes

// Protocolo (Stripe-style):
const claimed = await redis.set(reqKey, '1', 'PX', windowMs, 'NX')
// claimed === 'OK'   → first (o replay si outKey ya existia)
// claimed === null   → get(outKey): hay outcome → replay | no hay → inFlight
```

Reglas que se derivan de eso:

- El claim **nunca** guarda el resultado. Un solo key obliga a sobrescribir el claim con el outcome: dos escrituras no atomicas, y ante un crash entre ejecucion y escritura el reintento lee el sentinel.
- La ventana del outcome debe ser **la misma** que la del claim (`windowMs`), o el replay caduca antes que el claim.
- **FAIL-OPEN declarado**: ante error de Redis el registry loguea `idempotency:redis_error` y devuelve `first` — disponibilidad sobre idempotencia estricta, porque `dedup.ts` (correlationId) y los guards de dominio siguen tapando el duplicado.

### Uso en VRF callback handler

```typescript
// apps/worker/src/events/processor.ts — patron, no archivo literal
const WINDOW_MS = 60 * 60 * 1000  // 1h: callbacks tardios > 1h son anomalia on-chain
const scope = `vrf:${chainId}`

const claim = await claimForReplay(redis, requestId, scope, WINDOW_MS)
if (claim.kind === 'replay') return replay(claim.outcome)   // duplicado: reenvia, no ejecutes
if (claim.kind === 'inFlight') return                       // otra instancia la tiene

// El contrato tambien chequea DuelStatus.ACTIVE — defense in depth
const duel = await readDuelByRequestId(requestId)
// Duplicado: skip silencioso, sin outcome. La primera ejecucion ya fue exitosa.
if (duel.status !== DuelStatus.ACTIVE) return

// La resolucion ocurre on-chain; el worker solo notifica
const messages = await notifyDuelResolved(duel)
await storeOutcome(redis, requestId, scope, WINDOW_MS, messages)
```

Guardar el outcome **despues** de `notifyDuelResolved` es deliberado: si el push WS falla, no se persiste outcome y el reintento re-ejecuta la notificacion en vez de reenviar un `replay` vacio.

## Operator Nonce Queue (Transaction Idempotency)

El operator envia transacciones on-chain — para evitar nonce collisions y duplicados, dos opciones:

- **Opcion A (recomendada, es la que el worker usa)**: viem `nonceManager` nativo (>= 2.16), importado en `apps/worker/src/operator/clients.ts`. Account-level, automatico, in-memory.
- **Opcion B**: Mutex manual con `async-mutex` cuando necesitas control total (reset on failure, instrumentacion custom).

Tradeoff clave: viem nativo es in-memory; si necesitas persistencia entre restarts del worker (multi-instance), combinar con Redis INCR — ver skill `operator-wallet-management`.

### Los tres fixes de viem que deciden si un retry duplica o atasca la tx

| Version | Cambio | Por que importa aqui |
|---|---|---|
| 2.57.15 | `sendTransactionSync`/`writeContractSync` ya no fallan ni liberan el nonce cuando el nodo acepto la tx pero corto la espera del receipt (`eth_sendRawTransactionSync`, error code 4) — y `fallback` deja de reenviar esa tx al siguiente nodo | Antes, un code 4 devolvia fallo con la tx ya aceptada: el retry reenviaba la misma operacion = segunda tx, y el nonce liberado invitaba a reusarlo |
| 2.57.15 | `NonceManager.reset` acepta `nonce`, y `sendTransaction`/`sendTransactionSync` lo setean al nonce consumido cuando el send falla tras `consume` | Sin esto un fallo de red dejaba un hueco de nonce y todas las tx siguientes quedaban atascadas detras |
| 2.57.18 | `waitForTransactionReceipt({ signal })` | Un `AbortSignal` con deadline corta la espera y rechaza con la razon del signal, en vez de dejar colgado el step de la saga |

Fuente: https://github.com/wevm/viem/releases/tag/viem%402.57.15 · https://github.com/wevm/viem/releases/tag/viem%402.57.18

**Carga**: con N duelos concurrentes todas las resoluciones comparten un solo operator y un solo nonce sequence. Un unico nonce filtrado congela la cola entera — estos tres paths son los que producian el filtrado, no un detalle cosmetico.

> Ver detalle completo (ambas implementaciones, codigo) en `references/viem-nonce-manager.md`.

## WebSocket Message Dedup (correlationId)

Los WS no garantizan exactly-once: reconexion + replay del cliente, broker re-delivery, o doble handler en el server pueden duplicar mensajes. Para CryptoDuels (joinQueue, leaveQueue, ackResolve), enforce idempotencia con `correlationId` por mensaje.

### Envelope con correlationId

```typescript
// packages/shared/src/ws-protocol.ts
export interface WsMessage<T = unknown> {
  type: string
  version: number
  correlationId: string  // UUIDv4 generado por el cliente — clave de idempotencia
  timestamp: number
  payload: T
}
```

### Server-side enforcement (worker)

```typescript
// apps/worker/src/ws/dedup.ts
import { Redis } from 'ioredis'

const redis = new Redis(process.env.REDIS_URL!)
const WS_DEDUP_PREFIX = 'ws:dedup:'
const WS_DEDUP_TTL = 300  // 5 min — ventana suficiente para reconnect

/**
 * Returns true if message is a duplicate (already seen).
 * Uses SET NX with TTL — atomic claim per correlationId.
 */
export async function isDuplicateWsMessage(
  playerId: string,
  correlationId: string,
): Promise<boolean> {
  const key = `${WS_DEDUP_PREFIX}${playerId}:${correlationId}`
  const claimed = await redis.set(key, '1', 'EX', WS_DEDUP_TTL, 'NX')
  return claimed === null  // null = key already exists = duplicate
}

// Uso en handler
async function handleWsMessage(ws: WebSocket, raw: string) {
  const msg: WsMessage = JSON.parse(raw)
  const playerId = ws.playerId  // resuelto post-SIWE

  if (await isDuplicateWsMessage(playerId, msg.correlationId)) {
    logger.info('Duplicate WS message ignored', {
      playerId, correlationId: msg.correlationId, type: msg.type,
    })
    // Opcional: re-emitir respuesta cacheada (vease siguiente seccion)
    return
  }

  await dispatch(msg, ws)
}
```

**Scope clave**: `${playerId}:${correlationId}`. NUNCA usar solo `correlationId` global — colisiones entre clientes.

### Cachear respuestas (opcional, recomendado para `joinQueue`)

```typescript
// apps/worker/src/ws/dedup.ts
const WS_RESPONSE_PREFIX = 'ws:resp:'

export async function getCachedWsResponse(
  playerId: string,
  correlationId: string,
): Promise<WsMessage | null> {
  const cached = await redis.get(`${WS_RESPONSE_PREFIX}${playerId}:${correlationId}`)
  return cached ? JSON.parse(cached) : null
}

export async function cacheWsResponse(
  playerId: string,
  correlationId: string,
  response: WsMessage,
): Promise<void> {
  await redis.set(
    `${WS_RESPONSE_PREFIX}${playerId}:${correlationId}`,
    JSON.stringify(response),
    'EX', WS_DEDUP_TTL,
  )
}

// Handler con response replay
async function handleWsMessage(ws: WebSocket, raw: string) {
  const msg: WsMessage = JSON.parse(raw)
  const playerId = ws.playerId

  // Si es duplicado, replay de la respuesta original
  const cached = await getCachedWsResponse(playerId, msg.correlationId)
  if (cached) {
    ws.send(JSON.stringify({ ...cached, replayed: true }))
    return
  }

  // Claim + procesar
  if (await isDuplicateWsMessage(playerId, msg.correlationId)) {
    return  // En proceso por otra request — el cliente reintentara
  }

  const response = await dispatch(msg, ws)
  await cacheWsResponse(playerId, msg.correlationId, response)
  ws.send(JSON.stringify(response))
}
```

**Por que esto importa en CryptoDuels**: si `joinQueue` se duplica por reconnect, el jugador podria entrar a 2 colas y crear 2 duelos con el mismo opponent. Con dedup + response replay, el segundo `joinQueue` retorna la misma `queuePosition` que el primero — semantica idempotente exacta.

Ver tambien: `message-protocol-design`, `ws-protocol`, `websocket-client-react`.

## Redis Streams — produccion idempotente (`IDMP`, Redis ≥ 8.6)

`XADD ... IDMP producer-id idempotent-id` da **produccion at-most-once** desde Redis 8.6: si el par `producer-id/idempotent-id` ya se uso, el comando devuelve el ID del entry original en lugar de crear un duplicado. `IDMPAUTO producer-id` genera y recuerda el `iid` solo. Solo aplica con ID autogenerado (`*`). La retencion se configura por stream con `XCFGSET key IDMP-DURATION/IDMP-MAXSIZE`, o global con `stream-idmp-duration`/`stream-idmp-maxsize`.

**Correccion de la version anterior de esta skill**: `NOMKSTREAM` (Redis 6.2) **no** es idempotencia — solo evita crear la clave si no existe. `MAXLEN ~` es trimming y los consumer groups son ack de entrega, no dedup de produccion. Nada de eso da exactly-once.

Que cambia para CryptoDuels: el enqueue del Outbox pasa de dos escrituras (`SETNX` + `XADD`, no atomicas — un crash entre ambas pierde el mensaje o lo duplica) a **un comando**:

```bash
# un solo comando en vez de SETNX + XADD (dos escrituras, no atomicas)
XADD ws:outbox IDMP worker-1 0xabc123:7 * dedupKey 0xabc123:7 duelId 42
#                  └ producer └ iid     └ id *    └ field-value pairs
```

> **Estado actual (MVP): NO migrar todavia.** La instancia desplegada esta en la linea 8.2 (`docs/runbooks/redis-loss.md`), que no reconoce el token `IDMP` (cualquier Redis anterior a 8.6 lo rechaza en el parser de `XADD`). Gate de migracion: servidor ≥ 8.6 **y** `appendonly yes` con `aof-use-rdb-preamble yes` (los release notes piden evitar `IDMP`/`IDMPAUTO` cuando se corre `appendonly yes` con `aof-use-rdb-preamble no`). Hasta entonces el `SADD`/`SISMEMBER` de la seccion anterior es el patron vigente.
>
> Fuente: https://redis.io/docs/latest/commands/xadd/ · https://redis.io/docs/latest/commands/xcfgset/ · https://github.com/redis/redis/blob/8.6/00-RELEASENOTES

## Redis 8.12 — expiración por miembro de set (dedupe sets, NO disponible en el deploy)

Redis 8.12 GA (2026-11-22) añade TTL por miembro en sets: `SEXPIRE key sec member [member...]`, `SPEXPIRE` (ms), consulta con `STTL`/`SPTTL`, borrado con `SREMOVE`. Permite un **solo set con TTL por entrada** en vez de una key por entrada.

Aplicado a esta skill:

- **Outbox** (`ws:processed`): hoy una key por evento (`SET NX EX 86400`). Con 8.12, `SADD` + `SREXPIRE 604800 <txHash:logIndex>` en un único set — sin explosión de keyspace, y el TTL de 7 días aplica por evento (el `Idempotency Window` de arriba), no a toda la key.
- **WS dedupe** (`ws:dedup:{playerId}:{correlationId}`): hoy una key por message. Con 8.12, `SADD ws:seen:{playerId}` + `SPEXPIRE 300000 <correlationId>` — un set por jugador con TTL de 5 min por message.
- **`ProcessedEvents`** (in-memory, rolling eviction de la mitad al superar 10k): el equivalente Redis-backed seria un set asi + `STTL` por evento, sin heuristic de eviccion.

> **Gate (igual que IDMP): NO migrar todavia.** La instancia desplegada esta en la linea 8.2 (`docs/runbooks/redis-loss.md`), que no reconoce `SEXPIRE`/`SPEXPIRE`; ademas el driver: ioredis necesita **6.1.0** (soporte de estos comandos, PR #2261 — el 6.0.0 no los incluye). Ramas mantenidas segun los release notes: 8.10.3, 8.8.4, 8.6.8, 8.4.8, 8.2.11 — planificar el salto a 8.12 cuando el deploy se mueva. Hasta entonces: los patrones `SET NX EX` de esta skill siguen vigentes.
>
> Fuente: https://github.com/redis/redis/releases · https://redis.io/docs/latest/commands/sexpire/ · https://github.com/redis/ioredis/releases

## Key Decisions

| Aspecto | Recomendacion | Razon |
|---------|---------------|-------|
| Key generation | Hash determinista SHA-256 | Misma entrada = misma clave siempre |
| Storage | Redis (worker) + on-chain status (contract) | Redis para velocidad, contract para durabilidad |
| TTL | 1-24 horas (Redis) | Balance almacenamiento vs ventana de replay |
| Lock strategy | Redis SET NX (worker), DuelStatus check (contract) | Maneja race conditions sin locks distribuidos |
| Response caching | Solo operaciones exitosas | Errores deben poder reintentarse |
| Defense in depth | Worker dedup + contract status check | Doble barrera contra duplicados |

## Anti-Patterns (PROHIBIDO)

```typescript
// NUNCA usar claves no-deterministas
const bad1 = () => crypto.randomUUID()           // Diferente cada vez!

// NUNCA incluir timestamps en claves
const bad2 = (id: string) => `${id}:${Date.now()}`  // Timestamp varia!

// NUNCA check-then-act sin locking
async function bad3(duelId: bigint) {
  const duel = await vaultContract.read.duels([duelId])
  if (duel.status === DuelStatus.ACTIVE) {  // Race condition entre check y act!
    await resolve(duelId)
  }
}

// NUNCA omitir idempotencia en operaciones financieras (prize distribution)
async function bad4(requestId: string, seed: bigint) {
  await distributePrize(requestId, seed)  // Retry = premio doble!
}

// NUNCA cachear errores
if (failed) {
  await redis.set(cacheKey, errorResult)  // Errores deben poder reintentarse
}
```

## Anti-patrones

- **NO usar catch-all para discriminar Redis errors** — Un `catch` que asume "key exists = duplicado" para CUALQUIER error de Redis silencia fallos de infraestructura (connection timeout, pool exhaustion). Fix: verificar error type antes de marcar como duplicado; otros errores → degradacion graceful.

## Outbox / Inbox Pattern (eventos on-chain → WebSocket)

Cuando el worker detecta `DuelResolved` on-chain y debe notificar a los jugadores via WS, el flujo tiene un **dual-write problem**: actualizar estado interno + push WS NO son atomicos. Si el push WS falla, el cliente nunca sabe el resultado.

- **Outbox (worker)**: clave dedup `txHash:logIndex`, persistido en Redis Stream `ws:outbox` con SETNX antes de enqueue. Si push WS falla, el mensaje queda en stream para retry.
- **Inbox (cliente)**: set de `dedupKey`/`correlationId` en `sessionStorage`, LRU 1000 keys. Mensajes con dedupKey ya visto se descartan.

El `SETNX` + `XADD` del outbox son dos escrituras: un crash entre ambas deja la clave de dedup tomada sin mensaje en el stream (perdida silenciosa). La version de una sola escritura es `XADD ... IDMP <txHash>:<logIndex>` (Redis ≥8.6) — ver §Redis Streams para el gate de migracion.

**Resultado**: end-to-end exactly-once. Outbox garantiza at-least-once durable; Inbox descarta duplicados. Combinado con `DuelStatus` on-chain, hay **3 capas defensivas**.

> Ver detalle completo (codigo Outbox + Inbox, fuentes) en `references/outbox-inbox-patterns.md`.

## Idempotency Window (Deadline)

Toda clave de idempotencia tiene una **ventana de validez** — pasada esa ventana, el server puede tratar la operación como nueva.

| Operación | TTL recomendado | Motivo |
|-----------|:--------------:|--------|
| Evento on-chain (`eventKey`) | 7 días | Máxima ventana de re-delivery del RPC listener |
| Mensaje WS (`correlationId`) | 5 min | Ventana de reconnect |
| HTTP `Idempotency-Key` | 24 h | Estándar Stripe / IETF draft |
| Saga step (approve receipt) | 24 h | Ventana de retry de transacción |
| VRF callback (`claimForReplay`, Redis) | 1 h | Callbacks tardíos > 1h son anomalías on-chain |

**Regla**: siempre usar `SET key val NX EX ttl` (atómico) en lugar de `SETNX` + `EXPIRE` separados. Un crash entre los dos comandos deja la clave sin TTL — deadlock permanente.

## HTTP Idempotency-Key (si se añaden endpoints REST)

El worker actual es WS-only. Si en el futuro se expone REST, implementar el patrón estándar:

```typescript
// Middleware Express/Hono — aplica solo a POST/PATCH/PUT
async function idempotencyMiddleware(req, res, next) {
  const key = req.headers['idempotency-key']
  if (!key) return next()  // GET/DELETE son idempotentes por definición

  const cacheKey = `http:idem:${key}`
  const cached = await redis.get(cacheKey)
  if (cached) {
    const { status, body } = JSON.parse(cached)
    return res.status(status).set('X-Idempotent-Replay', 'true').json(body)
  }

  // Capturar respuesta y almacenar
  const originalJson = res.json.bind(res)
  res.json = (body) => {
    if (res.statusCode < 500) {
      redis.set(cacheKey, JSON.stringify({ status: res.statusCode, body }), 'EX', 86400)
    }
    return originalJson(body)
  }
  next()
}
```

TTL: 24 horas (estándar Stripe / IETF RFC draft). El header `X-Idempotent-Replay: true` indica al cliente que la respuesta es un replay.

> Patrón completo con request fingerprinting y manejo de 409 Conflict → `references/stripe-pattern.md`.

## Replay Protection On-Chain (post-MVP)

CryptoDuels MVP no usa firmas off-chain de jugadores (operator hace todas las tx). Si en el futuro se agregan firmas (gasless deposits, meta-transactions), aplicar EIP-712 + per-user nonces / Permit2 bitmap / EIP-3009 según caso.

**Antes de firmar nada, subir a viem ≥ 2.57.20**: en ≤ 2.57.19 `getTypesForEIP712Domain` omitia los campos del domain que llegaban como `undefined`/`null`, asi que un domain con `chainId` **string** (payload JSON) se hasheaba y firmaba **sin chainId** — la misma firma vale en cualquier chain, que es exactamente el replay cross-chain que el nonce deberia bloquear. Fuente: https://github.com/wevm/viem/releases/tag/viem%402.57.20

> Ver detalle (matriz EIP-712/3009/1344, antipatrón ECDSA malleability, RFC links) en `references/onchain-replay-protection.md`.

## Related Skills

- `api-patterns` — Patrones REST, WebSocket handlers
- `error-handling-patterns` — Contract errors, circuit breaker, retry
- `state-machine-patterns` — DuelStatus transitions

## Material de referencia

El contenido de profundidad de este documento vive en [`references/cryptoduels-cross-references.md`](references/cryptoduels-cross-references.md): CryptoDuels Cross-References.
