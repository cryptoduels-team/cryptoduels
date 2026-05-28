# getLogs Polling — Backfill y Fallback HTTP

## Cuándo usar getLogs en lugar de watchContractEvent

- Startup backfill (recuperar eventos perdidos desde el último checkpoint)
- Durante reconexión WS (gap entre última block conocida y head actual)
- Fallback completo si WS no está disponible
- Queries históricas puntuales (analytics, debug)

## Constantes por Época

```ts
// Pre-L2 / Ronin sidechain (block < 55_577_490n mainnet, < 45_528_550n Saigon)
const BATCH_SIZE_PRE_L2    = 200n     // nodos L1 pueden timeout con rangos > ~200
const POLL_INTERVAL_PRE_L2 = 4_000   // ~3s/block → 1-2 bloques por ciclo

// Post-L2 / OP Stack (block ≥ boundary)
const BATCH_SIZE_POST_L2    = 2000n   // ~67 min historia @ 2s; paid RPC soporta hasta 10k
const POLL_INTERVAL_POST_L2 = 2_000  // ~2s/block (medido) → ~1 bloque por ciclo

// Selección automática
const RONIN_MAINNET_L2_BOUNDARY = 55_577_490n
const RONIN_SAIGON_L2_BOUNDARY  = 45_528_550n

function epochConstants(currentHead: bigint, boundary: bigint) {
  return currentHead >= boundary
    ? { batchSize: BATCH_SIZE_POST_L2, pollInterval: POLL_INTERVAL_POST_L2 }
    : { batchSize: BATCH_SIZE_PRE_L2,  pollInterval: POLL_INTERVAL_PRE_L2  }
}
```

## Polling Loop Completo (HTTP Fallback)

Usar cuando WS no está disponible y se necesita escucha continua via HTTP.

```ts
import { createPublicClient, http } from 'viem'
import { loadCheckpoint, saveCheckpoint } from './checkpoint'

export async function startHttpPollingFallback(
  client: PublicClient,
  vaultAddress: Address,
  vaultAbi: Abi,
  handlers: EventHandlers,
  boundary: bigint,  // RONIN_MAINNET_L2_BOUNDARY o RONIN_SAIGON_L2_BOUNDARY
): Promise<() => void> {
  let running = true
  let cursor = await loadCheckpoint()

  async function poll(): Promise<void> {
    while (running) {
      try {
        const head = await client.getBlockNumber()
        const { batchSize, pollInterval } = epochConstants(head, boundary)

        if (cursor >= head) {
          await sleep(pollInterval)
          continue
        }

        // Procesar en batches epoch-aware
        while (cursor < head && running) {
          // Si cursor está cerca del boundary, ajustar epoch para ese batch
          const { batchSize: bs } = epochConstants(cursor, boundary)
          const toBlock = cursor + bs - 1n < head ? cursor + bs - 1n : head

          const logs = await client.getLogs({
            address: vaultAddress,
            abi: vaultAbi,
            fromBlock: cursor,
            toBlock,
          })

          for (const log of logs) {
            await processLog(log, handlers)
          }

          cursor = toBlock + 1n
          await saveCheckpoint(toBlock)
        }

        await sleep(pollInterval)

      } catch (err) {
        logger.error({ err, cursor }, 'getLogs polling error')
        const head = await client.getBlockNumber().catch(() => cursor)
        const { pollInterval } = epochConstants(head, boundary)
        await sleep(pollInterval * 2)  // backoff en error
      }
    }
  }

  poll().catch(err => logger.error({ err }, 'Polling loop crashed'))
  return () => { running = false }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}
```

## Backfill al Startup / Reconexión

Función one-shot para backfill de un rango específico. Usa `backfillSafeAcrossHardfork`
(definida en `post-l2-hardfork.md`) cuando el rango puede cruzar el boundary L1↔L2.

```ts
export async function backfillRange(
  client: PublicClient,
  contracts: Array<{ address: Address; abi: Abi; name: string }>,
  fromBlock: bigint,
  toBlock: bigint,
  batchSize: bigint,  // calcula el caller según época (200n pre-L2, 2000n post-L2)
): Promise<void> {
  logger.info({ fromBlock, toBlock, blocks: toBlock - fromBlock }, 'Starting backfill')

  for (const contract of contracts) {
    let cursor = fromBlock

    while (cursor <= toBlock) {
      const end = cursor + batchSize - 1n < toBlock
        ? cursor + batchSize - 1n
        : toBlock

      const logs = await client.getLogs({
        address: contract.address,
        abi: contract.abi,
        fromBlock: cursor,
        toBlock: end,
      })

      logger.debug({ contract: contract.name, fromBlock: cursor, toBlock: end, count: logs.length }, 'Backfill batch')

      for (const log of logs) {
        await processLog(log, handlers)
      }

      cursor = end + 1n
    }
  }

  logger.info('Backfill complete')
}
```

## getLogs multi-evento en un solo request

Si el contrato emite múltiples eventos y tienes el ABI completo, un solo getLogs sin `eventName` trae todos los eventos del contrato para ese rango. Con el ABI completo, viem los decodifica automáticamente y popula `log.eventName` y `log.args`.

```ts
// Sin event filter → todos los eventos del address
const allLogs = await client.getLogs({
  address: VAULT_ADDRESS,
  abi: VAULT_ABI,           // ABI completo con DuelCreated, DuelResolved, Deposited, Withdrawn
  fromBlock: 1_000_000n,
  toBlock: 1_002_000n,      // post-L2: hasta 2000 bloques por batch en paid RPC
})

// Log.eventName estará poblado: 'DuelCreated' | 'DuelResolved' | 'Deposited' | 'Withdrawn'
for (const log of allLogs) {
  switch (log.eventName) {
    case 'DuelCreated':  handleDuelCreated(log.args); break
    case 'DuelResolved': handleDuelResolved(log.args); break
    // ...
  }
}
```

## Combinación multi-contrato (Vault + VRF Coordinator)

```ts
// Un getLogs por contrato — no se pueden mezclar addresses en un solo request fiablemente
// (viem soporta address[] pero el RPC puede no soportarlo)
const [vaultLogs, vrfLogs] = await Promise.all([
  client.getLogs({ address: VAULT_ADDRESS, abi: VAULT_ABI, fromBlock, toBlock }),
  client.getLogs({ address: VRF_ADDRESS,   abi: VRF_ABI,  fromBlock, toBlock }),
])

// Merge y ordenar por blockNumber, logIndex para procesar en orden
const allLogs = [...vaultLogs, ...vrfLogs].sort((a, b) => {
  const blockDiff = Number(a.blockNumber! - b.blockNumber!)
  if (blockDiff !== 0) return blockDiff
  return Number(a.logIndex - b.logIndex)
})
```

## Throttling para Ronin (resumen)

| Época | batchSize | pollInterval | Req/día (steady) | Budget Chainstack free |
|-------|-----------|-------------|-----------------|------------------------|
| Pre-L2 | 200n | 4.000ms | ~21.600 | 0.7% |
| Post-L2 | 2000n | 1.000ms | ~86.400 | 2.9% |

Con proveedor paid (Alchemy/Chainstack Growth): holgura suficiente en ambas épocas.
Ver `references/ronin-rate-limits.md` para presupuesto completo incluyendo operator txs.
