/**
 * Property-based invariant tests for `NonceQueue` — executable §1 of
 * `docs/NONCE-QUEUE-CONSTITUTION.md`. Uses `fast-check` 4.7 with shrinking.
 * Complements `nonce-queue.test.ts` (example-based) and
 * `nonce-queue-mutation-coverage.test.ts` (Stryker survivors, baseline 80.82%
 * per PR #225).
 *
 * Properties: INV-Sequential, INV-Conservation (tri-state outcomes),
 * INV-Mutex (strict peak=1 + dispatched count), INV-DrainTerminal,
 * INV-RetryBound (cap 4), INV-NoSpuriousRetry, INV-ReSyncOnFailure (split:
 * else-branch-only=1 sync, retry-path=4 syncs).
 *
 * Q9 — non-Error throw safety: defense at line 83 (`error instanceof Error`).
 * REGRESSION #597 — `currentNonce++` POST-await; pins both failure (counter
 * preserved) and success (counter advances by 1) halves; nonce-error pin
 * captures observed nonce values to defeat sync() masking.
 *
 * Mutation kill claims and traceability: see constitution §11.A and the
 * inline `Mutation kill` notes in each describe block.
 */

import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NonceQueue } from './nonce-queue.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

// ─── Fixtures ──────────────────────────────────────────────────────────

const INITIAL_NONCE = 100;

interface MockClient {
  getTransactionCount: ReturnType<typeof vi.fn>;
  _setNonce: (n: number) => void;
}

function createMockPublicClient(initial: number = INITIAL_NONCE) {
  let nonce = initial;
  return {
    getTransactionCount: vi.fn().mockImplementation(() => Promise.resolve(nonce)),
    _setNonce: (n: number) => {
      nonce = n;
    },
  } as unknown as import('viem').PublicClient & MockClient;
}

async function freshQueue(initial: number = INITIAL_NONCE) {
  const client = createMockPublicClient(initial);
  const queue = new NonceQueue(client, '0xoperator' as `0x${string}`);
  await queue.sync();
  return { queue, client };
}

// Test-only readers of private state — production code never exposes these.
function getCurrentNonce(queue: NonceQueue): number {
  return (queue as unknown as { currentNonce: number }).currentNonce;
}

function txHashOf(nonce: number): `0x${string}` {
  return `0x${nonce.toString(16).padStart(64, '0')}` as `0x${string}`;
}

// ─── INV-Sequential ───────────────────────────────────────────────────

describe('INV-Sequential — Nonces are strictly monotonic and gap-free', () => {
  it('N consecutive successful enqueues observe nonces [N0..N0+N-1]', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 20 }), async (n) => {
        const { queue } = await freshQueue();
        const observed: number[] = [];
        const execute = vi.fn().mockImplementation(async (nonce: number) => {
          observed.push(nonce);
          return txHashOf(nonce);
        });

        for (let i = 0; i < n; i++) {
          await queue.enqueue(`tx-${i}`, execute);
        }

        const expected = Array.from({ length: n }, (_, i) => INITIAL_NONCE + i);
        expect(observed).toEqual(expected);
      }),
      { numRuns: 50 },
    );
  });

  it('concurrent enqueues serialize into sequential nonces (mutex + FIFO)', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 2, max: 15 }), async (n) => {
        const { queue } = await freshQueue();
        const observed: number[] = [];
        const execute = vi.fn().mockImplementation(async (nonce: number) => {
          observed.push(nonce);
          // Yield once so any concurrency bug has a chance to interleave
          await new Promise((r) => setImmediate(r));
          return txHashOf(nonce);
        });

        await Promise.all(
          Array.from({ length: n }, (_, i) => queue.enqueue(`p${i}`, execute)),
        );

        const expected = Array.from({ length: n }, (_, i) => INITIAL_NONCE + i);
        expect(observed).toEqual(expected);
      }),
      { numRuns: 30 },
    );
  });
});

// ─── INV-Conservation ─────────────────────────────────────────────────

describe('INV-Conservation — currentNonce advances exactly by #successes', () => {
  /**
   * Tri-state outcome to cover all three branches:
   *   - 'success'             → resolve, +1 to counter
   *   - 'genericFail'         → reject 'Insufficient funds' (no retry, no sync) → 0
   *   - 'nonceErrorThenOk'    → reject 'nonce too low' once, then resolve → +1
   *
   * The 'nonceErrorThenOk' branch is what the retry-path mutation
   * `currentNonce++` (in the catch block) would corrupt — sync() resets
   * the counter back to the chain value, but a spurious increment between
   * the bad assignment and the sync() would survive a `before/after`
   * comparison only if no other state advances. Conservation across
   * many iterations exposes accumulated drift even after sync resets.
   */
  it('mixed success / generic-failure / nonce-then-success: final = initial + #success-class', async () => {
    const outcome = fc.constantFrom('success', 'genericFail', 'nonceErrorThenOk');

    await fc.assert(
      fc.asyncProperty(
        fc.array(outcome, { minLength: 1, maxLength: 15 }),
        async (outcomes) => {
          const { queue, client } = await freshQueue();
          // Track the chain-side nonce so sync() during retries returns the
          // realistic value (chain advances by 1 per confirmed broadcast).
          let chainNonce = INITIAL_NONCE;
          let expectedAdvances = 0;

          for (const kind of outcomes) {
            let attempt = 0;
            const execute = vi.fn().mockImplementation(async (nonce: number) => {
              attempt++;
              if (kind === 'genericFail') throw new Error('Insufficient funds');
              if (kind === 'nonceErrorThenOk' && attempt === 1) {
                throw new Error('nonce too low');
              }
              // Successful broadcast — chain counts the tx
              chainNonce++;
              client._setNonce(chainNonce);
              return txHashOf(nonce);
            });

            try {
              await queue.enqueue(kind, execute);
              expect(kind === 'success' || kind === 'nonceErrorThenOk').toBe(true);
              expectedAdvances++;
            } catch (err) {
              expect(kind).toBe('genericFail');
              expect((err as Error).message).toBe('Insufficient funds');
            }
          }

          expect(getCurrentNonce(queue)).toBe(INITIAL_NONCE + expectedAdvances);
        },
      ),
      { numRuns: 50 },
    );
  });
});

// ─── INV-Mutex ────────────────────────────────────────────────────────

describe('INV-Mutex — At most one execute() runs concurrently', () => {
  it('concurrent enqueues run strictly serialized (peak=1, all dispatched)', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 2, max: 12 }), async (n) => {
        const { queue } = await freshQueue();
        let maxConcurrent = 0;
        let currentConcurrent = 0;

        const execute = vi.fn().mockImplementation(async (nonce: number) => {
          currentConcurrent++;
          maxConcurrent = Math.max(maxConcurrent, currentConcurrent);
          // Yield multiple times so any pending processNext invocations get
          // a fair chance to interleave if the mutex were broken.
          for (let i = 0; i < 5; i++) {
            await new Promise((r) => setImmediate(r));
            maxConcurrent = Math.max(maxConcurrent, currentConcurrent);
          }
          currentConcurrent--;
          return txHashOf(nonce);
        });

        await Promise.all(
          Array.from({ length: n }, (_, i) => queue.enqueue(`p${i}`, execute)),
        );

        // Strict equality: catches BOTH mutex-broken (peak > 1) AND
        // dispatch-broken (peak === 0, execute never called).
        expect(maxConcurrent).toBe(1);
        expect(execute).toHaveBeenCalledTimes(n);
      }),
      { numRuns: 30 },
    );
  });
});

// ─── INV-DrainTerminal ────────────────────────────────────────────────

describe('INV-DrainTerminal — drain() is permanent (accepting=false irreversible)', () => {
  it('after drain, all subsequent enqueues reject and accounting stays at zero', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 10 }), async (postDrainAttempts) => {
        const { queue } = await freshQueue();
        await queue.drain(50);
        expect(queue.isAccepting).toBe(false);
        expect(queue.pendingCount).toBe(0);

        for (let i = 0; i < postDrainAttempts; i++) {
          await expect(queue.enqueue(`post-${i}`, vi.fn())).rejects.toThrow(
            /not accepting|draining/,
          );
        }
        expect(queue.isAccepting).toBe(false);
        expect(queue.pendingCount).toBe(0);
      }),
      { numRuns: 30 },
    );
  });
});

// ─── INV-RetryBound ───────────────────────────────────────────────────

describe('INV-RetryBound — nonce-error retries capped at MAX_NONCE_RETRIES (3)', () => {
  it('K nonce errors before success → execute called K+1 times (cap 4 = reject)', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 0, max: 5 }), async (k) => {
        const { queue } = await freshQueue();
        let attempts = 0;
        const execute = vi.fn().mockImplementation(async (nonce: number) => {
          attempts++;
          if (attempts <= k) {
            throw new Error('nonce too low');
          }
          return txHashOf(nonce);
        });

        if (k <= 3) {
          // Eventually succeeds within the retry budget. Verify the resolved
          // hash matches the (re-synced) nonce so a regression that resolves
          // with undefined or a stale value is caught.
          const txHash = await queue.enqueue('bounded', execute);
          expect(attempts).toBe(k + 1);
          expect(txHash).toBe(txHashOf(INITIAL_NONCE));
          expect(getCurrentNonce(queue)).toBe(INITIAL_NONCE + 1);
        } else {
          // Exhausts the retry budget and rejects with the original message
          await expect(queue.enqueue('exhaust', execute)).rejects.toThrow(/nonce too low/);
          // 1 initial + 3 retries = 4 attempts total, hard cap
          expect(attempts).toBe(4);
        }
      }),
      { numRuns: 30 },
    );
  });
});

// ─── INV-NoSpuriousRetry ──────────────────────────────────────────────

describe('INV-NoSpuriousRetry — generic errors are never retried', () => {
  it('non-nonce errors invoke execute exactly once', async () => {
    const genericErrors = fc.constantFrom(
      'Insufficient funds',
      'RPC timeout',
      'connection reset',
      'execution reverted',
      'gas required exceeds allowance',
    );

    await fc.assert(
      fc.asyncProperty(genericErrors, async (msg) => {
        const { queue } = await freshQueue();
        const execute = vi.fn().mockRejectedValue(new Error(msg));

        await expect(queue.enqueue('generic', execute)).rejects.toThrow(msg);
        expect(execute).toHaveBeenCalledTimes(1);
      }),
      { numRuns: 20 },
    );
  });
});

// ─── INV-ReSyncOnFailure ──────────────────────────────────────────────

describe('INV-ReSyncOnFailure — nonce/replacement errors trigger sync() with strict counts', () => {
  /**
   * Else-branch-only messages: NOT in the retry-list, so reach the final
   * else and trigger sync() exactly once. A mutation that DELETES the
   * else-branch sync (lines 98-100) survives `toHaveBeenCalled()` for
   * retry-path messages because the per-retry syncs keep the spy hot —
   * but the else-branch-only assertion catches it directly.
   */
  it('else-branch-only errors call sync() exactly once before reject', async () => {
    const elseOnly = fc.constantFrom(
      'replacement transaction underpriced',
      'invalid nonce; got 5, expected 3',
    );

    await fc.assert(
      fc.asyncProperty(elseOnly, async (msg) => {
        const { queue } = await freshQueue();
        const syncSpy = vi.spyOn(queue, 'sync');
        syncSpy.mockClear(); // clear the startup sync from freshQueue

        const execute = vi.fn().mockRejectedValue(new Error(msg));
        await expect(queue.enqueue('else-only', execute)).rejects.toThrow(msg);

        expect(syncSpy).toHaveBeenCalledTimes(1);
      }),
      { numRuns: 20 },
    );
  });

  /**
   * Retry-path messages: trigger sync() between each retry (3x) plus once
   * more in the final else when retries exhaust (msg includes "nonce").
   * Total = 4 syncs. Strict count kills mutations on the retry-path sync
   * AND the final-else sync independently.
   */
  it('retry-path errors call sync() exactly 4 times (3 retries + 1 final else)', async () => {
    const retryPath = fc.constantFrom('nonce too low', 'nonce has already been used');

    await fc.assert(
      fc.asyncProperty(retryPath, async (msg) => {
        const { queue } = await freshQueue();
        const syncSpy = vi.spyOn(queue, 'sync');
        syncSpy.mockClear();

        const execute = vi.fn().mockRejectedValue(new Error(msg));
        await expect(queue.enqueue('retry-path', execute)).rejects.toThrow(msg);

        // 3 retries × 1 sync each + 1 final-else sync = 4
        expect(syncSpy).toHaveBeenCalledTimes(4);
      }),
      { numRuns: 20 },
    );
  });

  /**
   * Ordering invariant: the constitution §1 row 7 says "dispara sync() ANTES
   * del reject". This test pins that contract via a state flag set inside
   * the sync() mock — at the moment the caller observes the rejection,
   * sync() MUST already have completed. A mutation that moved the
   * `await this.sync()` call AFTER `item.reject(error)` would let the
   * rejection propagate while sync was still pending; the flag would be
   * false at the catch site.
   */
  it('sync() completes BEFORE the rejection reaches the caller', async () => {
    const { queue } = await freshQueue();
    let syncCompleted = false;

    vi.spyOn(queue, 'sync').mockImplementation(async () => {
      // Force a microtask boundary so any out-of-order reject would
      // observably precede the flag flip.
      await new Promise((r) => setImmediate(r));
      syncCompleted = true;
    });

    const execute = vi.fn().mockRejectedValue(new Error('replacement underpriced'));
    let observedAtRejection: boolean | null = null;
    try {
      await queue.enqueue('order', execute);
    } catch {
      observedAtRejection = syncCompleted;
    }

    expect(observedAtRejection).toBe(true);
  });
});

// REGRESSION pins (#597) and Q9 (non-Error throws) live in
// `nonce-queue.regressions.test.ts` to keep this file focused on the §1
// invariant matrix and under the 400-line cap.
