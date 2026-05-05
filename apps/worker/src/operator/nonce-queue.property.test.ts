/**
 * Property-based invariant tests for `NonceQueue`.
 *
 * Operationalizes `docs/NONCE-QUEUE-CONSTITUTION.md` §1 (7 non-negotiable
 * properties) using `fast-check` 4.7 random input + shrinking. Complements the
 * example-based tests in `nonce-queue.test.ts` and the mutation-targeted tests
 * in `nonce-queue-mutation-coverage.test.ts` (Stryker baseline 80.82%, PR #225).
 *
 * INV-Sequential       — N successful enqueues receive nonces [N0..N0+N-1].
 *                        Mutation kill: replace `currentNonce++` with `currentNonce += 0`
 *                        or shuffle pop order in queue.
 *
 * INV-Conservation     — currentNonce final == initial + #successes.
 *                        Failures (whether nonce-related or generic) NEVER
 *                        advance the counter beyond the number of confirmed
 *                        broadcasts. Mutation kill: increment BEFORE await.
 *
 * INV-Mutex            — at most ONE `execute()` runs in flight at any moment.
 *                        Mutation kill: remove the `processing` guard.
 *
 * INV-DrainTerminal    — `drain()` is permanent (`accepting=false` irreversible).
 *                        Mutation kill: reset `accepting=true` after drain.
 *
 * INV-RetryBound       — nonce-error retries capped at MAX_NONCE_RETRIES (3).
 *                        Total `execute()` invocations never exceed 4.
 *                        Mutation kill: relax the retry guard `< MAX` to `<= MAX`.
 *
 * INV-NoSpuriousRetry  — generic errors (timeout, insufficient funds, revert)
 *                        invoke `execute()` exactly once, never retry.
 *                        Mutation kill: replace nonce-error guard with `true`.
 *
 * INV-ReSyncOnFailure  — errors whose message contains "nonce" or "replacement"
 *                        trigger `sync()` before reject. Defense against the
 *                        operator's local counter drifting from chain state.
 *                        Mutation kill: change the `||` on the resync condition.
 *
 * REGRESSION #597 — currentNonce only increments AFTER `execute()` succeeds,
 *                   never before. Past production bug: chess event replay on
 *                   startup advanced the counter without broadcasting, causing
 *                   "replacement transaction underpriced" on every subsequent
 *                   send. The pin tests freeze this contract.
 *
 * These properties are the executable constitution — any future change that
 * breaks one MUST be rejected.
 */

import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { NonceQueue } from './nonce-queue.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// ─── Fixtures ──────────────────────────────────────────────────────────

const INITIAL_NONCE = 100;

function createMockPublicClient(initial: number = INITIAL_NONCE) {
  let nonce = initial;
  return {
    getTransactionCount: vi.fn().mockImplementation(() => Promise.resolve(nonce)),
    _setNonce: (n: number) => {
      nonce = n;
    },
  } as unknown as import('viem').PublicClient & { _setNonce: (n: number) => void };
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
  it('mixed successes and generic failures: final nonce = initial + #successes', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.boolean(), { minLength: 1, maxLength: 20 }),
        async (outcomes) => {
          const { queue } = await freshQueue();
          let successes = 0;

          for (const ok of outcomes) {
            const execute = vi.fn().mockImplementation(async (nonce: number) => {
              if (!ok) throw new Error('Insufficient funds'); // generic, no retry
              return txHashOf(nonce);
            });

            try {
              await queue.enqueue('mixed', execute);
              successes++;
            } catch {
              // expected on the failure branches of the random outcome array
            }
          }

          expect(getCurrentNonce(queue)).toBe(INITIAL_NONCE + successes);
        },
      ),
      { numRuns: 50 },
    );
  });
});

// ─── INV-Mutex ────────────────────────────────────────────────────────

describe('INV-Mutex — At most one execute() runs concurrently', () => {
  it('concurrent enqueues never exceed inflight=1 inside execute()', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 2, max: 12 }), async (n) => {
        const { queue } = await freshQueue();
        let maxConcurrent = 0;
        let currentConcurrent = 0;

        const execute = vi.fn().mockImplementation(async (nonce: number) => {
          currentConcurrent++;
          maxConcurrent = Math.max(maxConcurrent, currentConcurrent);
          await new Promise((r) => setImmediate(r));
          currentConcurrent--;
          return txHashOf(nonce);
        });

        await Promise.all(
          Array.from({ length: n }, (_, i) => queue.enqueue(`p${i}`, execute)),
        );

        expect(maxConcurrent).toBeLessThanOrEqual(1);
      }),
      { numRuns: 30 },
    );
  });
});

// ─── INV-DrainTerminal ────────────────────────────────────────────────

describe('INV-DrainTerminal — drain() is permanent (accepting=false irreversible)', () => {
  it('after drain, all subsequent enqueues reject regardless of count', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 10 }), async (postDrainAttempts) => {
        const { queue } = await freshQueue();
        await queue.drain(50);
        expect(queue.isAccepting).toBe(false);

        for (let i = 0; i < postDrainAttempts; i++) {
          await expect(queue.enqueue(`post-${i}`, vi.fn())).rejects.toThrow(
            /not accepting|draining/,
          );
        }
        expect(queue.isAccepting).toBe(false);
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
          // Eventually succeeds within the retry budget
          await queue.enqueue('bounded', execute);
          expect(attempts).toBe(k + 1);
        } else {
          // Exhausts the retry budget and rejects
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

describe('INV-ReSyncOnFailure — nonce/replacement errors trigger sync() before reject', () => {
  /**
   * "nonce too low" / "nonce has already been used" → goes through retry path,
   * each retry calls sync(); on exhaustion, the final else branch ALSO calls
   * sync() because msg contains "nonce". Either way, sync is invoked.
   *
   * "replacement transaction underpriced" → not in the retry list, falls
   * straight to the else branch which detects "replacement" and calls sync().
   *
   * "invalid nonce; ..." → not in the retry list, but the else branch
   * detects "nonce" and calls sync().
   */
  it('every nonce-related error message reaches sync() before rejection', async () => {
    const nonceErrors = fc.constantFrom(
      'nonce too low',
      'nonce has already been used',
      'replacement transaction underpriced',
      'invalid nonce; got 5, expected 3',
    );

    await fc.assert(
      fc.asyncProperty(nonceErrors, async (msg) => {
        const { queue } = await freshQueue();
        const syncSpy = vi.spyOn(queue, 'sync');
        syncSpy.mockClear();

        const execute = vi.fn().mockRejectedValue(new Error(msg));
        await expect(queue.enqueue('nonce-err', execute)).rejects.toThrow(msg);

        expect(syncSpy).toHaveBeenCalled();
      }),
      { numRuns: 20 },
    );
  });
});

// ─── REGRESSION pins ──────────────────────────────────────────────────

describe('REGRESSION — bug #597: currentNonce only increments AFTER execute() success', () => {
  /**
   * Past production bug: during chess event replay on worker startup,
   * `NonceQueue` advanced `currentNonce` BEFORE awaiting `execute()`. When
   * `execute()` threw (e.g., "duel already resolved" from a replayed event
   * that the chain had already processed), the local nonce counter was
   * already advanced, leading to "replacement transaction underpriced" on
   * every subsequent send. Fix at line 79: increment AFTER successful
   * broadcast. These pins freeze the contract.
   */
  it('execute() throwing generic error preserves currentNonce', async () => {
    const { queue } = await freshQueue();
    const before = getCurrentNonce(queue);

    const execute = vi.fn().mockRejectedValue(new Error('duel already resolved'));
    await expect(queue.enqueue('replay', execute)).rejects.toThrow('duel already resolved');

    expect(getCurrentNonce(queue)).toBe(before);
  });

  it('execute() throwing nonce-error preserves currentNonce after exhausting retries', async () => {
    const { queue } = await freshQueue();
    const before = getCurrentNonce(queue);

    const execute = vi.fn().mockRejectedValue(new Error('nonce too low'));
    await expect(queue.enqueue('exhaust', execute)).rejects.toThrow();

    // After 4 attempts all failing, the local counter never advances
    expect(getCurrentNonce(queue)).toBe(before);
  });
});
