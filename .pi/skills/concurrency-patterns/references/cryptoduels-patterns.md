# CryptoDuels-Specific Concurrency Patterns

Full implementations referenced from `SKILL.md` §16 (await using) and §17 (nonce queue,
in-flight dedupe, balance debounce, VRF double-check).

---

## using-mutex.ts

`await using` wrapper for async-mutex 0.5.x (no native `Symbol.asyncDispose`).

```typescript
// apps/worker/src/concurrency/using-mutex.ts
import { Mutex } from 'async-mutex';

/**
 * Returns an async-disposable handle for an async-mutex Mutex.
 * Use with `await using _lock = await acquireUsing(mutex)`.
 *
 * When async-mutex adds native Symbol.asyncDispose, replace this with:
 *   await using _lock = await mutex.acquire();
 */
export async function acquireUsing(mutex: Mutex) {
  const release = await mutex.acquire();
  return {
    [Symbol.asyncDispose]: async () => release(),
  };
}

// --- Usage ---
//
// async function handleWithdrawal(address: string) {
//   const mutex = getPlayerMutex(address);
//   await using _lock = await acquireUsing(mutex);
//   // critical section — mutex released on scope exit (normal OR throw)
//   await processWithdrawal(address);
// }
```

**DisposableStack for composite resources** (lock + cleanup side effects):

```typescript
// apps/worker/src/concurrency/composite-lock.ts
import { Mutex } from 'async-mutex';
import type Redis from 'ioredis';
import { acquireUsing } from './using-mutex.js';

/**
 * Acquire player mutex AND register a Redis cleanup in one disposable block.
 * Both resources are released in reverse order on scope exit.
 */
export async function withPlayerLockAndCleanup(
  mutex: Mutex,
  redis: Redis,
  cleanupKey: string,
  fn: () => Promise<void>,
): Promise<void> {
  await using stack = new AsyncDisposableStack();
  stack.use(await acquireUsing(mutex));
  stack.defer(async () => { await redis.del(cleanupKey); });
  await fn();
  // stack disposes: first redis.del, then mutex release (reverse order)
}
```

---

## nonce-queue.ts

Serialized operator transaction queue — guarantees nonces are allocated sequentially,
no two sends race for the same nonce. Mirrors the WebSocket message-serializer pattern (§9).

```typescript
// apps/worker/src/operator/nonce-queue.ts
import type { Logger } from 'pino';

export interface TxResult {
  txHash: string;
}

export type TxFn = () => Promise<TxResult>;

/**
 * Serializes all operator tx submissions for one wallet address.
 *
 * Design: single promise chain per operator. Each enqueued fn() runs only
 * after the previous one completes — nonce is always allocated inside fn()
 * sequentially, eliminating race conditions between concurrent calls.
 *
 * Failures in one tx do NOT break the chain; errors are logged and the next
 * tx proceeds with a fresh nonce query.
 */
export class NonceQueue {
  private readonly chains = new Map<string, Promise<void>>();
  private readonly logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  enqueue(operator: string, fn: TxFn): Promise<void> {
    const prev = this.chains.get(operator) ?? Promise.resolve();
    const next = prev
      .then(async () => {
        const result = await fn();
        this.logger.info({
          action: 'operator_tx_submitted',
          operator,
          txHash: result.txHash,
          timestamp: new Date().toISOString(),
        }, 'Operator tx submitted');
      })
      .catch((err: unknown) => {
        this.logger.error({
          action: 'operator_tx_failed',
          operator,
          err,
          timestamp: new Date().toISOString(),
        }, 'Operator tx error — continuing queue');
        // Do NOT re-throw; chain continues to next item
      });
    this.chains.set(operator, next);
    return next;
  }

  /** Drain: wait for all pending items to settle before shutdown. */
  async drain(operator: string): Promise<void> {
    await (this.chains.get(operator) ?? Promise.resolve());
    this.chains.delete(operator);
  }
}

// --- Usage ---
//
// const nonceQueue = new NonceQueue(logger);
//
// async function handleDuelCreated(duel: Duel): Promise<void> {
//   nonceQueue.enqueue(operatorAddress, async () => {
//     const nonce = await viem.getTransactionCount({ address: operatorAddress });
//     const hash = await vault.write.createDuel([duel.player1, duel.player2, duel.tierId],
//       { nonce });
//     return { txHash: hash };
//   });
// }
```

---

## in-flight-dedupe.ts

Prevents duplicate processing of the same WS operation when the client retries within
the same inflight window. Works on top of the MessageSerializer (§9).

```typescript
// apps/worker/src/ws/in-flight-dedupe.ts
import type { MessageSerializer } from './message-serializer.js';

/**
 * Tracks in-flight operation keys. A second enqueue with the same key
 * is silently dropped while the first is still running.
 *
 * Key design: `${operation}:${entityId}`, e.g. `resolve:${duelId}` or
 * `join:${address}:${tierId}`.
 *
 * Cleanup: key is removed in the `finally` block regardless of outcome —
 * a failed operation can be retried after it completes.
 */
export class InFlightDedupe {
  private readonly keys = new Set<string>();
  private readonly serializer: MessageSerializer;

  constructor(serializer: MessageSerializer) {
    this.serializer = serializer;
  }

  enqueue(
    key: string,
    address: string,
    handler: () => Promise<void>,
  ): boolean {
    if (this.keys.has(key)) return false;  // duplicate — dropped
    this.keys.add(key);
    this.serializer.enqueue(address, async () => {
      try {
        await handler();
      } finally {
        this.keys.delete(key);
      }
    });
    return true;
  }

  /** For observability — number of in-flight operations. */
  get size(): number {
    return this.keys.size;
  }
}

// --- Usage ---
//
// const dedupe = new InFlightDedupe(serializer);
//
// ws.on('message', (raw) => {
//   const msg = JSON.parse(raw.toString());
//   if (msg.type === 'resolve_duel') {
//     const key = `resolve:${msg.duelId}`;
//     const accepted = dedupe.enqueue(key, player.address, () =>
//       handleResolveDuel(player, msg.duelId)
//     );
//     if (!accepted) {
//       ws.send(JSON.stringify({ type: 'error', code: 'OPERATION_IN_FLIGHT' }));
//     }
//   }
// });
```

---

## balance-debounce.ts

Debounces balance refresh requests, coalescing rapid-fire calls into a single RPC.
Applies to both explicit `refresh` WS messages and internal triggers (deposit events, etc.).

```typescript
// apps/worker/src/wallet/balance-debounce.ts

export type RefreshFn = (address: string) => Promise<void>;

/**
 * Debounces balance refresh calls per player address.
 * If a second call arrives before delayMs elapses, the first timer is cancelled
 * and a new one starts — only the last call in the burst triggers the RPC.
 *
 * Default 300ms: fast enough for UX, long enough to coalesce typical WS bursts.
 */
export class BalanceDebouncer {
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly refresh: RefreshFn;
  private readonly delayMs: number;

  constructor(refresh: RefreshFn, delayMs = 300) {
    this.refresh = refresh;
    this.delayMs = delayMs;
  }

  schedule(address: string): void {
    const existing = this.timers.get(address);
    if (existing) clearTimeout(existing);
    this.timers.set(address, setTimeout(async () => {
      this.timers.delete(address);
      await this.refresh(address);
    }, this.delayMs));
  }

  /** Cancel pending refresh for a player (e.g., on disconnect). */
  cancel(address: string): void {
    const timer = this.timers.get(address);
    if (timer) { clearTimeout(timer); this.timers.delete(address); }
  }

  /** Cancel all pending refreshes (e.g., on graceful shutdown). */
  cancelAll(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }
}

// --- Usage ---
//
// const balanceDebouncer = new BalanceDebouncer(
//   async (address) => {
//     const balance = await vault.read.balanceOf([address]);
//     broadcastBalance(address, balance);
//   },
//   300
// );
//
// ws.on('message', (raw) => {
//   const msg = JSON.parse(raw.toString());
//   if (msg.type === 'refresh_balance') balanceDebouncer.schedule(player.address);
// });
//
// ws.on('close', () => balanceDebouncer.cancel(player.address));
```

---

## vrf-double-check.ts

VRF callback idempotency guard. Re-verifies duel status inside the player mutex before
processing — neutralizes double-delivery from VRF providers.

```typescript
// apps/worker/src/vrf/vrf-double-check.ts
import type { Logger } from 'pino';
import type { PlayerLock } from '../concurrency/player-mutex.js';

export type DuelStatus = 'awaiting_vrf' | 'resolved' | 'cancelled' | 'pending';

export interface Duel {
  id: string;
  player1: string;
  player2: string;
  status: DuelStatus;
}

/**
 * Handles VRF fulfillment with idempotency guard.
 *
 * Flow:
 * 1. Fast-path check (no lock) — if status is already terminal, return immediately.
 * 2. Acquire locks for BOTH players (sorted to prevent deadlock — always lock in same order).
 * 3. Re-fetch duel inside lock — status may have changed between step 1 and lock acquisition.
 * 4. Process only if status === 'awaiting_vrf'.
 *
 * Why sort addresses: if player A and player B each trigger concurrent VRF callbacks for
 * different duels, always locking in alphabetical order prevents circular wait (deadlock).
 */
export class VrfCallbackHandler {
  constructor(
    private readonly playerLock: PlayerLock,
    private readonly logger: Logger,
  ) {}

  async onFulfilled(
    duelId: string,
    randomness: bigint,
    getDuel: (id: string) => Promise<Duel | null>,
    resolveDuel: (duel: Duel, randomness: bigint) => Promise<void>,
  ): Promise<void> {
    // Fast-path: avoid lock acquisition if already resolved
    const preliminary = await getDuel(duelId);
    if (!preliminary || preliminary.status !== 'awaiting_vrf') {
      this.logger.info({
        action: 'vrf_skipped_fast_path',
        duelId,
        status: preliminary?.status ?? 'not_found',
        timestamp: new Date().toISOString(),
      }, 'VRF callback fast-path skip');
      return;
    }

    // Sort addresses to prevent deadlock on concurrent VRF callbacks
    const [addrA, addrB] = [preliminary.player1, preliminary.player2].sort();

    await this.playerLock.withLock(addrA, async () => {
      await this.playerLock.withLock(addrB, async () => {
        // Critical: re-fetch inside lock — another delivery may have resolved it
        const fresh = await getDuel(duelId);
        if (!fresh || fresh.status !== 'awaiting_vrf') {
          this.logger.info({
            action: 'vrf_duplicate_ignored',
            duelId,
            status: fresh?.status ?? 'not_found',
            timestamp: new Date().toISOString(),
          }, 'VRF callback duplicate ignored inside lock');
          return;
        }

        this.logger.info({
          action: 'vrf_resolving_duel',
          duelId,
          player1: fresh.player1,
          player2: fresh.player2,
          timestamp: new Date().toISOString(),
        }, 'Resolving duel from VRF callback');

        await resolveDuel(fresh, randomness);
      });
    });
  }
}
```

**Why two fetches**: the fast-path fetch avoids lock contention in the normal case (callback
arrives once). The in-lock re-fetch is the authoritative check — only this one counts.
Never rely solely on the outer fetch; the window between outer read and lock acquisition
is enough for a concurrent VRF delivery to race.
