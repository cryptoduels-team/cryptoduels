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
allowed-tools: Read Edit Write Glob Grep Bash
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
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# EVM Event Listener — viem on Ronin (Node.js Worker)

## Contexto del Proyecto (CryptoDuels)

El worker en `apps/worker/` necesita escuchar 4 eventos del Vault contract + callbacks VRF:
- `DuelCreated(bytes32 duelId, address player1, address player2, uint256 amount)`
- `DuelResolved(bytes32 duelId, address winner, uint256 prize)`
- `Deposited(address player, uint256 amount)`
- `Withdrawn(address player, uint256 amount)`
- VRF callback: `RandomSeedFulfilled(bytes32 requestId, uint256 seed)` (emitido por VRF contract)

Stack: viem (ya incluido via Wagmi/tanto-widget en frontend; instalar en worker), Ronin RPC con `X-API-Key`, Redis para checkpoint de bloque.

## Conceptos Clave

### Dos modos en viem

| Modo | Transport | Mecanismo | Cuándo usar |
|------|-----------|-----------|-------------|
| WebSocket subscription | `webSocket()` | `eth_subscribe` → push | Default en producción |
| HTTP polling | `http()` | `eth_getLogs` cada N ms | Fallback o sin WS |

`watchContractEvent` elige automáticamente según el transport. Con WS usa `eth_subscribe`; con HTTP usa polling con `eth_newFilter` (o `getLogs` si `eth_newFilter` no está soportado).

**Gotcha crítico**: viem's WS auto-reconnect está roto en varias versiones (issues #877, #2325, #2563). No confiar en él — implementar reconnect propio.

**Gotcha getLogs inclusividad**: `fromBlock`/`toBlock` son ambos inclusive (como `BETWEEN` en SQL).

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
    default: { http: ['https://api.roninchain.com/rpc'], webSocket: ['wss://api-gateway.skymavis.com/rpc/socket'] }
  }
})

// Sky Mavis requiere X-API-Key header + permiso "Ronin WebSocket" en Developer Console
// WS endpoint: wss://api-gateway.skymavis.com/rpc/socket (mainnet)
//              wss://api-gateway.skymavis.com/rpc/testnet-socket (Saigon)
// NOTA: Sky Mavis está deprecando Skynet. Migrar a Chainstack/dRPC/Moralis en producción.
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

// Para eventos de VRF (contrato diferente)
export function subscribeVrfEvents(client, vrfAddress, handler) {
  return client.watchContractEvent({
    address: vrfAddress,
    abi: VRF_ABI,
    eventName: 'RandomSeedFulfilled',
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
¿Necesito recibir eventos en tiempo real?
  └─ Sí → watchContractEvent con webSocket transport
     ¿RPC soporta WS con API key?
       └─ Sí (Sky Mavis / Chainstack) → wsClient
       └─ No → httpClient con poll:true, pollingInterval:4000
  └─ No (backfill/query histórica) → getLogs con httpClient

¿El WS cayó?
  └─ Backfill con getLogs desde checkpoint → reconectar WS → reactivar watch

¿Log duplicado?
  └─ Verificar (txHash, logIndex) en Set/DB → skip si existe

¿Startup?
  └─ loadCheckpoint → backfill → subscribe → watchdog
```

## Anti-Patrones

| Anti-patrón | Consecuencia | Solución |
|-------------|-------------|----------|
| Confiar en auto-reconnect nativo de viem WS | Eventos perdidos silenciosamente | Implementar reconnect propio con watchdog |
| `fromBlock: 'latest'` en startup | Pierdes eventos durante downtime | Usar checkpoint persistido |
| No deduplicar por `(txHash, logIndex)` | Procesar duplicados en backfill+subscribe overlap | Set o unique key en DB |
| `batchSize` ilimitado en getLogs | Timeout o 429 en Ronin (140k req/día) | Máx 500-1000 bloques por request |
| Guardar checkpoint solo al cerrar | Gap de eventos en crash | Guardar tras cada batch exitoso |
| Usar `watchContractEvent` con `fallback()` transport | El transport type es "fallback", no "webSocket" → polling forzado, no subscriptions | Clientes separados: wsClient + httpClient |
| Ignorar `log.removed === true` | Estado corrupto en reorgs | Deshacer o reprocessar el evento |
| `pollingInterval` < 2000ms con HTTP Ronin | Rate limit (100 req/s, 140k/día) | Mínimo 4000ms para polling |

## Mapa de Contenido

| Archivo | Descripción | Cuándo leer |
|---------|-------------|-------------|
| `references/reconnect-strategy.md` | Implementación completa reconnect con exponential backoff + watchdog | Al implementar el watchdog |
| `references/getlogs-polling.md` | Polling loop completo, sliding window, backfill batch | Al implementar backfill o fallback polling |
| `references/custom-ws-transport.md` | Custom transport para X-API-Key en WebSocket header | Si el proveedor requiere header auth en WS |
| `references/ronin-rate-limits.md` | Rate limits detallados Ronin WS/HTTP y estrategia de throttling | Al dimensionar polling intervals |
