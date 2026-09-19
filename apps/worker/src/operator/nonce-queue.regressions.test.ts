/**
 * Regression pins and Q9 (non-Error throw) safety tests for `NonceQueue`.
 *
 * Companion to `nonce-queue.property.test.ts` (which holds the 7 INV-X
 * property invariants). This file freezes contracts that don't fit the
 * invariant frame: spec-locking pins for past production bugs and edge-case
 * defenses called out by `docs/constitutions/NONCE-QUEUE-CONSTITUTION.md` §6 Q9 and §11.B.
 *
 * REGRESSION #597 — `currentNonce++` POST-await. Past bug: chess event
 *                   replay on startup advanced the counter without
 *                   broadcasting, causing "replacement transaction
 *                   underpriced" cascades. Fix at `nonce-queue.ts:79`.
 *
 * Q9 — execute() throwing non-Error values. Defense at line 83 coerces via
 *      `error instanceof Error ? err : new Error(String(err))`. Without it,
 *      a single bad RPC payload would corrupt the `processing` flag and
 *      block ALL subsequent enqueues forever — total operator outage.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { NonceQueue } from './nonce-queue.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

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

function getCurrentNonce(queue: NonceQueue): number {
  return (queue as unknown as { currentNonce: number }).currentNonce;
}

function txHashOf(nonce: number): `0x${string}` {
  return `0x${nonce.toString(16).padStart(64, '0')}` as `0x${string}`;
}

// ─── Q9: non-Error throws ─────────────────────────────────────────────

describe('Q9 — execute() throwing non-Error values stays safe', () => {
  it('throwing a string rejects cleanly and queue stays functional', async () => {
    const { queue } = await freshQueue();
    const badExecute = vi.fn().mockImplementation(async () => {
      throw 'plain string error';
    });

    await expect(queue.enqueue('non-error', badExecute)).rejects.toThrow('plain string error');

    // Queue must remain functional after a non-Error throw — proves the
    // `processing` flag was correctly released.
    const goodExecute = vi.fn().mockResolvedValue(txHashOf(INITIAL_NONCE));
    const txHash = await queue.enqueue('after-non-error', goodExecute);
    expect(txHash).toBe(txHashOf(INITIAL_NONCE));
  });

  it('non-Error whose String() form contains "replacement" still triggers sync()', async () => {
    const { queue } = await freshQueue();
    const syncSpy = vi.spyOn(queue, 'sync');
    syncSpy.mockClear();

    const badExecute = vi.fn().mockImplementation(async () => {
      throw 'replacement transaction underpriced';
    });

    await expect(queue.enqueue('non-error-resync', badExecute)).rejects.toThrow();
    expect(syncSpy).toHaveBeenCalledTimes(1);
  });
});

// ─── REGRESSION pins ──────────────────────────────────────────────────

describe('REGRESSION — bug #597: currentNonce only increments AFTER execute() success', () => {
  it('FAILURE — execute() throwing generic error preserves currentNonce', async () => {
    const { queue } = await freshQueue();
    const before = getCurrentNonce(queue);

    const execute = vi.fn().mockRejectedValue(new Error('duel already resolved'));
    await expect(queue.enqueue('replay', execute)).rejects.toThrow('duel already resolved');

    expect(getCurrentNonce(queue)).toBe(before);
  });

  /**
   * Stronger pin for the nonce-error path: each retry calls `sync()` which
   * overwrites `currentNonce` from the mock client (constant 100). A naive
   * before/after comparison would PASS even with a pre-increment bug
   * because `sync()` masks the bad state. Capture the nonce passed to
   * EACH `execute()` call instead — bug #597 would surface as a non-100
   * value on retries because the pre-increment would have advanced the
   * counter before the next attempt's `nonce = this.currentNonce` read.
   */
  it('FAILURE — every execute() invocation receives the same pre-broadcast nonce', async () => {
    const { queue } = await freshQueue();
    const before = getCurrentNonce(queue);

    const observed: number[] = [];
    const execute = vi.fn().mockImplementation(async (nonce: number) => {
      observed.push(nonce);
      throw new Error('nonce too low');
    });

    await expect(queue.enqueue('exhaust', execute)).rejects.toThrow(/nonce too low/);

    // 4 invocations, each MUST see the same nonce (chain count never changed).
    // A pre-increment regression would make later observations be before+1,
    // before+2, etc. before sync() reset them.
    expect(observed).toEqual([before, before, before, before]);
    expect(getCurrentNonce(queue)).toBe(before);
  });

  it('SUCCESS — execute() resolving advances currentNonce by exactly 1', async () => {
    const { queue } = await freshQueue();
    const before = getCurrentNonce(queue);

    const execute = vi.fn().mockResolvedValue(txHashOf(before));
    const txHash = await queue.enqueue('happy', execute);

    expect(txHash).toBe(txHashOf(before));
    expect(getCurrentNonce(queue)).toBe(before + 1);
  });
});

// ─── Q7 — sync() corrects drift from external nonce consumption ───────

describe('Q7 — sync() corrects drift introduced by external nonce consumption', () => {
  /**
   * Adversarial scenario: a manual deploy/cancel script consumed nonces
   * outside the queue while the queue had stale local state. First attempt
   * fails with `nonce too low`; the catch path calls `sync()`, which reads
   * the chain-advanced count; the retry uses the corrected nonce and
   * succeeds. This exercises the actual drift-correction path that
   * `INV-RetryBound` only models implicitly with a static mock.
   */
  it('first attempt fails with stale nonce; retry uses chain-advanced nonce', async () => {
    const { queue, client } = await freshQueue();
    let attempt = 0;

    const execute = vi.fn().mockImplementation(async (nonce: number) => {
      attempt++;
      if (attempt === 1) {
        // External script consumed nonces 100, 101 → chain 'pending' is now 102
        client._setNonce(102);
        throw new Error('nonce too low');
      }
      return txHashOf(nonce);
    });

    const txHash = await queue.enqueue('drift', execute);

    expect(attempt).toBe(2);
    expect(execute.mock.calls[0]?.[0]).toBe(INITIAL_NONCE); // stale local read
    expect(execute.mock.calls[1]?.[0]).toBe(102); // sync() corrected from chain
    expect(txHash).toBe(txHashOf(102));
    expect(getCurrentNonce(queue)).toBe(103); // post-success +1
  });
});
