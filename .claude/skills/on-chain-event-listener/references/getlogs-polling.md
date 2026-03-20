# getLogs Polling — Backfill y Fallback HTTP

## Cuándo usar getLogs en lugar de watchContractEvent

- Startup backfill (recuperar eventos perdidos desde el último checkpoint)
- Durante reconexión WS (gap entre última block conocida y head actual)
- Fallback completo si WS no está disponible
- Queries históricas puntuales (analytics, debug)

## Polling Loop Completo (HTTP Fallback)

Usar cuando WS no está disponible y se necesita escucha continua via HTTP.

```ts
import { createPublicClient, http, parseAbi } from 'viem'
import { loadCheckpoint, saveCheckpoint } from './checkpoint'

const POLLING_INTERVAL_MS = 4_000   // 4s mínimo en Ronin (3s/bloque, 100 req/s limit)
const BATCH_SIZE = 500n             // bloques por getLogs request

export async function startHttpPollingFallback(
  client: PublicClient,
  vaultAddress: Address,
  vaultAbi: Abi,
  handlers: EventHandlers,
): Promise<() => void> {
  let running = true
  let cursor = await loadCheckpoint()

  async function poll(): Promise<void> {
    while (running) {
      try {
        const head = await client.getBlockNumber()

        if (cursor >= head) {
          // No hay bloques nuevos — esperar
          await sleep(POLLING_INTERVAL_MS)
          continue
        }

        // Procesar en batches para no exceder límites de Ronin
        while (cursor < head && running) {
          const toBlock = cursor + BATCH_SIZE - 1n < head
            ? cursor + BATCH_SIZE - 1n
            : head

          const logs = await client.getLogs({
            address: vaultAddress,
            abi: vaultAbi,      // viem decodifica args automáticamente con abi
            fromBlock: cursor,
            toBlock,
          })

          for (const log of logs) {
            await processLog(log, handlers)
          }

          cursor = toBlock + 1n
          await saveCheckpoint(toBlock)
        }

        await sleep(POLLING_INTERVAL_MS)

      } catch (err) {
        logger.error({ err, cursor }, 'getLogs polling error')
        await sleep(POLLING_INTERVAL_MS * 2)  // Backoff en error
      }
    }
  }

  // Iniciar en background (no await)
  poll().catch(err => logger.error({ err }, 'Polling loop crashed'))

  return () => { running = false }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}
```

## Backfill al Startup / Reconexión

Función one-shot para backfill de un rango específico:

```ts
export async function backfillRange(
  client: PublicClient,
  contracts: Array<{ address: Address; abi: Abi; name: string }>,
  fromBlock: bigint,
  toBlock: bigint,
  batchSize = 500n,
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
  fromBlock: 1000000n,
  toBlock: 1000500n,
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

## Combinación multi-contrato (Vault + VRF)

```ts
// Un getLogs por contrato — no se pueden mezclar addresses en un solo request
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

## Throttling para Ronin HTTP

Ronin HTTP limits: 100 req/s, 140k req/día.

Con `POLLING_INTERVAL_MS = 4000` y `batchSize = 500`:
- En modo catch-up: ~1 req/s para getLogs + 1 req getBlockNumber = ~2 req/s → bien dentro del límite
- En modo steady: 1 req cada 4s = ~21.600 req/día → ~15% del límite diario
- Dejar margen para operator transactions (createDuel, etc.)

Si el worker también envía txs, reservar al menos 50% del daily budget para operator.
