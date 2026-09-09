# Modern Cancellation & Fencing — CryptoDuels Worker

Implementaciones completas referenciadas desde `SKILL.md` §11 (fencing tokens) y §13 (AbortSignal cooperativo).

---

## fenced-lock.ts

Lock distribuido con fencing token monotónico para correctness-critical paths (operator tx, withdrawals).

```typescript
// apps/worker/src/concurrency/fenced-lock.ts
import type Redis from 'ioredis';
import crypto from 'crypto';

export interface FencedLock {
  token: string;     // UUID — identifica este acquire específico
  fence: number;     // Counter monotónico — orden de adquisición
  release: () => Promise<void>;
}

/**
 * Adquiere lock con fencing token. El fence es un INCR monotónico por key.
 * Devuelve null si el lock ya está tomado.
 */
export async function acquireFencedLock(
  redis: Redis,
  key: string,
  ttlMs: number,
): Promise<FencedLock | null> {
  const token = crypto.randomUUID();
  // INCR es atómico — secuencia monotónica única por lock-key, sobrevive a restarts
  const fence = await redis.incr(`fence:${key}`);
  const value = `${token}:${fence}`;
  const acquired = await redis.set(`lock:${key}`, value, 'NX', 'PX', ttlMs);

  if (!acquired) return null;

  return {
    token,
    fence,
    release: async () => {
      await (redis as any).releaseLock(`lock:${key}`, value);
    },
  };
}

/**
 * El recurso protegido (gateway de tx, DB layer) usa esto para rechazar writes
 * con fence menor que el último visto. Esto neutraliza el escenario "lock expirado":
 * aunque dos clientes crean tener el lock, solo el del fence mayor escribe.
 */
export class FenceGuard {
  private readonly lastFenceByKey = new Map<string, number>();

  apply<T>(key: string, fence: number, op: () => Promise<T>): Promise<T> {
    const last = this.lastFenceByKey.get(key) ?? 0;
    if (fence <= last) {
      throw new StaleFenceError(`fence ${fence} <= last seen ${last} for ${key}`);
    }
    this.lastFenceByKey.set(key, fence);
    return op();
  }
}

export class StaleFenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StaleFenceError';
  }
}

// --- Usage en CryptoDuels ---
//
// async function submitWithdrawal(player: string, amount: bigint) {
//   const lock = await acquireFencedLock(redis, `withdraw:${player}`, 30_000);
//   if (!lock) throw new Error('Withdrawal already in progress');
//   try {
//     // Pasa el fence al gateway. Si nuestra worker quedó pausada (GC) y otra
//     // tomó el lock, su fence será mayor — nuestro write será rechazado.
//     await fenceGuard.apply(`withdraw:${player}`, lock.fence, async () => {
//       const tx = await vault.write.withdraw([player, amount]);
//       await tx.wait();
//     });
//   } finally {
//     await lock.release();
//   }
// }
```

**Cuándo NO necesitas fencing**:
- El write target ya tiene su propio idempotency key (ver `idempotency-patterns`)
- El target on-chain valida con `inDuel` u otro flag (Vault contract)
- Operación read-only o eventual-consistency aceptable

**Cuándo SÍ lo necesitas**:
- Write a sistema externo sin idempotency native (third-party API)
- Operator tx submission donde el nonce viene de Redis (no de viem nonceManager)
- Mutación de balances en cache que el contrato no puede validar

---

## cancellable-matchmaking.ts

Combina disconnect signal + timeout en una sola operación cancelable usando `AbortSignal.any()`.

```typescript
// apps/worker/src/matchmaking/cancellable-matchmaking.ts
import type { MatchmakingQueue } from './matchmaking-queue';

export class MatchCancelledError extends Error {
  constructor(public readonly reason: unknown) {
    super('Matchmaking cancelled');
    this.name = 'MatchCancelledError';
  }
}

export interface MatchResult {
  duelId: bigint;
  opponent: string;
}

/**
 * Espera por un match. Cancela si:
 *   - el jugador se desconecta (playerSignal del WS handler)
 *   - pasan los timeoutMs sin match
 *   - el worker recibe SIGTERM (shutdownSignal global)
 *
 * AbortSignal.any combina los 3 en uno solo. Cuando cualquiera dispara,
 * la operación se cancela y el jugador queda fuera de la queue.
 */
export async function waitForMatch(
  address: string,
  tier: number,
  queue: MatchmakingQueue,
  signals: {
    playerSignal: AbortSignal;       // WS disconnect
    shutdownSignal: AbortSignal;     // graceful shutdown
    timeoutMs: number;               // max wait
  },
): Promise<MatchResult> {
  const combined = AbortSignal.any([
    signals.playerSignal,
    signals.shutdownSignal,
    AbortSignal.timeout(signals.timeoutMs),
  ]);

  await queue.enqueue(address, tier);

  try {
    return await pollForMatch(address, tier, combined);
  } catch (err) {
    if (combined.aborted) {
      // Cleanup: sacar de la queue para que matchmaking tick no intente parearlo
      await queue.dequeue(address, tier);
      throw new MatchCancelledError(combined.reason);
    }
    throw err;
  }
}

async function pollForMatch(
  address: string,
  tier: number,
  signal: AbortSignal,
): Promise<MatchResult> {
  while (true) {
    signal.throwIfAborted();             // check entre awaits
    const match = await checkMatchReady(address);
    if (match) return match;
    // sleep cancelable
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, 250);
      signal.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new Error(String(signal.reason ?? 'aborted')));
      }, { once: true });
    });
  }
}

declare function checkMatchReady(address: string): Promise<MatchResult | null>;
```

---

## cancellable-rpc.ts

Propagar `AbortSignal` a viem RPC calls + bounded fan-out con cancelación.

```typescript
// apps/worker/src/rpc/cancellable-rpc.ts
import pLimit from 'p-limit';
import type { PublicClient, Hex } from 'viem';

const readLimit = pLimit(20);

/**
 * Batch read de balances con bounded concurrency Y cancelación cooperativa.
 * Si signal aborta a mitad, las RPC calls inflight se cancelan; las pendientes
 * en p-limit nunca arrancan.
 */
export async function batchBalances(
  client: PublicClient,
  vault: Hex,
  addresses: Hex[],
  signal: AbortSignal,
): Promise<Map<Hex, bigint>> {
  const entries = await Promise.all(
    addresses.map(addr =>
      readLimit(async () => {
        signal.throwIfAborted();          // skip si ya canceló antes de arrancar
        const balance = await client.readContract({
          address: vault,
          abi: vaultAbi,
          functionName: 'balanceOf',
          args: [addr],
          // viem propaga el signal al fetch underlying
        }, { signal });
        return [addr, balance] as const;
      })
    )
  );
  return new Map(entries);
}

declare const vaultAbi: readonly unknown[];
```

---

## promise-race-antipattern.ts

Demostración del problema de `Promise.race` para timeouts y la corrección con AbortSignal.

```typescript
// MAL — el task perdedor sigue ejecutándose en background
async function badTimeout<T>(task: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    task,
    new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)),
  ]);
  // Si task tarda 30s y ms=5s: el reject ocurre a los 5s, PERO la operación
  // subyacente (RPC, fetch, DB query) sigue consumiendo recursos hasta los 30s.
  // En CryptoDuels esto significa conexiones zombi a Ronin acumulándose.
}

// BIEN — AbortSignal cancela la operación real
async function goodTimeout<T>(
  taskFn: (signal: AbortSignal) => Promise<T>,
  ms: number,
): Promise<T> {
  return taskFn(AbortSignal.timeout(ms));
  // Cuando vence el timeout, viem/fetch/etc reciben el abort y cierran el socket,
  // liberan el handler, y rechazan con AbortError. Sin orphan task.
}

// Combinar timeout + cancelación manual:
async function goodTimeoutWithCancel<T>(
  taskFn: (signal: AbortSignal) => Promise<T>,
  ms: number,
  userController: AbortController,    // p.ej. del UI cancel button
): Promise<T> {
  const combined = AbortSignal.any([
    AbortSignal.timeout(ms),
    userController.signal,
  ]);
  return taskFn(combined);
}
```
