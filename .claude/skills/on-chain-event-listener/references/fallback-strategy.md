# WS ↔ HTTP Fallback Strategy — Detailed Implementation

> Verificado: 2026-05-01. Cubre detalles del WS→HTTP→degraded mode lifecycle. La sección compacta vive en `SKILL.md` (Mode Lifecycle + Fallback Triggers).

## Replay on WS Recovery

When WS reconnects after operating in HTTP fallback mode, replay the gap before re-subscribing:

```ts
async function switchToWs(wsClient: PublicClient, handlers: EventHandlers): Promise<void> {
  // 1. Stop HTTP polling
  stopHttpPolling()

  // 2. Replay missed blocks (HTTP poll may have a small gap)
  const lastBlock = await loadCheckpoint()
  const head = await httpClient.getBlockNumber()
  if (lastBlock < head) {
    // Pre-L2 use 200n, post-L2 use 2000n (see post-l2-hardfork.md)
    await backfillLogs(httpClient, contracts, lastBlock + 1n, head, GETLOGS_BATCH_SIZE)
  }

  // 3. Subscribe via WS — events from head onward
  state.unwatch = subscribeVaultEvents(wsClient, VAULT_ADDRESS, handlers)
  state.mode = 'ws'
  metrics.modeSwitch('http', 'ws')

  logger.info({ fromBlock: lastBlock, toBlock: head }, 'Replayed and switched back to WS')
}
```

## Deduplication Across Mode Switches

Mode transitions (WS→HTTP, HTTP→WS) create overlap windows where the same event may arrive from both `getLogs` backfill and WS subscription. The `txHash:logIndex` dedup key handles this — no additional logic needed:

- In-memory `Set<string>` catches intra-session duplicates
- DB unique key catches cross-restart duplicates

See SKILL.md "Event Deduplication" section for the canonical dedup function.

## Circuit Breaker (HTTP Polling Failures)

If HTTP polling also fails (3 consecutive failures), enter degraded mode. Track state:

```ts
interface CircuitBreakerState {
  httpConsecutiveFailures: number
  mode: 'ws' | 'http' | 'degraded'
  degradedSince: number | null   // timestamp
  wsRetryAt: number | null       // next WS retry timestamp
}
```

In degraded mode:
- Retry HTTP polling with exponential backoff: **30s → 60s → 120s, cap 5 min**
- Attempt WS reconnect every 5 minutes
- **No events are processed** — the worker is aware it has a gap
- On recovery, replay from `lastProcessedBlock + 1` to current head before resuming
- Alert ops team (Sentry/PagerDuty/Discord) immediately on entering degraded mode

## Listener Metrics

```ts
interface ListenerMetrics {
  currentMode: 'ws' | 'http' | 'degraded'
  modeSwitchCount: number          // WS↔HTTP switches since startup
  wsDisconnects: number            // Total WS disconnections
  wsSubsUsedToday: number          // Toward 100/day limit
  httpPollErrors: number           // Total HTTP poll failures
  lastProcessedBlock: bigint       // Current checkpoint
  blockLag: bigint                 // headBlock - lastProcessedBlock
  lastEventAt: number              // Last processed event timestamp
  degradedTotalMs: number          // Cumulative degraded mode time
}
```

**Alerting thresholds** (sintonizar por época):
- Pre-L2: alert if `blockLag > 50` (~2.5 min at 3s/block) or `degradedTotalMs > 0` in 5 min window
- Post-L2: alert if `blockLag > 75` (~2.5 min at ~2s/block, medido) — same temporal threshold, ~1.5× more blocks than pre-L2

## Network-Aware batchSize

The backfill function accepts `batchSize`. Use the right value per network/era:

```ts
const GETLOGS_BATCH_SIZE = isPostL2() ? 2000n : 200n

// Pre-L2 Ronin (sidechain): max ~200 blocks per call
await backfillLogs(httpClient, VAULT_ADDRESS, VAULT_ABI, lastBlock + 1n, currentHead, 200n)

// Post-L2 (OP Stack): paid RPC supports 2000-10000 (Chainstack/Alchemy)
await backfillLogs(httpClient, VAULT_ADDRESS, VAULT_ABI, lastBlock + 1n, currentHead, 2000n)
```

For boundary-crossing backfills, use `backfillSafeAcrossHardfork()` from `post-l2-hardfork.md`.

## State Machine Visualization

```
                ┌──────┐  WS recovered + replay
        ┌──────►│  WS  │◄──────────────────┐
        │       └──┬───┘                   │
        │          │ onError /             │
WS OK   │          │ 3 reconnect fails     │
on init │          ▼                       │
        │       ┌──────┐                   │
        └───────│ HTTP │───────────────────┘
                └──┬───┘
                   │ 3 HTTP fails
                   ▼
                ┌──────────┐
                │ DEGRADED │ ──[retry exp backoff]──┐
                └──────────┘                        │
                     ▲                              │
                     └──────────────────────────────┘
```
