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
> - `references/ronin-rate-limits.md` — load only when hitting or designing around Ronin WS/RPC rate limits
> - `references/custom-ws-transport.md` — load only when setting up a custom WebSocket transport for viem
> - `references/post-l2-hardfork.md` — load when implementing L1↔L2 boundary handling, retuning chunking/polling for OP Stack block times, or planning the 12-mayo-2026 mainnet hardfork cutover
> - `references/fallback-strategy.md` — load when implementing the WS↔HTTP↔degraded mode lifecycle (replay function, circuit breaker, alerting metrics)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-09-08. viem 2.56.3 (latest, 2026-09-02). 2.56.0: SOLO breaking Tempo (Zone/Earn) — CryptoDuels NO usa Tempo → impacto NULO (§13c). 2.56.2: fixes defensivos `hexToBigInt`/`hexToNumber` con hex firmado de longitud impar ahora convierte correctamente en vez de producir valores erróneos silenciosos (PR #4913: https://github.com/wevm/viem/pull/4913); `isHash` false positive con hex de 63 chars (PR #5042: https://github.com/wevm/viem/pull/5042). Aplica como mejora defensiva al decode de logs en replay/dedup (§13d). Sin deprecaciones en 2.56.x para watchContractEvent, getLogs ni APIs de suscripción. Patch-only, SIN breaking changes (Morph Tachyon chains, multisig implementation update, YNX Testnet — todos nulo para Ronin/CryptoDuels). 2.55.0: OP Stack receipts incluyen `depositNonce` y `depositReceiptVersion` — para dedupe/replay de eventos post-restart en Ronin (OP Stack L2). 2.55.1: `verifyHash`/`verifyMessage`/`verifyTypedData`/`verifySiweMessage` agregaron `blockHash` + `requireCanonical` -- signature pinning onchain via EIP-1898, relevante para auth WS firmadas Y replay determinístico de events (pinning on-chain verifica que el block referenced existe y no cambió). 2.55.4: `getRawTransaction` action — util para auditoría on-chain de eventos procesados (verificar log data contra transaction raw). 2.55.7: hard fixes `fromBlobs` (0x80 boundary), `bytesToBigInt` / `bytesToNumber` (size scaling); previenen decode corruption durante event log parsing en replay. 2.55.11: `withRetry` fix CRITICAL (#4949: https://github.com/wevm/viem/pull/4949) — no hanging cuando shouldRetry o retry delay callback throw. 2.55.13: expiring nonces ya no consumen slots sequenciales (#4967: https://github.com/wevm/viem/pull/4967) — relevante para operator wallet manager en event listeners (nonce recovery en startup). 2.55.15: `#5002` — encrypted Zone deposits limitados al parent-chain portal caller. CryptoDuels no usa Tempo Zone → impacto NULO (§13c). 2.55.16: `#4990` — **BREAKING**: SIWE (`verifySiweMessage`) ahora exige RFC 3339 date-time strings (`time` field) y rechaza invalidos. Impacto en WS auth: si el cliente envia timestamp SIWE sin formato RFC 3339, la autenticacion del worker falla silenciosamente con viem 2.55.16+ (§13b). 2.55.17: `#4290` — Operator Fee estimation cambia a usar `getOperatorFee()` del Gas Price Oracle (post-Isthmus upgrade). Impacto indirecto: cualquier gas estimation manual en event handlers (e.g. calcular fees de operator tx on-event) usa formula antigua incorrecta (#4290: https://github.com/wevm/viem/pull/4290). 2.55.18: `#5016` — Tempo Earn `recoveryRecipient` renameado a `tempoRefundRecipient` — CryptoDuels no usa Tempo → impacto NULO (§13c). 2.55: `fromBlock` ya disponible en `watchContractEvent`, `poll`/`pollingInterval` opções nativas. `onError` callback sigue siendo unico hook de reconnect. 2.54.0 breaking: tempo tokens return Amount objects (no bigint), ERC-20 resolve from `Client.tokens[]`, `.call` take client before action args. 2.54.3: TIP-1061 multisig gas estimation. **Ronin OP Stack L2 hardfork: Saigon 2026-02-05 (2021 to 202601), mainnet 2026-05-12 (boundary 55.577.490). Block times 3s to ~250ms (12x mas rapido). `eth_getLogs` NO cruza L1<>L2 -- split obligatorio.** Skynet sunset -- migrar a Chainstack/Alchemy/Dwellir/QuickNode/dRPC L2 day-1. Aug 2026: withRetry fix, expiring nonces, Zone deposit bounds (#5002, no-impact), SIWE RFC 3339 (#4990), Operator Fee (#4290), Tempo rename (#5016, no-impact) (§13).ido). `eth_getLogs` NO cruza L1<>L2 -- split obligatorio.** Skynet sunset -- migrar a Chainstack/Alchemy/Dwellir/QuickNode/dRPC L2 day-1.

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

## Ronin OP Stack L2 Hardfork (12-mayo-2026)

Ronin migra de sidechain independiente a Ethereum L2 sobre OP Stack. Cambios que **rompen** suposiciones del listener actual:

| Métrica | Pre-L2 (sidechain) | Post-L2 (OP Stack) | Acción worker |
|---------|-------------------|---------------------|----------------|
| Block time | ~3 s | ~250 ms (12× más rápido) | `POLL_INTERVAL_MS` 4000 → 1000, `WATCHDOG_INTERVAL_MS` 60000 → 10000 |
| `getLogs` chunk | 200n (Ronin sidechain timeout limit) | hasta 2000n con paid RPC | `GETLOGS_BATCH_SIZE` 200 → 2000 (mismo throughput temporal, 1/10 las requests) |
| `eth_getLogs` cross-boundary | N/A | **NO PUEDE** cruzar L1↔L2 | Split obligatorio en backfill (ver `references/post-l2-hardfork.md`) |
| Chain ID Mainnet | 2020 | 2020 (sin cambio) | OK |
| Chain ID Saigon | 2021 | **202601** | Actualizar `defineChain()` para testnet |
| RPC stack self-hosted | `ronin-geth` | `reth + op-node` | Migrar (o usar provider gestionado) |
| Finalidad | Asumida en `latest` | `latest` (~250ms reorg risk), `safe` (~12s), `finalized` (~12 min) | Para handlers críticos: aplicar optimista en `latest`, confirmar en `safe` |

**Bloque boundary mainnet**: 55.577.490 (12-may-2026 ~8am-6pm PT, ~10h downtime). Saigon ya migró 2026-02-05 en bloque 45.528.550.

**Acción inmediata**: hard-codear `RONIN_MAINNET_L2_BOUNDARY = 55_577_490n` en config y rutar backfill por `backfillSafeAcrossHardfork()` (ver reference). Aunque CryptoDuels desplegará Vault post-hardfork (todos los eventos del Vault son L2-only), USDC existe pre-hardfork y cualquier `getLogs` sobre USDC desde su deploy block cruzaría boundary.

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

**poll: true (viem 2.55+)**: Forzar polling via `eth_getLogs` incluso cuando el transport es WebSocket. Útil cuando `eth_subscribe` falla o cuando se quiere un cliente que no dependa de la suscripción WebSocket (ej. un proceso separado que solo poll). Si `poll: true` se pasa junto con un transport WebSocket, viem ignora `eth_subscribe` y usa polling con `eth_getLogs` como si fuera HTTP. (Fuente: https://viem.sh/docs/contract/watchContractEvent)
### fromBlock — Especificar bloque inicio (viem 2.55+)

viem `watchContractEvent` acepta `fromBlock: bigint` para especificar desde qué bloque comenzar a escuchar. Esto es útil cuando se quiere suscribirse a eventos nuevos empezando desde un bloque específico sin necesidad de backfill manual:

```ts
export function subscribeVaultEvents(
  client: PublicClient,
  address: Address,
  handlers: EventHandlers,
  fromBlock: bigint,
): () => void {
  return client.watchContractEvent({
    address,
    abi: VAULT_ABI,
    fromBlock, // comienza a escuchar desde este bloque
    onLogs: async (logs) => {
      for (const log of logs) {
        await processLog(log, handlers)
      }
    },
    onError: (err) => {
      logger.error({ err }, 'watchContractEvent error')
    },
  })
}
```

Uso en startup: `fromBlock = lastCheckpoint + 1n` para que la subscrición WS continúe exactamente donde quedó el backfill HTTP. Sin esta opción, `watchContractEvent` empieza desde `latest` y los eventos entre checkpoint y latest se pierden si no se hace backfill separadamente.

**Nota**: `fromBlock` en `watchContractEvent` se comporta como `toBlock` inclusive en `getLogs`. Si se backfilló hasta `lastBlock`, usar `fromBlock: lastBlock + 1n`.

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
**getLogs strict mode (viem 2.55+)**: Para eventos críticos de fondos (DuelResolved, Withdrawn), pasar `strict: true` filtra logs no-conformes al ABI y garantiza que `args` siempre estén definidos. Esto previene corrupción silenciosa si el ABI no coincide con el evento on-chain. Es una mejora de seguridad, no breaking change. (Fuente: https://viem.sh/docs/actions/public/getLogs#strict-mode)


## Reconnect Strategy

La estrategia robusta combina: watchdog heartbeat + exponential backoff + backfill al reconectar.

> **withRetry fix (viem 2.55.11, #4949)**: `withRetry` podía colgarse indefinidamente cuando `shouldRetry` o el delay callback lanzaban. Antes de 2.55.11, un error en estas callbacks hacía que el retry loop se quedara pending para siempre — impacta directamente la reconnect logic del worker. Actualizar a 2.55.11+ es crítico para la robustez de reconexión.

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
| Watchdog silence | No blocks in 30s (Ronin ~3s/block) | Force reconnect; if that fails → HTTP poll |

### HTTP Polling Configuration

```ts
// Ronin-specific: max 200 blocks per getLogs call (larger ranges may timeout or error)
const GETLOGS_BATCH_SIZE = 200n

// Polling interval: respect 100 req/s HTTP limit, leave room for operator txs
const POLL_INTERVAL_MS = 4_000   // ~0.25 req/s for polling alone

// Each poll cycle = 1 getBlockNumber + N getLogs requests (N = ceil(newBlocks / 200))
// At 3s/block and 4s interval → ~1-2 new blocks per cycle → 1 getLogs call
```

**Ronin-specific getLogs limit**: Ronin RPC nodes may timeout or return errors for ranges larger than ~200 blocks. Always chunk with `batchSize = 200n` (not the 500 used in generic examples). This applies to both backfill and steady-state polling.

### Replay, Dedup, Circuit Breaker, Metrics

Detalles de implementación (replay function, circuit breaker state, métricas alerting, batchSize por época) en `references/fallback-strategy.md`. Resumen:

- **Replay on WS recovery**: stop HTTP poll → `loadCheckpoint` → backfill gap con `GETLOGS_BATCH_SIZE` correcto por época → re-subscribe
- **Dedup cross-mode**: `txHash:logIndex` ya cubre overlap WS↔HTTP — no logic extra
- **Circuit breaker**: 3 HTTP fails consecutivos → degraded mode (exp backoff 30→60→120s, cap 5min) + WS retry cada 5 min + alert ops
- **Métricas clave**: `blockLag`, `modeSwitchCount`, `wsDisconnects`, `degradedTotalMs`. Alert thresholds: pre-L2 `blockLag > 50`, post-L2 `blockLag > 600` (~2.5 min en ambos casos)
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

### OP Stack L2: depositNonce Deduplication

viem 2.55.0+ retorna `depositNonce` y `depositReceiptVersion` en `getTransactionReceipt()` para OP Stack receipts (Ronin es OP Stack L2). Estos campos permiten deduplication mas robusta para L1↔L2 deposit events:

```ts
import type { TransactionReceipt } from 'viem'

function dedupeKeyWithNonce(log: Log, receipt?: TransactionReceipt): string {
  // depositNonce es único por L1 deposit en OP Stack — mejor que txHash solo
  if (receipt?.depositNonce !== undefined) {
    return `deposit:${receipt.depositNonce}:${log.logIndex}`
  }
  return `${log.transactionHash}:${log.logIndex}`
}
```

Uso: tras backfill, verificar receipt de cada txHash para capturar `depositNonce`. En restarts, el nonce sobrevive a reorgs mejor que txHash (el L1 deposit no cambia). Ideal para reconstrucción post-crash de estado de deposits.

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

### Deterministic Block Pinning (viem 2.55.1+)

viem 2.55.1+ permite pinning de block via `blockHash` + `requireCanonical` en funciones de verificación. Para event replay determinístico post-restart, verificar que el checkpoint block referenced no cambió:

```ts
import { createPublicClient, http } from 'viem'

async function verifyCheckpointBlock(client: ReturnType<typeof createPublicClient>, blockNumber: bigint): Promise<boolean> {
  // requireCanonical: solo blocks en canonical chain
  // blockHash: pinning al hash específico — si el block fue reorged, falla
  const block = await client.getBlock({ blockNumber, requireCanonical: true })
  return block !== null
}
```

Uso en startup: antes de backfill, verificar que `lastBlock` del checkpoint sigue siendo canonical. Si falla (reorg que incluyó el block del checkpoint), backfill desde `lastBlock - 1n` para re-processar el evento en la nueva chain.

## Árbol de Decisión

```
Tiempo real → WS watchContractEvent (wsClient)
  WS no disponible → HTTP getLogs polling (httpClient, 4s pre-L2 / 1s post-L2)
  Ambos fallan → Degraded mode (ver WS→HTTP Fallback Strategy)
Backfill/histórica → getLogs httpClient
  Pre-L2 (sidechain) → batchSize 200n
  Post-L2 (OP Stack) → batchSize 2000n
  Cruza boundary 12-may-2026 → split obligatorio (ver post-l2-hardfork.md)
Duplicado → (txHash, logIndex) Set/DB → skip
Startup → loadCheckpoint → backfillSafeAcrossHardfork → subscribe → watchdog
Fondos críticos (Withdrawn, DuelResolved payout) → confirmar en `safe` block tag (~12s post-L2)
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
| `pollingInterval` < 2000ms con HTTP Ronin pre-L2 | Rate limit (100 req/s, 140k/día) | Mínimo 4000ms pre-L2; 1000ms post-L2 (block 250ms) |
| `getLogs(fromBlock, toBlock)` cruzando L1↔L2 boundary | Error o resultado parcial silencioso (chain ID 2020 mainnet, 202601 Saigon) | Detectar boundary y splittear en dos llamadas — ver `references/post-l2-hardfork.md` |
| Pagar `DuelResolved` o `Withdrawn` desde `latest` post-L2 | Reorg de 1-2 bloques puede invalidar el evento → doble pago / pérdida | Esperar `safe` block tag (~12s post-L2) antes de mover fondos críticos |
| Mantener constantes `BATCH_SIZE=200n` / `POLL=4000ms` post-hardfork | Sub-utilizas RPC paid; lag innecesario post-L2 | Re-tunear a `2000n` / `1000ms` con feature flag tras hardfork verification |
| SIWE `verifySiweMessage` con tiempo no-RFC-3339 | viem 2.55.16+ lanza error si `time` no es RFC 3339 ISO 8601 — WS auth falla silenciosamente | Asegurar que el SIWE client genera `time` en formato RFC 3339 (ISO 8601 o RFC 2822) |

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
| Internal State (`balanceCache`, `activeDuels`) | Real-time game state | < 1 block (~3s) |
| WebSocket Notifications | Push updates to players | < 1 block |
| Analytics / Stats | Player history, statistics | Best-effort |
| Reconciliation | Verify `sum(balances) == USDC.balanceOf(vault)` | Periodic |

Consumer lag is explicit: `blockLag = currentHead - lastProcessedBlock`. Alert if > 50 blocks (~2.5 min). Always recoverable via checkpoint replay.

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

These are rare events. Poll every 100 blocks (~5 min on Ronin), not real-time WS subscription:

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

## 13a. Operator Fee Estimation — Post-Isthmus (viem 2.55.17+)

viem 2.55.17 cambiao la forma de estimar gas para transactions L2 OP Stack (ronin es OP Stack Isthmus). La formula manual que usaba `estimateFeesPerGas` con L1Block params ya no es precisa — se usa la funcion `getOperatorFee()` del Gas Price Oracle.

**Impacto en CryptoDuels**: Si el worker usa gas estimation manual en event handlers (e.g. al responder a un evento `DuelResolved` con una operator tx), la formula antigua puede dar estimaciones incorrectas en Ronin post-Isthmus.

```typescript
import { getOperatorFee, toCoin } from 'viem/op';
import { http, toHex, type PublicClient } from 'viem';

// Nueva forma (viem >= 2.55.17):
const operatorFee = await getOperatorFee(http(client), {
  account: toHex(vaultAddress, { size: 20 }),  // 20 bytes, 0x-prefixed
  request: {
    account: fromAddress,
    value: amount,
    data: '0x...' as `0x${string}`,
  },
});
// Retorna { baseFee, gasLimit, l1Fee } — convertir a RON con `toCoin(l1Fee)`
```

**Fuente**: Fixed Operator Fee estimation — viem 2.55.17 (#4290): https://github.com/wevm/viem/pull/4290

---

## 13b. SIWE RFC 3339 Date-Time Required (viem 2.55.16+)

viem 2.55.16 (`#4990`: https://github.com/wevm/viem/pull/4990) hizo `verifySiweMessage` mas estricto: el campo `time` del mensaje SIWE ahora DEBE ser un string RFC 3339 date-time (ISO 8601). viem rechaza mensajes con timestamp invalido.

**Impacto en CryptoDuels**: Durante WS auth, si el cliente (Tanto Widget, Ronin Wallet) envia el timestamp en formato no-RFC-3339, la autenticacion falla con viem 2.55.16+. Esto puede pasar si un cliente viejo usa formato no-estandar.

**Formato correcto**:
```
"2025-08-11T20:31:00Z"           // ✅ RFC 3339 (recomendado)
"Mon, 11 Aug 2025 20:31:00 GMT"  // ✅ RFC 2822 (también valido)
"2025-08-11T20:31:00"            // ❌ Sin timezone — RECHAZADO
```

**No impacta el worker** (donde se verifica el mensaje del cliente). El problema es si el cliente genera el SIWE message con timestamp invalido — el cliente fallara generando el mensaje, no el worker.

**Fuente**: Required EIP-4361 / RFC 3339 date-time strings — viem 2.55.16: https://github.com/wevm/viem/pull/4990

---

## 13c. Tempo Zone Deposit Bounds — No-Impact for CryptoDuels (viem 2.55.15+)

viem 2.55.15 (`#5002`: https://github.com/wevm/viem/pull/5002) bounded encrypted Zone deposits a el parent-chain portal caller. Tambien, viem 2.55.18 (`#5016`: https://github.com/wevm/viem/pull/5016) renameo Tempo Earn `recoveryRecipient` → `tempoRefundRecipient`.

**Impacto CryptoDuels: NULO** — CryptoDuels no usa Tempo Earn, Tempo Zone, ni funciones de deposit/withdraw a Tempo. Vault contract solo usa USDC ERC-20 en Ronin L2.

**Fuente**: Tempo Zone bounds: https://github.com/wevm/viem/pull/5002 · Tempo rename: https://github.com/wevm/viem/pull/5016

---

## 13d. hexToBigInt/hexToNumber Odd-Length Fix — Defensive Decode (viem 2.56.2+)

viem 2.56.2 (PR #4913: https://github.com/wevm/viem/pull/4913) fixing `hexToBigInt`/`hexToNumber` con hex firmado de longitud impar — antes producía valores erróneos silenciosos en vez de revertir. También `isHash` false positive con hex de 63 chars (PR #5042: https://github.com/wevm/viem/pull/5042).

**Impacto en CryptoDuels**: Durante replay de eventos post-restart o backfill, viem decodifica `log.data` via `hexToBigInt`/`hexToNumber`. Con viem < 2.56.2, un hex de longitud impar en campos `uint256` o `uint128` del Vault ABI (amounts, balances) producía valores incorrectos silenciosos — nunca un error visible. Esto podía causar balances corruptos o prizes incorrectos en el estado reconstruido.

**Acción**: Si se hace replay/backfill de eventos legacy (pre-deploy, o USDC transfer logs con data sin pad), actualizar a viem ≥ 2.56.2. Para CryptoDuelsVault (eventos propios con ABI conocido), el riesgo es bajo porque los amounts siempre tienen hex par (USDC 6 decimales = 8 hex chars), pero es una mejora defensiva gratuita.

**No impacta**: `watchContractEvent` en tiempo real (ya decodifica correctamente por diseño). Solo afecta decodificación de `log.data` crudo en scripts de replay o reconciliación manual.

**Fuente**: hexToBigInt/hexToNumber odd-length fix: https://github.com/wevm/viem/pull/4913 · isHash false positive: https://github.com/wevm/viem/pull/5042

## Mapa de Contenido

| Archivo | Descripción | Cuándo leer |
|---------|-------------|-------------|
| `references/reconnect-strategy.md` | Implementación completa reconnect con exponential backoff + watchdog | Al implementar el watchdog |
| `references/getlogs-polling.md` | Polling loop completo, sliding window, backfill batch | Al implementar backfill o fallback polling |
| `references/custom-ws-transport.md` | Custom transport para X-API-Key en WebSocket header | Si el proveedor requiere header auth en WS |
| `references/ronin-rate-limits.md` | Rate limits detallados Ronin WS/HTTP y estrategia de throttling | Al dimensionar polling intervals |
| `references/post-l2-hardfork.md` | Hardfork 12-may-2026: boundary L1↔L2, retuning chunking/polling, finality tags, checklists | Al planear cutover, debug post-L2, o backfill que cruce 55.577.490 |
| `references/fallback-strategy.md` | Detalles WS↔HTTP↔degraded: replay function, circuit breaker state, métricas alerting, batchSize por época, state machine | Al implementar el fallback completo, debug de mode switching, o configurar alerts |
| viem 2.55.11 withRetry fix | #4949 — no hanging en retry callbacks | https://github.com/wevm/viem/pull/4949 |
| viem 2.55.13 expiring nonces | #4967 — expiring nonces no consumen slots sequenciales | https://github.com/wevm/viem/pull/4967 |
| viem 2.55.15 Tempo Zone deposit bounds | #5002 — no-impact para CryptoDuels | https://github.com/wevm/viem/pull/5002 |
| viem 2.55.16 SIWE RFC 3339 | #4990 — breaks SIWE auth con timestamp invalido | https://github.com/wevm/viem/pull/4990 |
| viem 2.55.17 Operator Fee post-Isthmus | #4290 — getOperatorFee() del Gas Price Oracle | https://github.com/wevm/viem/pull/4290 |
| viem 2.55.18 Tempo Earn rename | #5016 — no-impact para CryptoDuels | https://github.com/wevm/viem/pull/5016 |
| viem 2.55.19 Patch-only | Morph Tachyon, multisig, YNX — todo nulo para Ronin/CryptoDuels | https://github.com/wevm/viem/releases/tag/viem%402.55.19 |
| viem 2.56.2 hexToBigInt odd-length fix | #4913 — hexToBigInt/hexToNumber odd-length silencioso, mejora defensiva replay | https://github.com/wevm/viem/pull/4913 |
