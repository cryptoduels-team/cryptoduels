# concurrency-patterns — reference material

## 17. CryptoDuels-Specific Patterns

### 17a. Serialized Nonce Queue (Operator Wallet)

Single promise chain per operator address. All nonce allocation happens inside `fn()` serially.
Same pattern as §9 message serializer — applied to tx submissions.

```typescript
const opQueue = new Map<string, Promise<void>>();
export function enqueueOperatorTx(operator: string, fn: () => Promise<void>): void {
  const prev = opQueue.get(operator) ?? Promise.resolve();
  opQueue.set(operator, prev.then(fn).catch(err =>
    logger.error({ action: 'operator_tx_failed', operator, err, timestamp: new Date().toISOString() }, 'Operator tx error')
  ));
}
```

Full typed implementation with JSON logs → `references/cryptoduels-patterns.md` → `nonce-queue.ts`.

### 17b. In-Flight WS Message Dedupe

`Set<string>` tracks active operation keys. Second call with same key is dropped immediately
before entering the serializer queue (§9). Key format: `${operation}:${entityId}`.

```typescript
const inFlight = new Set<string>();
function dedupeEnqueue(key: string, address: string, handler: () => Promise<void>): void {
  if (inFlight.has(key)) return;
  inFlight.add(key);
  serializer.enqueue(address, async () => {
    try { await handler(); } finally { inFlight.delete(key); }
  });
}
```

Full class implementation → `references/cryptoduels-patterns.md` → `in-flight-dedupe.ts`.

### 17c. Debounce Balance Refresh

`Map<address, NodeJS.Timeout>` — cancel previous timer on each new call. Default 300ms.
Cancel on player disconnect: `clearTimeout(balanceTimers.get(address))`.

```typescript
const balanceTimers = new Map<string, NodeJS.Timeout>();
export function scheduleBalanceRefresh(address: string, refresh: () => Promise<void>, delayMs = 300): void {
  const prev = balanceTimers.get(address);
  if (prev) clearTimeout(prev);
  balanceTimers.set(address, setTimeout(async () => { balanceTimers.delete(address); await refresh(); }, delayMs));
}
```

Full class with `cancelAll()` for graceful shutdown → `references/cryptoduels-patterns.md` → `balance-debounce.ts`.

### 17d. VRF Callback Status Double-Check

Two-phase check: fast-path (no lock) + authoritative re-fetch inside the lock.
Sort player addresses before locking to prevent deadlock on concurrent VRF callbacks.

```typescript
async function onVrfFulfilled(duelId: string, randomness: bigint): Promise<void> {
  const duel = await getDuel(duelId);
  if (duel?.status !== 'awaiting_vrf') return;          // fast-path skip
  const [addrA, addrB] = [duel.player1, duel.player2].sort();
  await playerLock.withLock(addrA, () =>
    playerLock.withLock(addrB, async () => {
      const fresh = await getDuel(duelId);               // authoritative re-check inside lock
      if (fresh?.status !== 'awaiting_vrf') {
        logger.info({ action: 'vrf_duplicate_ignored', duelId, timestamp: new Date().toISOString() }, 'VRF duplicate');
        return;
      }
      await resolveDuel(fresh, randomness);
    })
  );
}
```

Full class with structured JSON logs → `references/cryptoduels-patterns.md` → `vrf-double-check.ts`.

### 17b. Bounded In-Memory Telemetry Store (collusion-detector pattern)

An observer on a hot path must never be able to break it. Shape future detectors copy:

- **FIFO cap, deterministic** — `MEMORY_PAIR_CAP = 10_000` plus a TTL window; eviction is FIFO by insertion (`order[]`, one entry per observation), so worst-case memory and p99 are bounded and testable, and the entries evicted are the ones the abuse pattern never needs.
- **Fail-open wrapper** — `recordPairingBestEffort()` catches and logs; a throw from the store must never fail a pairing (same posture as `expireStaleBestEffort` in `match-telemetry.ts`).
- **No ordering effect** — nothing the store returns feeds `atomic-pair.lua` selection. It is evidence for a human, never an input to who gets matched.
- **No I/O** — no Redis, no chain, no network inside the store.
- **Anti-pattern inverso**: an unbounded `Map` keyed per pair, or a detector whose output reaches the pairing decision, is a leak plus a fairness regression — cap it and keep it calibration-free.

Pinned by `collusion-detector.test.ts` (cap eviction) and `collusion-wiring.test.ts` (W.4, S2).

## 18. Reference Map

| Topic | Reference |
|---|---|
| Mutex / matchmaking / bounded sender / optimistic WATCH / library alternatives | `references/concurrency-examples.md` |
| Distributed locks deep dive (Redlock, Kleppmann, fencing tokens concept) | `references/distributed-locks-deep-dive.md` |
| Fenced lock + AbortSignal patterns | `references/modern-cancellation.md` |
| Nonce queue / in-flight dedupe / balance debounce / VRF double-check | `references/cryptoduels-patterns.md` |
| Operator nonce management | `.pi/skills/operator-wallet-management` |
| Idempotency for tx retries | `.pi/skills/idempotency-patterns` |
| WebSocket protocol spec | `.pi/skills/ws-protocol` |
| Circuit breaker / shutdown / timeouts genéricos | `.pi/skills/resilience-patterns` |
| Redis data structures (sorted sets, streams) | `.pi/skills/redis-patterns` |
| Matchmaking engine completo | `.pi/skills/matchmaking-engine` |
| ioredis Lua defineCommand | https://github.com/redis/ioredis#lua-scripting |
| ioredis v6 upgrade guide | https://github.com/redis/ioredis/wiki/Upgrading-from-v5-to-v6 |
| async-mutex API | https://github.com/DirtyHairy/async-mutex |
| p-limit API | https://github.com/sindresorhus/p-limit |
| p-map API (con `stopOnError`) | https://github.com/sindresorhus/p-map |
| Redlock algorithm + Kleppmann critique reconocido | https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/ |
| Kleppmann original "How to do distributed locking" | https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html |
| Node.js 24 AsyncContextFrame docs | https://nodejs.org/api/async_context.html |
| AbortSignal.any / AbortSignal.timeout (MDN) | https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal |

## 15. Anti-Pattern: Absolute hset to Persist Read-Modify-Write (added 2026-08-29)

Persisting a computed field (e.g. decayed score) from a hgetall read with an absolute hset of all fields is a non-atomic read-modify-write. Any concurrent hincrby on the same hash between the read and the write is silently LOST (the hset overwrites with the stale read).

**Rule**: persist derived values as an atomic delta — compute the difference and hincrby(key, field, delta) (negative for decay) — so concurrent atomic increments survive. Only set non-incremented metadata (timestamps) with hset. Source: PR #1112 R1 — AntiCheatStore.get() decay race (Engram review/fix-tech-debts-ask/75be3cff/R1).
