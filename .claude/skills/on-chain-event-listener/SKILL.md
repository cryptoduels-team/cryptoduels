---
name: on-chain-event-listener
description: >-
  On-chain event subscription for CryptoDuels backend worker on Ronin.
  viem watchContractEvent via WebSocket, HTTP polling fallback with getLogs,
  reconnection with missed-block replay, event deduplication (txHash+logIndex),
  startup state recovery, checkpoint persistence in Redis, and Ronin WS
  rate limits (10 req/s, 100 subs/day).
  Triggers on event, listener, watchContractEvent, getLogs, subscribe,
  DuelCreated, DuelResolved, Deposited, Withdrawn, VRF callback,
  on-chain, block, logs, WebSocket RPC.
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
> - `references/reconnect-strategy.md` — load only when implementing or debugging WebSocket reconnection with missed-block replay
> - `references/getlogs-polling.md` — load only when implementing the HTTP getLogs polling fallback
> - `references/ronin-rate-limits.md` — load only when hitting or designing around Ronin WS/RPC rate limits (includes Conduit + Tatum)
> - `references/custom-ws-transport.md` — load only when setting up a custom WebSocket transport for viem
> - `references/post-l2-hardfork.md` — load when implementing L1↔L2 boundary handling, retuning chunking/polling for OP Stack block times, or planning the 12-mayo-2026 mainnet hardfork cutover
> - `references/fallback-strategy.md` — load when implementing the WS↔HTTP↔degraded mode lifecycle (replay function, circuit breaker, alerting metrics)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-05-29. viem 2.51.0 (latest — publicado 2026-05-28): `fromBlock` disponible en `watchContractEvent`, `poll`/`pollingInterval` opciones nativas. `onError` callback sigue siendo el único hook de reconnect — no hay auto-reconnect productivo. v2.51.0 añade `AbortSignal` en request options y mejoras `viem/tempo`; sin cambios en `watchContractEvent`/`getLogs`/WS para EVM estándar (issue #2563 WS reconnect sigue abierto). **Ronin OP Stack L2 hardfork COMPLETADO: Saigon migró 2026-02-05 (chain ID 2021→202601), mainnet migró 2026-05-12 en bloque 55.577.490 (chain ID 2020 sin cambio). Block time 3s → ~2s (MEDIDO 2026-05-28 vía RPC oficial mainnet = 2.000s/bloque; ~1.5× más rápido. El "100-200ms / 15-30×" anunciado era target de la propuesta OP Stack, NUNCA la cadencia de producción). `eth_getLogs` NO puede cruzar boundary L1↔L2 — split obligatorio (confirmado Chainstack docs). Finality: `safe` = pocos minutos (tras batch L1), `finalized` = ~15 min.** Sky Mavis Skynet sunset completado — usar Chainstack/Alchemy/Dwellir/QuickNode/dRPC.

# EVM Event Listener — viem on Ronin (Node.js Worker)

## Contexto del Proyecto (CryptoDuels)

El worker en `apps/worker/` necesita escuchar 4 eventos del Vault contract + callbacks VRF:
- `DuelCreated(bytes32 duelId, address player1, address player2, uint256 amount)`
- `DuelResolved(bytes32 duelId, address winner, uint256 prize)`
- `Deposited(address player, uint256 amount)`
- `Withdrawn(address player, uint256 amount)`
- VRF callback: `RandomnessFulfilled(bytes32 indexed reqHash, uint256 indexed randomSeed)` (emitido por el VRF Coordinator — `TestnetVRFCoordinator.sol:57`)

Stack: viem (ya incluido via Wagmi/tanto-widget en frontend; instalar en worker), Ronin RPC con `X-API-Key`, Redis para checkpoint de bloque.

## Conceptos Clave

### Dos modos en viem

| Modo | Transport | Mecanismo | Cuándo usar |
|------|-----------|-----------|-------------|
| WebSocket subscription | `webSocket()` | `eth_subscribe` → push | Default en producción |
| HTTP polling | `http()` | `eth_getLogs` cada N ms | Fallback o sin WS |

`watchContractEvent` elige automáticamente según el transport. Con WS usa `eth_subscribe`; con HTTP usa polling con `eth_newFilter` (o `getLogs` si `eth_newFilter` no está soportado).

**Gotcha crítico**: viem ha mejorado WS/IPC reconnect (PR #2073), pero sigue siendo insuficiente para produccion — implementar reconnect propio con replay desde ultimo bloque procesado. La mejora oficial es para reconexiones simples, no para replay de eventos perdidos.

**Gotcha getLogs inclusividad**: `fromBlock`/`toBlock` son ambos inclusive (como `BETWEEN` en SQL).

## Ronin OP Stack L2 (activo desde 12-mayo-2026)

Ronin completó la migración de sidechain independiente a Ethereum L2 sobre OP Stack el **2026-05-12** en bloque 55.577.490. El worker opera ya en modo L2.

| Métrica | Pre-L2 (sidechain, histórico) | Post-L2 (OP Stack, ACTIVO) | Acción worker |
|---------|-------------------------------|---------------------------|----------------|
| Block time | ~3 s | **~2 s** (medido; ~1.5× más rápido) | `POLL_INTERVAL_MS` 4000 → 2000, `WATCHDOG_INTERVAL_MS` 60000 → 10000 |
| `getLogs` chunk | 200n (timeout limit sidechain) | hasta 2000n con paid RPC | `GETLOGS_BATCH_SIZE` 200 → 2000 (1/10 las requests) |
| `eth_getLogs` cross-boundary | N/A | **NO PUEDE** cruzar L1↔L2 | Split obligatorio en backfill (ver `references/post-l2-hardfork.md`) |
| Chain ID Mainnet | 2020 | 2020 (sin cambio) | OK |
| Chain ID Saigon | 2021 | **202601** | Actualizar `defineChain()` para testnet |
| RPC stack self-hosted | `ronin-geth` | `reth + op-node` | Migrar o usar provider gestionado |
| Finalidad | Asumida en `latest` | `latest` (reorg posible), `safe` (pocos min, tras batch L1), `finalized` (~15 min, L1 finality) | Handlers críticos: optimista en `latest`, confirmar en `safe` |

**Bloque boundary mainnet**: 55.577.490. Saigon migró 2026-02-05 en bloque 45.528.550.

**Estado actual**: hard-codear `RONIN_MAINNET_L2_BOUNDARY = 55_577_490n` en config y rutar backfill por `backfillSafeAcrossHardfork()` (ver reference). Vault desplegado post-hardfork → todos sus eventos son L2-only. USDC existe pre-hardfork: cualquier `getLogs` sobre USDC desde su deploy block cruzaría boundary.

Detalles completos (chunking re-tuning, finalidad, checklist pre/post): `references/post-l2-hardfork.md`.

## Setup de Clientes

### Cliente WebSocket (primario)

```ts
import { createPublicClient, webSocket, http, fallback } from 'viem'
import { defineChain } from 'viem'

const ronin = defineChain({
  id: 2020,
  name: 'Ronin',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: {
    default: { http: [process.env.RONIN_RPC_URL!], webSocket: [process.env.RONIN_WS_URL!] }
  }
})

// SKYNET RPC SUNSET (confirmado Ronin Homecoming announcement).
// Post-L2 (12-may-2026): usar proveedor con soporte Ronin L2 day-1.
// Recomendados: Chainstack (1 RU/call, free tier 3M req), Alchemy (Smart WebSockets),
// dRPC ($6/1M flat, ~2s eth_subscribe latency — usar como fallback HTTP, no WS primario),
// Dwellir (1 crédito/respuesta independiente del método), QuickNode.
// Detalles y endpoints actualizados: references/ronin-rate-limits.md.
export const wsClient = createPublicClient({
  chain: ronin,
  transport: webSocket(process.env.RONIN_WS_URL!, {
    keepAlive: { interval: 20_000 },   // ping cada 20s para detectar conexiones muertas
    reconnect: { attempts: 5, delay: 1_000 },  // fallback nativo (limitado, ver sección Reconnect)
    retryCount: 3,
    timeout: 30_000,
  }),
})

// Cliente HTTP para getLogs (backfill y fallback)
export const httpClient = createPublicClient({
  chain: ronin,
  transport: http(process.env.RONIN_RPC_URL!, {
    fetchOptions: { headers: { 'x-api-key': process.env.RONIN_API_KEY! } },
    retryCount: 3,
    retryDelay: 500,
  }),
})
```

**Nota sobre X-API-Key en WS**: viem's `webSocket()` no expone headers directamente (a diferencia de HTTP). La solución es embeber la API key en la URL si el proveedor lo soporta, o usar un proveedor alternativo (Chainstack, dRPC) que autentique via URL. Alternativa: implementar transport custom — ver `references/custom-ws-transport.md`.

Ver límites de rate: `references/ronin-rate-limits.md`.

## watchContractEvent — Suscripción WS

```ts
import { parseAbiItem } from 'viem'
import { VAULT_ABI } from '@cryptoduels/shared'

// Returns unwatch function
export function subscribeVaultEvents(
  client: PublicClient,
  address: Address,
  handlers: EventHandlers,
): () => void {
  return client.watchContractEvent({
    address,
    abi: VAULT_ABI,
    // Sin eventName → escucha TODOS los eventos del contrato
    onLogs: async (logs) => {
      for (const log of logs) {
        await processLog(log, handlers)
      }
    },
    onError: (err) => {
      logger.error({ err }, 'watchContractEvent error')
      // Triggear reconnect — ver sección Reconnect
    },
  })
}

// Para eventos de VRF (contrato diferente — VRF Coordinator, no el Vault)
// Evento real: RandomnessFulfilled(bytes32 indexed reqHash, uint256 indexed randomSeed)
// Fuente: TestnetVRFCoordinator.sol:57 / Ronin VRF Coordinator mainnet
export function subscribeVrfEvents(client, vrfAddress, handler) {
  return client.watchContractEvent({
    address: vrfAddress,
    abi: VRF_ABI,
    eventName: 'RandomnessFulfilled',
    onLogs: async (logs) => { /* ... */ },
    onError: (err) => { /* reconnect */ },
  })
}
```

## getLogs — Polling HTTP / Backfill

Ver `references/getlogs-polling.md` para implementación completa del polling loop y backfill de inicio.

Patrón esencial:

```ts
export async function backfillLogs(
  client: PublicClient,
  address: Address,
  abi: Abi,
  fromBlock: bigint,
  toBlock: bigint,
  batchSize = 500n,
): Promise<void> {
  let cursor = fromBlock
  while (cursor <= toBlock) {
    const end = cursor + batchSize - 1n < toBlock ? cursor + batchSize - 1n : toBlock
    const logs = await client.getLogs({
      address,
      abi,        // viem decodifica automáticamente si se pasa abi
      fromBlock: cursor,
      toBlock: end,
    })
    for (const log of logs) {
      await processLog(log)
    }
    cursor = end + 1n
  }
}
```

**Por qué batchSize=500**: Ronin HTTP limita 100 req/s, 140k/día. Bloques grandes pueden timeout. 500 bloques por request es seguro.

## Reconnect Strategy

La estrategia robusta combina: watchdog heartbeat + exponential backoff + backfill al reconectar.

Ver `references/reconnect-strategy.md` para implementación completa.

Esquema del flujo:

```
WS conectado → watchContractEvent activo
       ↓ onError / watchdog detecta silencio
Guardar lastBlock en checkpoint
Esperar backoff (1s → 2s → 4s … max 30s)
Reconectar WS client
Backfill getLogs(lastBlock, currentHead)
Reactivar watchContractEvent
Reset contador backoff
```

## WS→HTTP Polling Fallback Strategy

The worker operates in three modes with automatic switching. WS is primary for real-time push; HTTP polling is the fallback when WS is unavailable; degraded mode activates when both fail.

### Mode Lifecycle

```
STARTUP → loadCheckpoint → backfill(HTTP) → try WS subscribe
  WS OK  → WS MODE (primary) ──[trigger]──→ HTTP POLL (fallback)
  WS FAIL → HTTP POLL (fallback) ──[WS recovered]──→ replay getLogs → WS MODE
  HTTP POLL ──[3× fail]──→ DEGRADED (alert + exponential retry both)
```

### Fallback Triggers (WS→HTTP)

Switch from WS to HTTP polling when ANY of these occur:

| Trigger | Detection | Action |
|---------|-----------|--------|
| WS disconnect | `onError` / `onclose` event | Save checkpoint, start HTTP poll |
| 100 sub/day limit hit | Error code or 429 from WS RPC | Log warning, start HTTP poll, skip WS retry until next UTC day |
| 3 consecutive reconnect failures | Counter in `EventListenerState` | Abandon WS, start HTTP poll, schedule WS retry in 5 min |
| Watchdog silence | No blocks in 30s (Ronin ~2s/block = ~15 blocks) | Force reconnect; if that fails → HTTP poll |

### HTTP Polling Configuration

```ts
// Ronin-specific: max 200 blocks per getLogs call (larger ranges may timeout or error)
const GETLOGS_BATCH_SIZE = 200n

// Polling interval: respect the shared HTTP budget, leave room for operator txs
const POLL_INTERVAL_MS = 2_000   // one poll per ~2s Ronin L2 block (matches worker eventsPollIntervalMs default)

// Each poll cycle = 1 getBlockNumber + N getLogs requests (N = ceil(newBlocks / 200))
// At ~2s/block and 2s interval → ~1 new block per cycle → 1 getLogs call (~65k req/day sustained)
```

**Ronin-specific getLogs limit**: Ronin RPC nodes may timeout or return errors for ranges larger than ~200 blocks. Always chunk with `batchSize = 200n` (not the 500 used in generic examples). This applies to both backfill and steady-state polling.

### Replay, Dedup, Circuit Breaker, Metrics

Detalles de implementación (replay function, circuit breaker state, métricas alerting, batchSize por época) en `references/fallback-strategy.md`. Resumen:

- **Replay on WS recovery**: stop HTTP poll → `loadCheckpoint` → backfill gap con `GETLOGS_BATCH_SIZE` correcto por época → re-subscribe
- **Dedup cross-mode**: `txHash:logIndex` ya cubre overlap WS↔HTTP — no logic extra
- **Circuit breaker**: 3 HTTP fails consecutivos → degraded mode (exp backoff 30→60→120s, cap 5min) + WS retry cada 5 min + alert ops
- **Métricas clave**: `blockLag`, `modeSwitchCount`, `wsDisconnects`, `degradedTotalMs`. Alert thresholds: pre-L2 `blockLag > 50` (~2.5 min @ 3s), post-L2 `blockLag > 75` (~2.5 min @ ~2s)
- **batchSize por época**: 200n pre-L2, 2000n post-L2 (paid RPC con OP Stack soporta 10k)

## Last Processed Block — Checkpoint

```ts
// Usar archivo JSON para simplicidad (sin Redis en MVP)
import { readFile, writeFile } from 'fs/promises'

const CHECKPOINT_FILE = './data/last-block.json'

export async function loadCheckpoint(): Promise<bigint> {
  try {
    const data = JSON.parse(await readFile(CHECKPOINT_FILE, 'utf8'))
    return BigInt(data.lastBlock)
  } catch {
    // Primera vez: usar bloque de deploy del contrato
    return BigInt(process.env.VAULT_DEPLOY_BLOCK ?? '0')
  }
}

export async function saveCheckpoint(blockNumber: bigint): Promise<void> {
  await writeFile(CHECKPOINT_FILE, JSON.stringify({ lastBlock: blockNumber.toString() }))
}

// Con Redis (producción):
// await redis.set('cryptoduels:last-block', blockNumber.toString())
// const saved = await redis.get('cryptoduels:last-block')
```

Guardar el checkpoint después de CADA batch procesado exitosamente, no solo al cerrar.

## Event Deduplication

La clave de idempotencia es `(transactionHash, logIndex)` — único en toda la chain.

```ts
// Set en memoria para la sesión actual (complementar con DB para crash recovery)
const processedEvents = new Set<string>()

function dedupeKey(log: Log): string {
  return `${log.transactionHash}:${log.logIndex}`
}

async function processLog(log: Log, handlers: EventHandlers): Promise<void> {
  const key = dedupeKey(log)
  if (processedEvents.has(key)) return   // Duplicado en memoria

  // Para dedup cross-restart: check en DB antes de procesar
  // const exists = await db.processedEvents.findUnique({ where: { key } })
  // if (exists) return

  processedEvents.add(key)

  // Persistir en DB para crash recovery
  // await db.processedEvents.upsert({ where: { key }, create: { key }, update: {} })

  // Dispatch por eventName
  switch (log.eventName) {
    case 'DuelCreated':   await handlers.onDuelCreated(log.args)  ; break
    case 'DuelResolved':  await handlers.onDuelResolved(log.args) ; break
    case 'Deposited':     await handlers.onDeposited(log.args)    ; break
    case 'Withdrawn':     await handlers.onWithdrawn(log.args)    ; break
  }

  // Actualizar checkpoint si este log es más reciente
  if (log.blockNumber) await saveCheckpoint(log.blockNumber)
}
```

**Nota**: `log.removed === true` indica un reorg — deshacer el efecto del evento.

## Startup State Recovery

```ts
export async function startWorker(): Promise<void> {
  const lastBlock = await loadCheckpoint()
  const currentHead = await httpClient.getBlockNumber()

  logger.info({ lastBlock, currentHead }, 'Starting worker')

  // 1. Backfill eventos perdidos desde último checkpoint
  if (lastBlock < currentHead) {
    await backfillLogs(httpClient, VAULT_ADDRESS, VAULT_ABI, lastBlock + 1n, currentHead)
    await backfillLogs(httpClient, VRF_ADDRESS, VRF_ABI, lastBlock + 1n, currentHead)
    // Opcionalmente: reconciliar estado on-chain (balances, duelos activos)
    // via readContract para verificar invariante sum(balances) == USDC.balanceOf(vault)
  }

  // 2. Suscribirse a eventos nuevos
  const unwatchVault = subscribeVaultEvents(wsClient, VAULT_ADDRESS, handlers)
  const unwatchVrf = subscribeVrfEvents(wsClient, VRF_ADDRESS, handlers)

  // 3. Graceful shutdown
  process.on('SIGTERM', async () => {
    unwatchVault()
    unwatchVrf()
    await saveCheckpoint(await httpClient.getBlockNumber())
    process.exit(0)
  })
}
```

## Árbol de Decisión

```
Tiempo real → WS watchContractEvent (wsClient)
  WS no disponible → HTTP getLogs polling (httpClient, 4s pre-L2 / 2s post-L2)
  Ambos fallan → Degraded mode (ver WS→HTTP Fallback Strategy)
Backfill/histórica → getLogs httpClient
  Pre-L2 (sidechain) → batchSize 200n
  Post-L2 (OP Stack) → batchSize 2000n
  Cruza boundary 12-may-2026 → split obligatorio (ver post-l2-hardfork.md)
Duplicado → (txHash, logIndex) Set/DB → skip
Startup → loadCheckpoint → backfillSafeAcrossHardfork → subscribe → watchdog
Fondos críticos (Withdrawn, DuelResolved payout) → confirmar en `safe` block tag (pocos min post-L2)
```

## Anti-Patrones

| Anti-patrón | Consecuencia | Solución |
|-------------|-------------|----------|
| Confiar en auto-reconnect nativo de viem WS | Eventos perdidos silenciosamente | Implementar reconnect propio con watchdog |
| `fromBlock: 'latest'` en startup | Pierdes eventos durante downtime | Usar checkpoint persistido |
| No deduplicar por `(txHash, logIndex)` | Procesar duplicados en backfill+subscribe overlap | Set o unique key en DB |
| `batchSize` > 200 en getLogs on Ronin | Timeout o 429 (140k req/día) | Máx 200 bloques por request |
| Guardar checkpoint solo al cerrar | Gap de eventos en crash | Guardar tras cada batch exitoso |
| Usar `watchContractEvent` con `fallback()` transport | El transport type es "fallback", no "webSocket" → polling forzado, no subscriptions | Clientes separados: wsClient + httpClient |
| Ignorar `log.removed === true` | Estado corrupto en reorgs | Deshacer o reprocessar el evento |
| `pollingInterval` por debajo del block cadence | Sobre-polla bloques inexistentes → quema el budget HTTP (140k/día) | Mínimo 4000ms pre-L2; ~2000ms post-L2 (1 poll por bloque @ ~2s) |
| `getLogs(fromBlock, toBlock)` cruzando L1↔L2 boundary | Error o resultado parcial silencioso (chain ID 2020 mainnet, 202601 Saigon) | Detectar boundary y splittear en dos llamadas — ver `references/post-l2-hardfork.md` |
| Pagar `DuelResolved` o `Withdrawn` desde `latest` post-L2 | Reorg de 1-2 bloques puede invalidar el evento → doble pago / pérdida | Esperar `safe` block tag (pocos min, tras batch L1) antes de mover fondos críticos |
| Mantener `POLL=4000ms` post-hardfork | Lag de detección innecesario en fallback | Re-tunear poll a ~2000ms (1 poll/bloque @ ~2s) — default activo en worker config; batch `200n→2000n` solo con RPC dedicado |

## Estado en Producción (gaps skill vs listener.ts)

`apps/worker/src/events/listener.ts` implementa el patrón descrito pero tiene gaps conocidos:

- `RONIN_MAX_BLOCK_RANGE = 200n` hardcodeado — sin detección de época L1/L2. Subóptimo post-hardfork (debería ser 2000n con paid RPC).
- No usa `safe` blockTag para `DuelResolved`/`Withdrawn` — procesa desde `latest`.
- Usa `getContractEvents` en lugar de `getLogs` (diferencia: `getContractEvents` requiere ABI, más type-safe, mismos límites de bloque).
- Sin watchdog `watchBlocks` — si WS muere silenciosamente entre eventos el switch a polling depende del próximo error.
- Sin handling de `log.removed === true` en `processor.ts` — reorgs post-L2 no se revierten.

## Change Data Capture (CDC) Pattern

What CryptoDuels does with on-chain events IS Change Data Capture (CDC): capturing state changes from the smart contract and propagating them to the worker. This framing helps reason about delivery guarantees, consumer lag, and exactly-once processing.

### The Blockchain as a Change Log

| CDC concept      | Database world       | CryptoDuels equivalent                     |
|------------------|----------------------|--------------------------------------------|
| Source of truth  | Database table       | Vault smart contract state                 |
| Change log       | WAL / binlog         | Blockchain event logs (topics + data)      |
| Change events    | INSERT/UPDATE/DELETE | `Deposited`, `DuelCreated`, `DuelResolved` |
| Capture mechanism| Debezium             | `getLogs` / `watchContractEvent` via viem  |
| Consumer         | Kafka consumer       | Worker event handlers                      |
| Offset           | Consumer offset      | `lastProcessedBlock` (file or Redis)       |

Key insight: **we capture changes as events** instead of polling contract state (`readContract`).

### CDC Delivery Guarantees

At-least-once delivery: reorgs can replay events, mode switches (WS->HTTP) create overlap windows. Consumers MUST be idempotent. Deduplication (`txHash:logIndex`) is the path to effectively exactly-once processing.

Reorgs are analogous to **compensating events**: `log.removed === true` signals the consumer must undo the original state change and apply the replacement. Keep projections simple and reversible.

### Downstream Consumers (Fan-Out)

| Consumer | Purpose | Latency |
|----------|---------|---------|
| Internal State (`balanceCache`, `activeDuels`) | Real-time game state | < 1 block (~2s) |
| WebSocket Notifications | Push updates to players | < 1 block |
| Analytics / Stats | Player history, statistics | Best-effort |
| Reconciliation | Verify `sum(balances) == USDC.balanceOf(vault)` | Periodic |

Consumer lag is explicit: `blockLag = currentHead - lastProcessedBlock`. Alert if > 75 blocks (~2.5 min @ ~2s). Always recoverable via checkpoint replay.

### Cross-References

| Skill | Relationship |
|-------|-------------|
| `event-driven-architecture` section 13 | Event Sourcing Pattern |
| `duel-state-recovery` | Replay-from-checkpoint consumer |

## USDC Proxy Upgrade Monitoring

USDC is a proxy contract. If Circle upgrades the implementation, behavior could change (fee-on-transfer, pause semantics, blacklist rules). Monitor these low-frequency events:

- **`Upgraded(address implementation)`** on the USDC proxy contract — if implementation changes, alert immediately (Sentry fatal + operator webhook).
- **`Paused()` / `Unpaused()`** on USDC — enter/exit degraded mode (block new deposits, allow withdrawals).
- **`Blacklisted(address indexed account)`** — detect if any deposited player is affected. If so, flag their account and prevent new duels.

These are rare events. Poll every 100 blocks (~3.3 min @ ~2s on Ronin), not real-time WS subscription:

```ts
// USDC proxy monitoring — separate from main Vault event loop
const USDC_MONITOR_INTERVAL = 100n // blocks

async function monitorUsdcProxy(httpClient: PublicClient, usdcAddress: Address): Promise<void> {
  const events = ['Upgraded', 'Paused', 'Unpaused', 'Blacklisted'] as const
  // Use getLogs with USDC ABI, poll every 100 blocks
  // On Upgraded: Sentry.captureMessage('USDC implementation changed', 'fatal')
  // On Paused: enterDegradedMode('usdc_paused')
  // On Blacklisted: flagPlayer(args.account)
}
```

**Why this matters**: The Munchables exploit showed that proxy upgrades can fundamentally change contract behavior. Monitoring the USDC proxy is cheap insurance against silent behavioral changes.

## Mapa de Contenido

| Archivo | Descripción | Cuándo leer |
|---------|-------------|-------------|
| `references/reconnect-strategy.md` | Implementación completa reconnect con exponential backoff + watchdog | Al implementar el watchdog |
| `references/getlogs-polling.md` | Polling loop completo, sliding window, backfill batch | Al implementar backfill o fallback polling |
| `references/custom-ws-transport.md` | Custom transport para X-API-Key en WebSocket header | Si el proveedor requiere header auth en WS |
| `references/ronin-rate-limits.md` | Rate limits detallados Ronin WS/HTTP y estrategia de throttling | Al dimensionar polling intervals |
| `references/post-l2-hardfork.md` | Hardfork 12-may-2026: boundary L1↔L2, retuning chunking/polling, finality tags, checklists | Al planear cutover, debug post-L2, o backfill que cruce 55.577.490 |
| `references/fallback-strategy.md` | Detalles WS↔HTTP↔degraded: replay function, circuit breaker state, métricas alerting, batchSize por época, state machine | Al implementar el fallback completo, debug de mode switching, o configurar alerts |
