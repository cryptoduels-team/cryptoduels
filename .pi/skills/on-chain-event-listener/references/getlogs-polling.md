# getContractEvents — polling, backfill y chunks

> Verificado: 2026-11-17 contra `apps/worker/src/events/{listener,block-sweeper,constants}.ts` y `packages/shared/src/lib/rpc-log-range.ts`. Fuente del límite de rango: medición propia 2026-10-25 (ver `post-l2-hardfork.md`).

## Cuándo se usa HTTP

- Replay al arrancar (`EventListener.start` → `replayMissedEvents`)
- Fallback completo cuando el WS cae o `RONIN_WS_URL` no está configurado
- Cualquier reconciliación puntual (reorg, script, test E2E)
- Consultas desde `apps/web` (`fetchContractEventsChunks` en los hooks de verificación de resultado)

Lo que **no** se usa en este repo: `client.getLogs`. El listener usa `getContractEvents` porque el `abi` va ya en la llamada, el resultado viene decodificado (`eventName`/`args`) y `strict: true` está disponible.

## Constantes reales

```ts
// apps/worker/src/events/constants.ts
export const CHUNK_SIZE      = Number(process.env.RONIN_MAX_BLOCK_RANGE ?? '200');
export const CHUNK_PRE_L2    = Number(process.env.RONIN_MAX_BLOCK_RANGE_PRE_L2  ?? CHUNK_SIZE);
export const CHUNK_POST_L2   = Number(process.env.RONIN_MAX_BLOCK_RANGE_POST_L2 ?? CHUNK_SIZE);

// packages/shared/src/lib/rpc-log-range.ts
export const MAX_BLOCKS_INCLUSIVE = 200n;   // 200 inclusive; 201 → -32602
```

No existe `GETLOGS_BATCH_SIZE`, ni `2000n`, ni `10_000n` en este repo. Ambas épocas usan 200: el límite lo pone el endpoint, no el hardfork. Si algún día un endpoint dedicado acepta más, se sube por env (`RONIN_MAX_BLOCK_RANGE*`) y se re-mide; no se cambia el default a ciegas.

## Polling loop (fallback)

```ts
// apps/worker/src/events/listener.ts (resumen fiel)
const tick = async () => {
  try {
    if (Effect.runSyncExit(checkListenerCB(this.cbRef))._tag === 'Failure') return;  // CB abierto
    const latestBlock = await getBlockNumberSafe(this.httpClient);   // latest - 2
    if (latestBlock > this.lastProcessedBlock) {
      await withTimeout(sweepBlocks(this.lastProcessedBlock + 1n, latestBlock,
        (fb, tb) => this.fetchAndProcess(fb, tb, true)), SWEEP_TIMEOUT_MS, 'poll-sweep');
      if (this.wsClient) this.tryReconnectWs();
    }
    recordListenerSuccess(this.cbRef);
  } catch (err) {
    recordListenerFailure(this.cbRef);
    logger.error('events:polling_error', { error: ... });
  } finally {
    if (this.isPolling) this.pollingTimer = setTimeout(() => void tick(), this.cfg.eventsPollIntervalMs);
  }
};
```

Puntos que se rompen si los cambias:

- `setTimeout` encadenado, no `setInterval`: no hay ticks solapados ni dos barridos concurrentes escribiendo checkpoint.
- `eventsPollIntervalMs` viene de `EVENTS_POLL_INTERVAL_MS` (**default 2000**). A 2 s/bloque, un tick ≈ 1 bloque nuevo.
- `SWEEP_TIMEOUT_MS = 30_000` acota el barrido completo del tick; al expirar cuenta como fallo para el circuit breaker.
- `getBlockNumberSafe()` pide `getBlock({ blockTag: 'latest' })` y devuelve `number - 2`; el `getBlock({ blockTag: 'safe' })` solo alimenta el log de lag y su fallo no rompe el tick.

## Backfill de un rango

```ts
// Una llamada por chunk. strict: true filtra logs no conformes al ABI.
await sweepBlocks(fromBlock, toBlock, async (fb, tb) => {
  const logs = await client.getContractEvents({
    address, abi: vaultAbi, fromBlock: fb, toBlock: tb, strict: true,
  });
  sortLogs(logs);              // viem no garantiza orden; el checkpoint lo exige
  await onLogs(logs);
});
```

`sweepBlocks` corta en el boundary L1↔L2 y elige `CHUNK_PRE_L2`/`CHUNK_POST_L2` por bloque, así el caller no necesita saber en qué época está.

Para código fuera del listener (frontend, reconciliación, scripts) usa el helper compartido:

```ts
import { fetchContractEventsChunks } from '@cryptoduels/shared/lib/rpc-log-range';

const logs = await fetchContractEventsChunks(client, { address, abi }, fromBlock, 'latest');
```

- Ventanas consecutivas de ≤200 inclusive, **sin hueco ni solape**.
- `toBlock: 'latest'` se resuelve a número antes de pedir: nunca se envía `fromBlock..latest`, que es exactamente la forma que el RPC rechaza.
- **Fail-closed**: cualquier error de chunk propaga con el rango intentado en el mensaje. Un RPC inalcanzable nunca se confunde con "el evento no ocurrió".

## Multi-evento en una llamada

Sin `eventName`, una sola llamada devuelve todos los eventos del contrato decodificados. Es lo que hace el listener: el `switch` de `EventProcessor` reparte por `decoded.eventName`.

```ts
const logs = await client.getContractEvents({ address: vault, abi: vaultAbi, fromBlock, toBlock, strict: true });
for (const log of logs) { /* log.eventName: 'DuelCreated' | 'DuelResolved' | ... */ }
```

No mezcles direcciones en una llamada "para ahorrar": el repo tiene un solo contrato escuchado. Si hiciera falta un segundo, serían dos barridos independientes con checkpoint propio (y un ADR que justifique la segunda fuente de verdad).

## Throttling

| Modo | Requests por tick | A 2 s/bloque |
|---|---|---|
| Steady (WS caído) | `getBlock` latest + `getBlock` safe + 1 `getContractEvents` | ~3 req / 2 s |
| Catch-up | 2 + `ceil(bloques/200)` | hueco de 30 min = 900 bloques = 5 requests |

El listener es uno por worker, no uno por jugador: miles de concurrentes no multiplican estas cifras. Las cifras de rate limit por proveedor no son verificables como dato duro — ver `ronin-rate-limits.md`.
