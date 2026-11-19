# Concurrency Examples — CryptoDuels Worker

Full TypeScript implementations referenced from `SKILL.md`.

---

## player-mutex.ts

Redis per-player lock using SETNX atomic acquire + Lua-based release.

> **Real, verificado 2026-11-17**: la implementación del worker es `PlayerMutex` en
> `apps/worker/src/infra/player-mutex.ts` — key `lock:player:{address}` (`player-mutex.ts:17`),
> `DEFAULT_TTL_MS = 10_000` (`player-mutex.ts:18`), `SET ... PX ttlMs NX` (`player-mutex.ts:44`) y
> release compare-and-delete en Lua (`player-mutex.ts:54`). Este ejemplo usa el mismo key/TTL con
> otro nombre de clase; `player:{address}:lock` es el nombre viejo y no existe en el repo.

```typescript
// apps/worker/src/infra/player-mutex.ts (clase real: PlayerMutex)
import Redis from 'ioredis';
import crypto from 'crypto';

// Register Lua commands once at startup
export function registerLockCommands(redis: Redis): void {
  redis.defineCommand('releaseLock', {
    numberOfKeys: 1,
    lua: `
      if redis.call('GET', KEYS[1]) == ARGV[1] then
        return redis.call('DEL', KEYS[1])
      end
      return 0
    `,
  });

  redis.defineCommand('extendLock', {
    numberOfKeys: 1,
    lua: `
      if redis.call('GET', KEYS[1]) == ARGV[1] then
        return redis.call('PEXPIRE', KEYS[1], ARGV[2])
      end
      return 0
    `,
  });
}

export class PlayerLock {
  private readonly redis: Redis;
  private readonly ttlMs: number;

  constructor(redis: Redis, ttlMs = 10_000) {
    this.redis = redis;
    this.ttlMs = ttlMs;
  }

  /**
   * Acquire a lock for the given player address.
   * Returns a release function. Throws if the lock is already held.
   */
  async acquire(address: string): Promise<() => Promise<void>> {
    const key = `lock:player:${address}`;
    const token = crypto.randomUUID();

    const acquired = await this.redis.set(
      key,
      token,
      'NX',   // only set if key does not exist
      'PX',   // expiry in milliseconds
      this.ttlMs,
    );

    if (!acquired) {
      throw new PlayerLockError(`Player ${address} operation already in progress`);
    }

    return async () => {
      await (this.redis as any).releaseLock(key, token);
    };
  }

  /**
   * Convenience wrapper — runs fn() inside the lock.
   * Always releases, even on exception.
   */
  async withLock<T>(address: string, fn: () => Promise<T>): Promise<T> {
    const release = await this.acquire(address);
    try {
      return await fn();
    } finally {
      await release();
    }
  }
}

export class PlayerLockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlayerLockError';
  }
}

// --- Usage ---
//
// const playerLock = new PlayerLock(redis);
//
// async function handleJoinDuel(address: string, tierId: number) {
//   await playerLock.withLock(address, async () => {
//     const alreadyQueued = await matchmakingQueue.has(address);
//     if (alreadyQueued) throw new Error('Already in queue');
//     await matchmakingQueue.add(address, tierId);
//   });
// }
```

---

## matchmaking-queue.ts

Atomic matchmaking queue using Redis Sets and Lua for paired-pop.

```typescript
// apps/worker/src/matchmaking/matchmaking-queue.ts
import Redis from 'ioredis';

// Atomic: pop two players from the same tier queue.
// Returns [player1, player2] or null if fewer than 2 players available.
// Uses Lua to guarantee atomicity — no interleaving between the two SPOPs.
const PAIR_POP_SCRIPT = `
  local key = KEYS[1]
  local count = redis.call('SCARD', key)
  if count < 2 then
    return nil
  end
  local p1 = redis.call('SPOP', key)
  local p2 = redis.call('SPOP', key)
  return {p1, p2}
`;

export class MatchmakingQueue {
  private readonly redis: Redis;

  constructor(redis: Redis) {
    this.redis = redis;
    redis.defineCommand('pairPop', {
      numberOfKeys: 1,
      lua: PAIR_POP_SCRIPT,
    });
  }

  private queueKey(tierId: number): string {
    return `matchmaking:queue:tier:${tierId}`;
  }

  /** Add a player to the tier queue. SADD prevents duplicate entries. */
  async enqueue(address: string, tierId: number): Promise<void> {
    await this.redis.sadd(this.queueKey(tierId), address);
  }

  /** Remove a player from all tier queues (cancel). */
  async dequeue(address: string, tierId: number): Promise<void> {
    await this.redis.srem(this.queueKey(tierId), address);
  }

  /** Check if player is waiting. */
  async isQueued(address: string, tierId: number): Promise<boolean> {
    return (await this.redis.sismember(this.queueKey(tierId), address)) === 1;
  }

  /**
   * Atomically pop a matched pair from the tier queue.
   * Returns null if fewer than 2 players are waiting.
   */
  async popPair(tierId: number): Promise<[string, string] | null> {
    const result = await (this.redis as any).pairPop(this.queueKey(tierId)) as
      | [string, string]
      | null;
    return result ?? null;
  }

  /** Queue depth for monitoring. */
  async depth(tierId: number): Promise<number> {
    return this.redis.scard(this.queueKey(tierId));
  }
}

// --- Matchmaking tick (called every 500ms) ---
//
// async function matchmakingTick(tiers: number[]) {
//   for (const tierId of tiers) {
//     const pair = await queue.popPair(tierId);
//     if (!pair) continue;
//     const [addr1, addr2] = pair;
//     await createDuelForPair(addr1, addr2, tierId);
//   }
// }
```

---

## message-serializer.ts

Per-player WebSocket message queue ensuring serial handler execution.

```typescript
// apps/worker/src/ws/message-serializer.ts

type MessageHandler = () => Promise<void>;

export class MessageSerializer {
  // Map from player address to the tail of their pending-promise chain
  private readonly chains = new Map<string, Promise<void>>();

  /**
   * Enqueue a message handler for a player.
   * Handlers for the same address are guaranteed to run serially,
   * in the order they were enqueued. Handlers for different addresses
   * run concurrently.
   */
  enqueue(address: string, handler: MessageHandler): void {
    const prev = this.chains.get(address) ?? Promise.resolve();
    const next = prev
      .then(handler)
      .catch((err: unknown) => {
        // Log but do not propagate — broken handler must not break the chain
        console.error({ address, err }, 'Message handler failed');
      });
    this.chains.set(address, next);
  }

  /**
   * Call on player disconnect. Allows GC of the promise chain.
   * Inflight handlers complete normally; we just stop tracking the tail.
   */
  remove(address: string): void {
    this.chains.delete(address);
  }

  get size(): number {
    return this.chains.size;
  }
}

// --- Usage in WS server ---
//
// const serializer = new MessageSerializer();
//
// function onConnection(ws: WebSocket, player: AuthenticatedPlayer) {
//   ws.on('message', (raw) => {
//     const msg = JSON.parse(raw.toString());
//     serializer.enqueue(player.address, () => handleMessage(player, msg, ws));
//   });
//
//   ws.on('close', () => {
//     serializer.remove(player.address);
//   });
// }
```

---

## bounded-sender.ts

p-limit wrapper for operator transaction submission, respecting Ronin RPC limits.

```typescript
// apps/worker/src/operator/bounded-sender.ts
import pLimit from 'p-limit';
import type { ContractTransaction } from 'ethers';

// Ronin HTTP RPC: 100 req/s. Leave headroom for reads.
// Operator tx: each submission = 1 eth_sendRawTransaction + 1 eth_getTransactionCount.
// 8 concurrent = ~16 req/s burst, well within limits.
const TX_CONCURRENCY = 8;
const READ_CONCURRENCY = 20;

export const txLimit = pLimit(TX_CONCURRENCY);
export const readLimit = pLimit(READ_CONCURRENCY);

export interface DuelSubmission {
  player1: string;
  player2: string;
  tierId: number;
  gameId: number;
}

/**
 * Submit multiple duel creation transactions with bounded concurrency.
 * Failures are collected per-duel, not thrown globally.
 */
export async function submitDuelsBounded(
  submissions: DuelSubmission[],
  submit: (s: DuelSubmission) => Promise<ContractTransaction>,
): Promise<{ ok: ContractTransaction[]; failed: Array<{ submission: DuelSubmission; error: unknown }> }> {
  const results = await Promise.allSettled(
    submissions.map(s => txLimit(() => submit(s)))
  );

  const ok: ContractTransaction[] = [];
  const failed: Array<{ submission: DuelSubmission; error: unknown }> = [];

  results.forEach((result, i) => {
    if (result.status === 'fulfilled') {
      ok.push(result.value);
    } else {
      failed.push({ submission: submissions[i], error: result.reason });
    }
  });

  return { ok, failed };
}

// --- Batch balance checks (read-only, higher concurrency) ---
//
// async function checkAllBalances(addresses: string[]): Promise<Map<string, bigint>> {
//   const entries = await Promise.all(
//     addresses.map(addr =>
//       readLimit(async () => {
//         const balance = await vault.balanceOf(addr);
//         return [addr, balance] as const;
//       })
//     )
//   );
//   return new Map(entries);
// }
```

---

## lua-scripts.ts

Reusable Lua script definitions for ioredis `defineCommand`.

```typescript
// apps/worker/src/concurrency/lua-scripts.ts
import type Redis from 'ioredis';

/**
 * Call once at worker startup, before any lock operations.
 * ioredis caches the SHA after first EVAL — subsequent calls use EVALSHA.
 */
export function registerAllLuaScripts(redis: Redis): void {

  // Acquire lock: SET key token NX PX ttlMs → 1 (acquired) | 0 (already locked)
  redis.defineCommand('acquireLock', {
    numberOfKeys: 1,
    lua: `
      local result = redis.call('SET', KEYS[1], ARGV[1], 'NX', 'PX', ARGV[2])
      if result then return 1 end
      return 0
    `,
  });

  // Release lock: DEL key only if value matches token → 1 (released) | 0 (not owner)
  redis.defineCommand('releaseLock', {
    numberOfKeys: 1,
    lua: `
      if redis.call('GET', KEYS[1]) == ARGV[1] then
        return redis.call('DEL', KEYS[1])
      end
      return 0
    `,
  });

  // Extend lock TTL: PEXPIRE key newTtlMs only if still owned → 1 | 0
  redis.defineCommand('extendLock', {
    numberOfKeys: 1,
    lua: `
      if redis.call('GET', KEYS[1]) == ARGV[1] then
        return redis.call('PEXPIRE', KEYS[1], ARGV[2])
      end
      return 0
    `,
  });

  // Pop matched pair from Set atomically → [player1, player2] | nil
  redis.defineCommand('pairPop', {
    numberOfKeys: 1,
    lua: `
      if redis.call('SCARD', KEYS[1]) < 2 then return nil end
      local p1 = redis.call('SPOP', KEYS[1])
      local p2 = redis.call('SPOP', KEYS[1])
      return {p1, p2}
    `,
  });

  // Increment counter if below max → new value | nil (if already at max)
  redis.defineCommand('incrIfBelow', {
    numberOfKeys: 1,
    lua: `
      local current = tonumber(redis.call('GET', KEYS[1])) or 0
      local max = tonumber(ARGV[1])
      if current < max then
        return redis.call('INCR', KEYS[1])
      end
      return nil
    `,
  });
}

// TypeScript augmentation for ioredis — add custom command signatures
declare module 'ioredis' {
  interface Redis {
    acquireLock(key: string, token: string, ttlMs: string): Promise<0 | 1>;
    releaseLock(key: string, token: string): Promise<0 | 1>;
    extendLock(key: string, token: string, ttlMs: string): Promise<0 | 1>;
    pairPop(key: string): Promise<[string, string] | null>;
    incrIfBelow(key: string, max: string): Promise<number | null>;
  }
}
```

---

## optimistic-join-queue.ts

Implementación optimistic con Redis `WATCH` + `MULTI/EXEC`. Referenciado desde `SKILL.md` §12.

```typescript
async function optimisticJoinQueue(address: string, tier: number): Promise<boolean> {
  const MAX_RETRIES = 3;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    await redis.watch(`player:${address}:state`);
    const state = await redis.get(`player:${address}:state`);
    if (state === 'in_duel' || state === 'in_queue') {
      await redis.unwatch();
      return false;
    }
    const result = await redis.multi()
      .set(`player:${address}:state`, 'in_queue')
      .sadd(`matchmaking:queue:tier:${tier}`, address)
      .exec();
    if (result) return true; // transaction succeeded
    // null = key modified by another client, retry
  }
  throw new Error(`Optimistic lock failed after ${MAX_RETRIES} retries`);
}
```

---

## bounded-parallelism-libs.md

Tabla comparativa de librerías para bounded parallelism (referenciado desde `SKILL.md` §7).

| Library | Pattern | Best for | Notes |
|---|---|---|---|
| `p-limit` | Limiter wrapper per-task | Ad-hoc parallelism (operator tx fan-out) | El más simple; lo que usamos por defecto |
| `p-map` | `pMap(items, mapper, {concurrency})` | Mapping array → promises (balance checks) | Soporta `stopOnError: false` para resiliencia |
| `p-queue` | Persistent queue with priority | Long-lived backpressure (matchmaking ticks) | Soporta priority + pause/resume |
| `@supercharge/promise-pool` | Pool con error collection | Batch processing con per-item error tracking | Devuelve `{results, errors}` separados |
| Pure JS (shared iterator) | Workers consuming iterator | Sin dependencias / cold-path scripts | Patrón documentado por Maxim Orlov |

**Regla CryptoDuels**: `p-limit` para tx fan-out (caso 90%), `p-map` con `stopOnError: false` para batch reads donde un fallo no debe abortar el resto, `p-queue` solo si necesitas pausar/reanudar (no es nuestro caso actual).
