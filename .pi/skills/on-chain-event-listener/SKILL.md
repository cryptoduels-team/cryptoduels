---
name: on-chain-event-listener
description: >-
  On-chain event subscription for CryptoDuels backend worker on Ronin.
  viem watchContractEvent via WebSocket, HTTP getContractEvents fallback,
  reconnection with bounded missed-block replay, dedup by txHash+logIndex+removed,
  receipt-status gate, checkpoint in Redis, reorg handler, and Ronin limits
  measured against our endpoints (200 blocks inclusive per getLogs request).
  Triggers on event, listener, watchContractEvent, getContractEvents, getLogs,
  subscribe, sweepBlocks, DuelCreated, DuelResolved, Deposited, Withdrawn,
  DuelSeedStored, VRF seed, on-chain, block, logs, WebSocket RPC.
trigger: "cuando se implementa escucha de eventos on-chain en el worker"
scope: backend
auto_invoke:
  - "Subscribing to contract events on Ronin"
  - "Implementing event listener with reconnection"
  - "Processing DuelCreated/DuelResolved events"
  - "Recovering missed events after worker restart"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "**/events/**"
    - "**/*listener*"
    - "**/*processor*"
  priority: 80
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/getlogs-polling.md` — polling loop + chunked backfill (`sweepBlocks`) internals
> - `references/reconnect-strategy.md` — WS reconnect + watchdog, `resilientResubscribe` details
> - `references/fallback-strategy.md` — WS↔HTTP↔degraded lifecycle, circuit breaker, replay on recovery
> - `references/post-l2-hardfork.md` — L1↔L2 boundary handling and finality tags
> - `references/ronin-rate-limits.md` — dimensionar polling contra el endpoint que uses (sin cifras inventadas)
> - `references/custom-ws-transport.md` — transport custom solo si tu proveedor exige header en el handshake
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> **Refresh 2026-12-01 (incremental)** — viem latest estable pasa de 2.58.4 a **2.58.8** (2026-11-26; 2.58.1–2.58.8 patch-only sobre el minor 2.58.0, sin breaking; https://github.com/wevm/viem/releases). Dentro de la línea del pin hay **5 parches disponibles sin cruzar a 2.58** (hasta 2.57.20, 2026-11-15; https://github.com/wevm/viem/releases). viem v3 sigue en pre-release (dist-tag `next` 3.0.0-next.16; 2.58.x es la línea estable; https://registry.npmjs.org/viem). **El pin 2.57.16 no cambia**: el hang de unsubscribe que lo motivó tiene un fix candidato en 2.58.1 (#5584) pero no está verificado contra el bug original — mover el pin exige re-test del leak primero.
>
> **Refresh 2026-11-24 (incremental)** — viem latest estable pasa de 2.58.0 a **2.58.4** (2026-11-21; 2.58.1–2.58.4 patch-only, sin breaking; https://github.com/wevm/viem/releases). Documentadas las fixes de transporte de 2.58.1 relevantes para este listener (unsubscribe hang, socket al descartar cliente, lotes http por id, body vacío → `HttpRequestError`, ranking `fallback()`; https://github.com/wevm/viem/releases/tag/viem%402.58.1), la opción `poll` de `watchContractEvent` (https://viem.sh/docs/contract/watchContractEvent), `signal` en `waitForTransactionReceipt` (2.57.18, #5443) y tres typosquats maliciosos del namespace viem (GHSA-88qj-pvmg-2jvm, GHSA-rhm2-cc4p-vfxq, GHSA-pm4g-83cj-7858). El pin del repo (2.57.16) no cambia.
>
> **Refresh 2026-11-17 (incremental)** — Corregido drift de método contra el código real: (1) chunk de `getLogs` es **200 bloques inclusive** en ambas épocas (`CHUNK_SIZE = RONIN_MAX_BLOCK_RANGE ?? '200'`, `packages/shared/src/lib/rpc-log-range.ts` `MAX_BLOCKS_INCLUSIVE = 200n`, medido 2026-10-25 contra los dos endpoints Saigon del proyecto: 200 inclusive aceptado, 201 rechazado con `-32602`); el símbolo `GETLOGS_BATCH_SIZE` y los 2000n/10k **no existen** en el repo y desaparecen de esta skill. (2) Block time Ronin es **~2 s** (mainnet y Saigon, `https://docs.roninchain.com/developers/network/`), no 250 ms: `RON_SECONDS_PER_BLOCK = 2` en `apps/worker/src/events/listener-recovery-strategy.ts` coincide con la doc; el comentario "100-200ms" de `operator/clients.ts` es el residuo viejo. (3) El worker **no se suscribe al VRF Coordinator**: `RandomnessFulfilled` no se escucha; el resultado VRF llega como `DuelSeedStored` desde el Vault. (4) Checkpoint real = Redis `worker:lastProcessedBlock` con Lua SET-if-greater (`RedisCheckpointStore`), no fichero JSON. (5) Dedup real = `ProcessedEvents` con clave `txHash:logIndex:(a|r)` y ventana acotada de 10 000. (6) viem latest estable **2.58.0** (2026-11-17, https://github.com/wevm/viem/releases/tag/viem%402.58.0); el repo pinnea **2.57.16** en los cuatro paquetes. Sin breaking changes 2.57.16 → 2.58.0.
>
> Verificado: 2026-12-01 (versiones y fixes de viem) y 2026-11-17 (comportamiento del listener). `safe` en Ronin OP Stack va 5-6 min por detrás de head (no ~12 s), por eso `getBlockNumberSafe()` barre `latest - 2` y solo lee `safe` para loggear el lag. `finalized` ≈ 12 min (doc de red). Cifras de rate limit por proveedor: no verificables como dato duro → ver `references/ronin-rate-limits.md`.

# EVM Event Listener — viem on Ronin (Node.js Worker)

## Contexto del Proyecto (CryptoDuels)

El worker en `apps/worker/` escucha **un solo contrato**: el Vault (`cfg.vaultAddress`, ABI `vaultAbi` en `apps/worker/src/operator/abi.ts`). No hay segunda suscripción.

Eventos que `EventProcessor.processLogs` enruta (`apps/worker/src/events/processor.ts`):

| Grupo | Eventos |
|-------|---------|
| Duelo | `DuelCreated`, `DuelResolved`, `DuelResolvedByFallback`, `DuelCancelled`, `DuelExpired` |
| Fondos | `Deposited`, `Withdrawn` |
| Skill games | `SkillDuelResolved`, `SkillDuelDrawDecided` |
| VRF / seed | `DuelSeedStored` (aquí llega el resultado del VRF; **no** se escucha el Coordinator) |
| Intents | `DuelIntentCreated`, `DuelIntentConsumed`, `DuelIntentCancelled`, `DuelIntentExpired` |

Un evento del ABI que el `switch` no enruta cae en `default` → `logger.warn('events:unhandled_event')`, sin throw (un upgrade que añade eventos no debe tumbar el listener; un warn sostenido sí significa handler ausente).

Stack: viem 2.57.16 (pin en `apps/worker`, `apps/web`, `packages/shared`, `contracts`), effect 4.1.2, ioredis ^6.0.0, zod ^4.6.7.

## Dos modos, un cliente cada uno

| Modo | Transport | Mecanismo | Cuándo |
|------|-----------|-----------|--------|
| WS | `webSocket(wsUrl)` | `eth_subscribe` → push | Primario en producción (solo si `RONIN_WS_URL` empieza por `wss://`) |
| HTTP | `http(url, { timeout: 10_000 })` + `fallback()` si hay `RONIN_RPC_FALLBACK_URLS` | `getContractEvents` por chunk | Backfill, replay y fallback cuando WS cae |

`watchContractEvent` elige el mecanismo según el transport. Con `fallback()` el tipo de transport no es `webSocket` → **polling forzado, sin subscriptions**: usa clientes separados (`clients.publicClient` y `clients.wsPublicClient`), que es lo que hace `createClients()`.

**Gotcha inclusividad**: `fromBlock`/`toBlock` son ambos inclusive, en `getLogs` y en `getContractEvents`. Un rango "200" que se pasa como `cursor + 200n` son 201 bloques y el RPC lo rechaza con `-32602`.

## Ronin post-L2 (OP Stack desde 2026-05-12)

| Métrica | Valor | Fuente / símbolo en el repo |
|---|---|---|
| Block time | **~2 s** (mainnet y Saigon) | https://docs.roninchain.com/developers/network/ · `RON_SECONDS_PER_BLOCK = 2` |
| Finality L1 | ~12 min | misma página |
| `safe` vs head | 5-6 min de lag | `getBlockNumberSafe()` (lee `safe` solo para el log de lag) |
| Barrido real | `latest - DEFAULT_CONFIRMATION_MARGIN` (`= 2`) | `listener-recovery-strategy.ts` |
| Chunk `getContractEvents` | **200 bloques inclusive**, ambas épocas | `events/constants.ts`, `rpc-log-range.ts` |
| Boundaries | mainnet `55_577_490n`, Saigon `45_528_550n` | `constants.ts` → `resolveHardforkBlock()` (según `CHAIN_ID`: 2020 mainnet, resto Saigon) |
| Chain IDs | 2020 mainnet (sin cambio), **202601** Saigon | `operator/clients.ts` `selectChain()` (lanza en chainId desconocido) |

`eth_getLogs`/`getContractEvents` **no cruzan** el boundary L1↔L2 en una llamada: `sweepBlocks` corta explícitamente en `hf - 1n`. El Vault de CryptoDuels es post-hardfork, pero cualquier lectura sobre un contrato pre-L2 (USDC proxy) sí puede cruzar. Detalle: `references/post-l2-hardfork.md`.

Por qué no 2000: el límite no es "cuánto aguanta un RPC paid", es lo que **nuestros** endpoints aceptan (`-32602` pasado 200 inclusive, medido 2026-10-25). Un chunk mayor no acelera el replay en producción, lo rompe; con 200 y 2 s/bloque un hueco de 30 min son 900 bloques ≈ 5 requests.

## Setup de clientes (código real)

```ts
// apps/worker/src/operator/clients.ts
const transport = rpcUrls.length > 1
  ? fallback(rpcUrls.map((url) => http(url, { timeout: 10_000 })))
  : http(cfg.roninRpcUrl, { timeout: 10_000 });

const publicClient = wrapWithResilience(
  createPublicClient({ chain, transport, pollingInterval: resolvePollingIntervalMs(cfg) }),
);

// WS: solo con URL wss://; la API key viaja como query param (viem no acepta headers)
if (cfg.roninWsUrl?.startsWith('wss://')) {
  const wsUrl = buildWsUrl(cfg.roninWsUrl, cfg.roninWsApiKey ?? ''); // `?apiKey=...` o `&apiKey=...`
  wsPublicClient = createPublicClient({ chain, transport: webSocket(wsUrl) }) as PublicClient;
}
```

- **Auth WS**: query param (`RONIN_WS_API_KEY`), no header — viem `webSocket()` no expone headers. Si tu proveedor exige header en el handshake: `references/custom-ws-transport.md`.
- **Auth HTTP**: header o URL según proveedor; el transport `http` respeta `fetchOptions.headers` desde 2.57.17 (https://github.com/wevm/viem/pull/5404).
- **No** se configuran `keepAlive`/`reconnect` explícitos: el transport usa defaults de viem y el replay lo pone el listener, no el transport.

## watchContractEvent — suscripción WS

```ts
// apps/worker/src/events/ws-manager.ts
export function startWsSubscription(wsClient, vaultAddress, onLogs, onSubscribeFailed) {
  try {
    const unwatch = wsClient.watchContractEvent({
      address: vaultAddress,
      abi: vaultAbi,                       // sin eventName → todos los eventos del Vault
      onLogs: (logs) => void onLogs(logs as unknown as Log[]),
      onError: (error: Error) => {
        logger.error('events:ws_error', { error: error.message });
        onSubscribeFailed(error.message);  // → switchToPolling()
      },
    });
    logger.info('events:ws_subscribed', { address: vaultAddress });
    return unwatch;
  } catch (err) {
    logger.error('events:ws_subscribe_failed', { ... });
    return null;                           // → startPolling()
  }
}
```

Notas que importan:

- **No se pasa `fromBlock`** en el repo. La suscripción empieza en `latest`; el hueco del reinicio lo cubre el replay HTTP previo (`EventListener.start()` → `replayMissedEvents`). `fromBlock` existe en la API (https://viem.sh/docs/contract/watchContractEvent) pero aquí sería redundante con el checkpoint.
- **`poll`** (opción documentada en https://viem.sh/docs/contract/watchContractEvent): `boolean`, default `false` en clientes WebSocket y `true` en el resto; fuerza el mecanismo por polling (getLogs con rangos progresivamente menores si el RPC rechaza el rango) en vez de subscription. En el repo no se pasa: cada cliente usa su default (WS → subscription, HTTP → polling), que es exactamente el comportamiento deseado. No la uses para "forzar WS" en un cliente HTTP: con HTTP solo cambia el tamaño del rango de getLogs.
- **`Removed` no llega por WS en un reorg**: viem no reemite el log con `removed: true` en subscription; el `removed` real se ve en las respuestas de `getContractEvents` durante el barrido. Por eso el camino de reorg vive en `processLogs`, no en el callback WS.
- **VRF**: el seed llega en `DuelSeedStored` desde el Vault. Suscribirse al `RandomnessFulfilled` del Coordinator añadiría un segundo contrato y una segunda fuente de verdad para el mismo hecho; no lo hagas sin un ADR.

## getContractEvents por chunks — `sweepBlocks`

```ts
// apps/worker/src/events/block-sweeper.ts
export async function sweepBlocks(fromBlock, toBlock, cb) {
  let current = fromBlock;
  while (current <= toBlock) {
    const chunkSize = getChunkSize(current);            // CHUNK_PRE_L2 / CHUNK_POST_L2 (200 por defecto)
    let end = current + BigInt(chunkSize) - 1n;
    if (end > toBlock) end = toBlock;
    const hf = resolveHardforkBlock();
    if (current < hf && end >= hf) end = hf - 1n;        // corta en el boundary
    await cb(current, end);
    current = end + 1n;
  }
}
```

El callback real (`EventListener.fetchAndProcess`) hace **una** llamada por chunk:

```ts
const logs = await this.httpClient.getContractEvents({
  address: this.cfg.vaultAddress,
  abi: vaultAbi,
  fromBlock,
  toBlock,
  strict: true,       // filtra logs no conformes al ABI → args siempre definidos
});
sortLogs(logs);       // viem NO garantiza orden; checkpointing lo exige
```

`strict: true` está en producción y es una defensa real: sin él un ABI desincronizado produce `args` parciales en un handler de fondos (https://viem.sh/docs/actions/public/getLogs#strict-mode).

Para rangos largos fuera del listener (frontend, reconciliación, scripts) existe el helper compartido `fetchContractEventsChunks()` en `packages/shared/src/lib/rpc-log-range.ts`: pagina en ventanas de ≤200 inclusive, `toBlock: 'latest'` se resuelve a número antes de pedir, y **fail-closed** (un error de chunk propaga; nunca se confunde "RPC inalcanzable" con "el evento no ocurrió"). Úsalo en vez de reimplementar el chunking.

## Gate de receipt — antes de cualquier handler

`EventProcessor.processLogs` llama primero a `verifyReceiptBatch(logs, publicClient, onFail)` (`events/receipt-verifier.ts`): una lectura de receipt por `txHash` único (no por log), y un log cuyo receipt diga `status !== 'success'` se descarta (`events:skipping_reverted_tx`). Si la comprobación **falla**, el `txHash` queda ausente del mapa y el evento se procesa (fail-open deliberado: los handlers son idempotentes por `duelId`).

Un evento de una tx revertida moviendo escrow o pagando un premio es el peor fallo posible de este módulo; el gate es la razón por la que el replay puede ser agresivo sin ser peligroso.

## Dedup — dos capas con propósitos distintos

1. **Listener** (`listener.ts` → `deduplicateEvent(this.seenEvents, eventKey(log))`): `eventKey = txHash:logIndex`, `Ref<ReadonlySet>` en memoria. Evita reenviar el mismo log cuando backfill y WS se solapan.
2. **Processor** (`events/processed-events.ts`, la que manda): clave `` `${txHash}:${logIndex}:${removed ? 'r' : 'a'}` ``. El sufijo `a`/`r` existe porque tras un reorg llega **el mismo** `txHash:logIndex` con `removed: true` y su trabajo es deshacer lo anterior; una clave sin el flag descartaba la retirada como duplicado y los handlers nunca corrían al revés.

```ts
// ProcessedEvents — ventana acotada, no un ledger
MAX_PROCESSED_EVENTS = 10_000;      // al pasar el cap se tira la mitad más vieja (barato)
claim(txHash, logIndex, removed): boolean   // false = ya visto, skipear
release(txHash, logIndex, removed): void    // el handler lanzó → devolver para que el reintento corra
has(txHash, logIndex, removed): boolean
```

`release()` es la pieza que hace el reintento posible: si `handleDuelCreated` lanza (p. ej. `gameType` desconocido), la clave se libera y el evento vuelve en el siguiente barrido. Sin ella, un fallo transitorio de RPC pierde el evento para siempre.

Límite conocido: la ventana es de proceso, no persistida. Un evento perdido hace mucho tiempo es un problema de replay (el checkpoint lo cubre) y la chain es la autoridad.

## Reorg

`processLogs` separa `removed` de live:

- Removed → `handleReorg(log, lastProcessedBlock, httpClient, cfg, onLogs)` (`events/reorg-handler.ts`): regresa el checkpoint al bloque padre (`blockNumber - 1`), loguea `events:log_removed` con `action`/`txHash`/`logIndex`, y reconcilia desde el padre.
- Live → dedup, `onLogs(unique)`, `advanceCheckpointAtomic(ref, maxBlock)` (solo avanza, nunca retrocede), persistencia a Redis en fire-and-forget con `events:checkpoint_persist_failed` si falla.

Riesgo a vigilar: `reconcileFromReorg` hace **una** llamada `getContractEvents(parentBlock, latest)` sin chunking. Si el reorg es más profundo que 200 bloques, esa llamada se come el `-32602`. Un reorg Ronin real es de 1-2 bloques, así que hoy está acotado, pero si tocas esta ruta, pagina con `fetchContractEventsChunks`.

## Reporte de checkpoint

```ts
// apps/worker/src/infra/checkpoint-store.ts
const CHECKPOINT_KEY = 'worker:lastProcessedBlock';

// setLastProcessedBlock → Lua atómico: solo escribe si el nuevo bloque es mayor
local current = redis.call('GET', KEYS[1])
if current == false or tonumber(ARGV[1]) > tonumber(current) then
  redis.call('SET', KEYS[1], ARGV[1]) return 1
end
return 0
```

- **Solo avanza** (SET-if-greater): una escritura fuera de orden no puede corromper el checkpoint hacia atrás. El retroceso por reorg se aplica en memoria y la siguiente escritura vuelve a subir.
- Se persiste tras **cada** batch procesado (no solo en shutdown), así un crash cuesta como máximo un chunk.
- No existe fichero `last-block.json`: el checkpoint vive en Redis y sobrevive al reinicio del worker (Railway reinicia en cada deploy).

## Arranque y replay acotado

```ts
// bootstrap.ts
const eventListener = new EventListener(clients.publicClient, clients.wsPublicClient, config,
  (logs) => eventProcessor.processLogs(logs), checkpointStore);
await eventListener.start();          // checkpoint → replay → suscripción
```

Secuencia real de `EventListener.start()`:

1. `checkpointStore.getLastProcessedBlock()` (o `fromBlock` explícito) → `lastProcessedBlock`.
2. Sin checkpoint: `VAULT_DEPLOY_BLOCK` (default `0`). Si es `0`, se toma el head actual y **no** se barre desde génesis (`events:first_run`) — replay completo de 55M bloques es inviable.
3. `replayMissedEvents(inner, RECOVERY_TIMEOUT_MS = 120_000)`: barrido `checkpoint+1 .. head` por `sweepBlocks`, un `getContractEvents` por chunk. Timeout o error → `events:replay_failed_continue_polling` y se sigue: mejor escuchar tarde que no arrancar.
4. `chooseRecoveryStrategy(checkpoint, head)` → `'incremental'` (`< 1800 s` de hueco, es decir `< 900` bloques a 2 s) o `'full'`. Hoy el valor **solo se loguea** (`events:replaying`); ambos caminos barren desde el checkpoint, acotado por el timeout y el chunk de 200. No es un replay desde deploy.
5. Suscripción WS (o polling si no hay WS / `startWsSubscription` devolvió `null`).

Reinicio en cada deploy ⇒ el hueco típico son decenas de bloques (1 chunk o 2). Un hueco de horas sigue siendo incremental y barato: 900 bloques/min de reloj ≈ 30 chunks/min, muy por debajo de `RECOVERY_TIMEOUT_MS`.

## Reconexión

```
WS activo → onError / suscripción nula
        ↓
switchToPolling() → startPolling()   (barre desde lastProcessedBlock+1)
        ↓ cada tick
tryReconnectWs() → resilientResubscribe()   (si devuelve handle, deja de pollar)
```

- `resilientResubscribe` (`events/effect-listener-resilience.ts`): `Effect.retry` con `Schedule.recurs(5)` + delay exponencial con jitter (`1 s → 30 s`), error → `events:ws_resubscribe_attempt_failed`, agotado → `null` → `events:ws_reconnect_failed_keep_polling`. **No hay recursión infinita** ni backoff sin techo.
- Circuit breaker: `failureThreshold 3`, `resetTimeoutMs 30 s`, `halfOpenMax 1` (estados `CLOSED/OPEN/HALF_OPEN` en `infra/cb-state-machine.ts`). Con el CB abierto el tick de polling se salta entero (`checkListenerCB`).
- **viem 2.58.0 (#5543)**: los clientes WS/IPC siguen reintentando tras un intento fallido y descartan el cliente cuyas tentativas se agotan — pero el reconnect nativo **no hace replay** de lo perdido. Por eso el watchdog/replay propio sigue siendo obligatorio (https://github.com/wevm/viem/releases/tag/viem%402.58.0). El repo está en 2.57.16, así que este comportamiento aún no está aplicado.
- `SWEEP_TIMEOUT_MS = 30_000` acota cada barrido del tick; un RPC colgado no congela el loop.

## Fallback WS → HTTP → degradado

| Disparador | Detección | Acción |
|---|---|---|
| WS cae | `onError` de `watchContractEvent` | `unwatch()`, `startPolling()` |
| Suscripción nula | `startWsSubscription` devuelve `null` | `startPolling()` directo |
| 5 intentos de resubscribe agotados | `resilientResubscribe` → `null` | seguir pollando, reintentar en el siguiente tick |
| 3 fallos de polling | spots breaker `OPEN` | tick saltado; al expirar `resetTimeoutMs` pasa a `HALF_OPEN` |

Intervalo real de polling: `EVENTS_POLL_INTERVAL_MS`, **default 2000 ms** (`apps/worker/src/config/env-schema.ts`), sobre un `setTimeout` encadenado (no `setInterval`, no se solapan ticks). A 2 s/bloque eso es ~1 bloque nuevo por tick: 1 `getBlockNumber`+`getBlock` (`getBlockNumberSafe`) y 0-1 `getContractEvents`.

Por qué 2000 ms y no menos: cada tick cuesta 2 requests y un barrido de chunks extra durante catch-up; por encima del block time no se gana latencia de consulta, solo se quema budget del proveedor. Miles de concurrentes no cambian esto: el listener es **uno** por worker, no uno por jugador.

## Decisiones / árbol rápido

```
Tiempo real        → WS watchContractEvent (wsPublicClient)
WS no disponible   → HTTP getContractEvents polling (EVENTS_POLL_INTERVAL_MS, default 2000)
Backfill/replay    → sweepBlocks → 1 getContractEvents por chunk de 200
Cruza boundary     → sweepBlocks corta en hf-1 automáticamente
Duplicado          → ProcessedEvents.claim (txHash:logIndex:a|r) → skip
Reorg              → handleReorg → checkpoint al padre → reconcile
Fondos críticos    → receipt gate (verifyReceiptBatch) + handlers idempotentes por duelId
Arranque           → checkpoint Redis → replay acotado → subscribe
```

## Anti-patrones

| Anti-patrón | Consecuencia | Solución |
|---|---|---|
| Chunks de 2000/10k en `getContractEvents` | RPC rechaza con `-32602`; el barrido entero falla | 200 inclusive (`CHUNK_SIZE`, `MAX_BLOCKS_INCLUSIVE`) |
| Asumir bloques de 250 ms | `chooseRecoveryStrategy`, alertas y budget mal calibrados | 2 s (`RON_SECONDS_PER_BLOCK`, doc Ronin) |
| Esperar `safe` para pagar | `safe` va 5-6 min detrás en OP Stack → la UX de resolución se cae | `latest - 2` + receipt gate + handlers idempotentes |
| Suscribirse al VRF Coordinator | Segunda fuente de verdad para el mismo hecho | `DuelSeedStored` del Vault |
| Confiar en el auto-reconnect de viem | Los eventos del hueco se pierden (lo dice su propio release 2.58.0) | Replay desde checkpoint en cada reconexión |
| Clave de dedup sin el flag `removed` | La retirada por reorg se descarta como duplicado | `txHash:logIndex:a|r` |
| No liberar la clave cuando el handler lanza | Fallo transitorio = evento perdido | `ProcessedEvents.release()` |
| Checkpoint en fichero JSON | Se pierde en cada redeploy de Railway | Redis `worker:lastProcessedBlock` (+ SET-if-greater) |
| Guardar checkpoint solo en shutdown | Gap en crash | Persistir tras cada batch |
| `fromBlock: 'latest'` en el arranque | Pierdes todo el downtime | Checkpoint (o `VAULT_DEPLOY_BLOCK`) |
| `getLogs` cruzando el boundary L1↔L2 | Error o resultado parcial silencioso | `sweepBlocks` / `fetchContractEventsChunks` |
| Un solo `getLogs(parentBlock, latest)` tras reorg | `-32602` si el reorg es hondo | Paginar (ver `reorg-handler.ts`) |
| `fallback()` en el cliente de suscripción | Transport ≠ `webSocket` → polling, sin subscriptions | `wsPublicClient` aparte |
| Importar de `viem/public` o `viem/contract` | Entry points deprecated en 2.57.x, desaparecen en v3 | `import { ... } from 'viem'` (el repo usa `viem` y `viem/actions`) |
| Decodificar logs sin `strict: true` | `args` parciales en handlers de fondos | `strict: true` en `getContractEvents` |

## Versiones

| Pieza | Repo | Latest estable | Notas |
|---|---|---|---|
| viem | **2.57.16** | **2.58.8** (2026-11-26) | 2.58.1–2.58.8 son patch-only, sin breaking (https://github.com/wevm/viem/releases). El repo sigue en 2.57.16: 5 parches disponibles en la misma línea hasta **2.57.20** (2026-11-15). v3 en pre-release (`next` 3.0.0-next.16; https://registry.npmjs.org/viem) |
| ws | 8.22.2 | 8.23.0 | `maxPendingAutoPongs` corta el DoS por flood de Ping; afecta `>=8.0.0 <8.23.0` (https://github.com/websockets/ws/releases/tag/8.23.0). Servidor WS del worker → `ws-protocol` |
| ioredis | ^6.0.0 | — | Checkpoint store |

Cambios de viem relevantes para este listener, con fuente primaria:

- **2.57.18** (`blockRange`/`iterateLogs`): `getLogs` acepta `blockRange` y pagina solo, dividiendo las páginas que el RPC rechaza; `iterateLogs` es el iterador async equivalente (https://github.com/wevm/viem/releases/tag/viem%402.57.18). **No está en la doc de getLogs de viem.sh** y **no está adoptado aquí** (el repo pinnea 2.57.16 y usa `sweepBlocks`). Presentarlo como mejora disponible, no como método oficial.
- **2.57.18** (`decodeAbiParameters`): limita el tamaño de decodificación (32× la entrada) y lanza `AbiDecodingSizeLimitExceededError` — anti-DoS al decodificar logs de origen no confiable (misma release page). Defensa que ganamos al subir; hoy no la tenemos.
- **2.58.0**: `withCache` y la cache EIP-1559 de `prepareTransactionRequest` quedan acotadas (antes crecían una entrada por client — fuga en procesos de larga vida, y el worker es exactamente eso). Además `waitForTransactionReceipt` ya no empieza a pollear si su timeout disparó en la primera lectura. Ambas cosas apuntan a subir el pin.
- **2.58.1** (fixes de transporte directamente relevantes para este listener, https://github.com/wevm/viem/releases/tag/viem%402.58.1): el socket se cierra al descartar un cliente que no va a reconectar (#5597); `unsubscribe` de WS/IPC no cuelga ante fallo de socket ni respuesta ausente (#5584); los lotes del transport `http` emparejan respuesta por `id` — antes una respuesta con `id: null` daba resultados cruzados a otras peticiones del batch (#5594); respuesta HTTP con body vacío lanza `HttpRequestError` en vez de resolver `undefined` (#5578); el ranking de `fallback()` ya no ancla un transporte muerto en 0 ms (#5595). Este último importa porque `createClients()` usa `fallback()` cuando hay `RONIN_RPC_FALLBACK_URLS`. Son las mejoras que más justifican el bump de pin.
- **2.57.18** (`signal` en `waitForTransactionReceipt`): parámetro `signal` que detiene la espera rechazando con la razón del signal (#5443, misma release page). Disponible solo tras subir el pin; hoy no lo usamos.
- **2.57.20** (parches 2.57.17–2.57.20, el bump más corto para el pin sin cruzar a 2.58): `publicKeyToAddress` lanza en vez de devolver dirección equivocada con claves no de 65 bytes (#5515); `fromRlp` rechaza longitudes RLP no canónicas (#5513); `getTypesForEIP712Domain` incluye todos los campos de dominio presentes (#5508) (https://github.com/wevm/viem/releases). Ninguno de los tres toca el camino del listener; el valor es higiene de cadena de suministro y validación de entrada.
- **Fix de unsubscribe (estado, no confirmado)**: el pin 2.57.16 se congeló por un bug de hang de unsubscribe en el transport WS; el #5584 de 2.58.1 (`unsubscribe` de WS/IPC no cuelga ante fallo de socket ni respuesta ausente, sin rejections no manejadas) es el fix candidato. **No verificado** contra el bug original: mover el pin (a 2.57.20 o a 2.58.8) exige re-test del leak antes de decidir. No escribir como resuelto.
- **2.57.17**: filtros de `getLogs`/`parseEventLogs` con `number` casan con args decodificados como `bigint` (https://github.com/wevm/viem/pull/5428), y el transport `http` respeta `fetchOptions.headers` (https://github.com/wevm/viem/pull/5404). El pin actual ya los tiene.
- Sin security advisories publicados en viem core (https://github.com/wevm/viem/security/advisories). Vigilancia supply-chain del namespace: tres typosquats maliciosos activos en nov 2026 — `viem-multichain` (GHSA-88qj-pvmg-2jvm), `verify-contract-viem` (GHSA-rhm2-cc4p-vfxq), `@wrenfield/viem` (GHSA-pm4g-83cj-7858, https://github.com/advisories). Nunca instalar nada del namespace que no sea `viem` exacto.
- Deprecaciones: `viem/public` y `viem/contract` (migrar a `viem` antes de v3, https://github.com/wevm/viem/blob/main/CHANGELOG.md). No hay deprecaciones en `watchContractEvent`, `getContractEvents` ni `getLogs`.

## Material de referencia

| Archivo | Contenido |
|---|---|
| `references/getlogs-polling.md` | Polling loop, `sweepBlocks`, backfill chunked, multi-evento |
| `references/reconnect-strategy.md` | Reconnect + watchdog contra `resilientResubscribe` |
| `references/fallback-strategy.md` | Ciclo WS↔HTTP↔degradado, CB, métricas |
| `references/post-l2-hardfork.md` | Boundary L1↔L2, finality tags, checklists |
| `references/ronin-rate-limits.md` | Proveedores y qué cifras son verificables (y cuáles no) |
| `references/custom-ws-transport.md` | Transport custom para header en handshake WS |
| `references/change-data-capture-cdc-pattern.md` | CDC framing, monitor de proxy USDC, histórico 2.55.x/2.56.x |
| `references/rules.yaml` | Reglas machine-checkable para `verify-skills` |
