/**
 * Mutation coverage tests for NonceQueue.
 *
 * Targets specific Stryker survivors from baseline (64.38%):
 * - L121 drain loop boundary (11 mutations: while loop conditions)
 * - L98 LogicalOperator on nonce/replacement error re-sync
 * - L87 ConditionalExpression on retry guard (`isNonceError && retries < MAX`)
 * - L107 queue.length check
 * - L119 ArithmeticOperator deadline computation
 * - L135 ArithmeticOperator pendingCount sum
 *
 * Each test header documents target line + mutator.
 */

import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NonceQueue } from './nonce-queue.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('./nonce-persist.js', () => ({
  recoverInflight: vi.fn(async () => new Map()),
  persistInflight: vi.fn(async () => undefined),
  clearInflight: vi.fn(async () => undefined),
}));

function createMockPublicClient(initialCount: number = 10) {
  let count = initialCount;
  return {
    getTransactionCount: vi.fn().mockImplementation(() => Promise.resolve(count)),
    _setCount: (n: number) => {
      count = n;
    },
  } as unknown as import('viem').PublicClient & { _setCount: (n: number) => void };
}

describe('NonceQueue mutation coverage', () => {
  let queue: NonceQueue;
  let client: ReturnType<typeof createMockPublicClient>;

  beforeEach(async () => {
    client = createMockPublicClient(10);
    queue = new NonceQueue(client, '0xoperator' as `0x${string}`);
    await queue.sync();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ─── L98: nonce/replacement error re-sync (4 mutations) ─────────────

  describe('L98 — error message contains nonce OR replacement triggers re-sync', () => {
    /**
     * MK-N-1 — kill L98 LogicalOperator: `||` mutation to `&&`.
     * Error containing only "nonce" → re-sync called. Mutation `&&`
     * would require BOTH "nonce" AND "replacement" → re-sync NOT called.
     */
    it('error containing only "nonce" triggers sync re-call', async () => {
      const syncSpy = vi.spyOn(queue, 'sync');
      syncSpy.mockClear();

      const execute = vi.fn().mockRejectedValue(new Error('nonce already used'));
      await expect(queue.enqueue('test-1', execute)).rejects.toThrow();

      // First sync was in beforeEach; the re-sync after error counts as 2nd.
      // Mutation `&&` would prevent the re-sync because "replacement" is absent.
      expect(syncSpy).toHaveBeenCalled();
    });

    /**
     * MK-N-2 — kill L98 inverse: error with "replacement" only.
     */
    it('error containing only "replacement" triggers sync re-call', async () => {
      const syncSpy = vi.spyOn(queue, 'sync');
      syncSpy.mockClear();

      const execute = vi.fn().mockRejectedValue(new Error('replacement transaction underpriced'));
      await expect(queue.enqueue('test-2', execute)).rejects.toThrow();

      expect(syncSpy).toHaveBeenCalled();
    });

    /**
     * MK-N-3 — kill L98 inverse: error containing NEITHER → no sync.
     * Generic error (e.g., RPC timeout) does NOT trigger re-sync.
     */
    it('generic error containing NEITHER nonce NOR replacement does NOT trigger sync', async () => {
      const syncSpy = vi.spyOn(queue, 'sync');
      syncSpy.mockClear();

      const execute = vi.fn().mockRejectedValue(new Error('RPC timeout'));
      await expect(queue.enqueue('test-3', execute)).rejects.toThrow();

      // No sync call: error didn't match the pattern
      expect(syncSpy).not.toHaveBeenCalled();
    });
  });

  // ─── L87: retry guard isNonceError && retries < MAX ─────────────────

  describe('L87 — nonce-error retry guard with MAX_NONCE_RETRIES', () => {
    /**
     * MK-N-4 — kill L87 ConditionalExpression: `true` mutation would
     * always retry (even for non-nonce errors). Verify generic errors
     * are NOT retried — they're rejected immediately.
     */
    it('non-nonce errors do NOT retry (rejected after first attempt)', async () => {
      const execute = vi.fn().mockRejectedValue(new Error('Insufficient funds'));

      await expect(queue.enqueue('no-retry', execute)).rejects.toThrow('Insufficient funds');
      expect(execute).toHaveBeenCalledTimes(1);
    });

    /**
     * MK-N-5 — Same L87 + L89 boundary: nonce error retries up to MAX,
     * then rejects.
     */
    it('nonce errors retry up to MAX_NONCE_RETRIES (3), then reject', async () => {
      // Always throw nonce error → exhaust retries
      const execute = vi.fn().mockRejectedValue(new Error('nonce too low'));

      await expect(queue.enqueue('exhaust', execute)).rejects.toThrow();
      // Initial attempt + 3 retries = 4 calls total
      expect(execute).toHaveBeenCalledTimes(4);
    });

    /**
     * MK-N-6 — nonce error then success → resolves on retry.
     */
    it('nonce error followed by success → resolves with the success txHash', async () => {
      let attempts = 0;
      const execute = vi.fn().mockImplementation(async (_nonce: number) => {
        attempts++;
        if (attempts === 1) throw new Error('nonce too low');
        return '0xrecovered' as `0x${string}`;
      });

      const result = await queue.enqueue('retry-success', execute);
      expect(result).toBe('0xrecovered');
      expect(execute).toHaveBeenCalledTimes(2);
    });
  });

  // ─── L107: queue.length post-process recursion ──────────────────────

  describe('L107 — recursive processNext when queue is non-empty', () => {
    /**
     * MK-N-7 — kill L107 EqualityOperator (`> 0` boundary).
     * After processing one tx, if queue non-empty → process next.
     * If empty → stop. Mutation `>= 0` would always recurse forever.
     * Verify N enqueued txs all process.
     */
    it('multiple enqueued txs all process via recursion', async () => {
      const execute = vi.fn().mockResolvedValue('0xhash' as `0x${string}`);

      const promises = [
        queue.enqueue('tx-1', execute),
        queue.enqueue('tx-2', execute),
        queue.enqueue('tx-3', execute),
      ];
      const results = await Promise.all(promises);

      expect(results).toEqual(['0xhash', '0xhash', '0xhash']);
      expect(execute).toHaveBeenCalledTimes(3);
      expect(queue.pendingCount).toBe(0);
    });
  });

  // ─── L119: deadline ArithmeticOperator ──────────────────────────────

  describe('L119 — drain deadline computation (deadline = now + timeoutMs)', () => {
    /**
     * MK-N-8 — kill L119 ArithmeticOperator: `+` mutation to `-`.
     * Mutation would set deadline to PAST → loop exits immediately even
     * with pending work, causing premature drain.
     *
     * Setup: long-running execute (1s) + drain with 5s timeout. Drain
     * MUST wait for the execute to complete (deadline is in the future).
     * If mutation `-`: deadline already passed, drain exits immediately,
     * the in-flight tx is orphaned but the test catches premature exit.
     */
    it('drain waits for in-flight tx to complete (deadline = now + timeout, NOT minus)', async () => {
      let resolveExecute!: (v: `0x${string}`) => void;
      const execute = vi.fn().mockImplementation(
        () =>
          new Promise<`0x${string}`>((resolve) => {
            resolveExecute = resolve;
          }),
      );

      // Enqueue but don't await — kicks off processing
      const txPromise = queue.enqueue('long-tx', execute);

      // Wait a tick so processNext begins
      await new Promise((r) => setTimeout(r, 10));
      expect(queue.pendingCount).toBeGreaterThan(0);

      // Start drain with generous timeout. Should wait for in-flight.
      const drainPromise = queue.drain(5_000);

      // Simulate execute completing after 100ms
      await new Promise((r) => setTimeout(r, 100));
      resolveExecute('0xdone');

      // Both must complete — drain waited for in-flight to resolve
      await expect(txPromise).resolves.toBe('0xdone');
      await drainPromise;

      expect(queue.pendingCount).toBe(0);
    });
  });

  // ─── L121: drain loop boundary (11 mutations — most impactful) ─────

  describe('L121 — drain loop while-condition boundary', () => {
    /**
     * MK-N-9 — kill L121 LogicalOperator (`||` mutation to `&&`).
     * Mutation would only loop while BOTH inflight>0 AND queue.length>0.
     * Test: empty queue + 1 in-flight → drain must wait (kill mutation
     * because mutation `&&` exits when queue is empty even with inflight).
     */
    it('drain waits when queue empty but inflight>0 (kills L121 LogicalOperator)', async () => {
      let resolveExecute!: (v: `0x${string}`) => void;
      const execute = vi.fn().mockImplementation(
        () =>
          new Promise<`0x${string}`>((r) => {
            resolveExecute = r;
          }),
      );

      const txPromise = queue.enqueue('inflight-only', execute);
      await new Promise((r) => setTimeout(r, 10));
      // Now queue.length === 0 but inflight === 1
      expect(queue.pendingCount).toBe(1);

      const drainStart = Date.now();
      const drainPromise = queue.drain(2_000);

      // Resolve execute after 100ms
      await new Promise((r) => setTimeout(r, 100));
      resolveExecute('0xinflight-done');

      await txPromise;
      await drainPromise;
      const drainElapsed = Date.now() - drainStart;

      // Drain MUST have waited at least 100ms (the time we held inflight).
      // Mutation `&&` would exit immediately because queue is empty.
      expect(drainElapsed).toBeGreaterThanOrEqual(80);
    });

    /**
     * MK-N-10 — kill L121 EqualityOperator on `Date.now() < deadline`.
     * Mutation `<=` boundary at exact match. Test with very small timeout
     * forces the loop to time out cleanly.
     */
    it('drain respects timeout — exits when deadline reached even with pending', async () => {
      let resolveExecute!: (v: `0x${string}`) => void;
      const execute = vi.fn().mockImplementation(
        () =>
          new Promise<`0x${string}`>((r) => {
            resolveExecute = r;
          }),
      );

      const txPromise = queue.enqueue('hangs', execute).catch(() => {
        // Drain rejects pending items
      });
      await new Promise((r) => setTimeout(r, 10));

      const drainStart = Date.now();
      // Tiny timeout — must exit promptly even with in-flight tx
      await queue.drain(300);
      const drainElapsed = Date.now() - drainStart;

      // Drain exited within timeout window (some slack for setInterval 200ms tick)
      expect(drainElapsed).toBeLessThan(800);

      // Resolve to unblock the still-running execute
      resolveExecute('0xstuck');
      await txPromise;
    });
  });

  // ─── L129: queue is emptied (rejected items) post-drain ─────────────

  describe('L129 — drain rejects pending queue items', () => {
    /**
     * MK-N-11 — kill L129 ArrayDeclaration `["Stryker was here"]`.
     * After drain, the queue array MUST be reset to empty. New attempts
     * to read pendingCount should reflect 0 (queue) + 0 (inflight).
     */
    it('after drain, queue is reset to empty array (pendingCount excludes drained)', async () => {
      let resolveExecute!: (v: `0x${string}`) => void;
      const execute = vi.fn().mockImplementation(
        () =>
          new Promise<`0x${string}`>((r) => {
            resolveExecute = r;
          }),
      );

      // Tx 1: in-flight (will not resolve before drain)
      const tx1 = queue.enqueue('in-flight', execute).catch(() => {});
      await new Promise((r) => setTimeout(r, 10));

      // Tx 2 + 3: queued behind in-flight
      const tx2 = queue.enqueue('queued-1', execute).catch(() => {});
      const tx3 = queue.enqueue('queued-2', execute).catch(() => {});

      // Drain with short timeout — queued items rejected
      await queue.drain(150);

      // After drain, queued items rejected → queue.length = 0
      // (in-flight may still be hanging, but the queue array is reset)
      // pendingCount = queue.length + inflight = 0 + (still 1 if hanging)
      // The mutation L129 = `["Stryker was here"]` would leave queue with
      // a stub element → pendingCount > 1 after drain.

      // Resolve to unblock in-flight
      resolveExecute('0xfinal');
      await tx1;
      await tx2;
      await tx3;

      expect(queue.pendingCount).toBe(0);
    });
  });

  // ─── L135: pendingCount = queue.length + inflight ───────────────────

  describe('L135 — pendingCount sum (queue + inflight)', () => {
    /**
     * MK-N-12 — kill L135 ArithmeticOperator: `+` mutation to `-`.
     * pendingCount must equal queue.length + inflight (sum, not difference).
     * Setup: 3 queued + 1 inflight → pendingCount = 4.
     * Mutation `-`: pendingCount = queue - inflight = 3 - 1 = 2. Wrong.
     */
    it('pendingCount equals queue.length + inflight (kills `+` -> `-` mutation)', async () => {
      // Execute that stays pending until explicitly settled — we pile items up
      // to observe pendingCount math, then settle every promise so the file
      // ends with no leaked pending work (required under detectAsyncLeaks).
      const settles: Array<(v: `0x${string}`) => void> = [];
      const execute = vi.fn().mockImplementation(
        () =>
          new Promise<`0x${string}`>((resolve) => {
            settles.push(resolve);
          }),
      );

      // Fire 4 enqueues (1 inflight + 3 queued)
      const items: Promise<unknown>[] = [];
      items.push(queue.enqueue('p1', execute).catch(() => {}));
      items.push(queue.enqueue('p2', execute).catch(() => {}));
      items.push(queue.enqueue('p3', execute).catch(() => {}));
      items.push(queue.enqueue('p4', execute).catch(() => {}));

      await new Promise((r) => setTimeout(r, 20));

      // pendingCount = queue.length (3) + inflight (1) = 4.
      // Mutation `queue - inflight` = 3 - 1 = 2 (wrong).
      expect(queue.pendingCount).toBe(4);

      // Settle each execute as processNext serializes it (each resolution
      // creates the next queued item's promise), then await the wrappers.
      let settledCount = 0;
      while (settledCount < settles.length) {
        settles[settledCount++]('0xsettle');
        await new Promise((r) => setImmediate(r));
      }
      await Promise.all(items);
    }, 5_000);
  });

  // ─── isAccepting getter ─────────────────────────────────────────────

  describe('isAccepting getter reflects accepting flag', () => {
    /**
     * MK-N-13 — covers the isAccepting getter (true initially, false after
     * drain begins).
     */
    it('isAccepting toggles from true to false on drain', async () => {
      expect(queue.isAccepting).toBe(true);

      const drainPromise = queue.drain(50);
      expect(queue.isAccepting).toBe(false);

      await drainPromise;
      expect(queue.isAccepting).toBe(false);
    });
  });

  // ─── Stryker campaign round: nonce-queue.ts survivors (68.27% base) ──

  describe('serialization, drain settlement, recovery (campaign)', () => {
    /**
     * MK-N-14 — L86 processNext re-entry guard (processing || empty):
     * two items enqueued back-to-back must be serialized with DISTINCT
     * sequential nonces; dropping the guard sends both with nonce 10.
     */
    it('concurrent enqueues receive distinct sequential nonces', async () => {
      const seen: number[] = [];
      const exec = vi.fn(async (nonce: number) => {
        seen.push(nonce);
        return `0x${seen.length}` as `0x${string}`;
      });

      const a = queue.enqueue('a', exec);
      const b = queue.enqueue('b', exec);
      await Promise.all([a, b]);

      expect(seen).toEqual([10, 11]);
    });

    /**
     * MK-N-15 — drain loop (L165-L167 reworked on pendingCount): a queued
     * backlog must be SETTLED by drain (not rejected), and the loop must
     * exit as soon as everything is processed (not sit on the deadline).
     */
    it('drain settles a queued backlog promptly instead of rejecting or stalling', async () => {
      let release!: () => void;
      const gate = new Promise<void>((r) => {
        release = r;
      });
      const client2 = createMockPublicClient(10);
      const q = new NonceQueue(client2, '0xoperator' as `0x${string}`);
      await q.sync();

      const a = q.enqueue('a', async () => {
        await gate;
        return '0xa' as `0x${string}`;
      });
      const b = q.enqueue('b', async () => '0xb' as `0x${string}`);
      await new Promise((r) => setTimeout(r, 30)); // a inflight, b queued

      const t0 = Date.now();
      const draining = q.drain(1500);
      release();
      await draining;
      const elapsed = Date.now() - t0;

      await expect(a).resolves.toBe('0xa');
      await expect(b).resolves.toBe('0xb'); // early-exit drain mutants reject b
      expect(elapsed).toBeLessThan(1200); // deadline-stalling mutants reach 1500
    });

    /**
     * MK-N-16 — recovery(): without redis returns an empty Map without
     * delegating; with redis delegates to recoverInflight.
     */
    it('recovery() delegates to persist only when redis is configured', async () => {
      const { recoverInflight } = await import('./nonce-persist.js');
      const noRedis = new NonceQueue(client, '0xoperator' as `0x${string}`);

      const empty = await noRedis.recovery();
      expect(empty).toBeInstanceOf(Map);
      expect(empty.size).toBe(0);
      expect(recoverInflight).not.toHaveBeenCalled();

      const redis = { id: 'fake' } as unknown as Redis;
      const withRedis = new NonceQueue(client, '0xoperator' as `0x${string}`, redis);
      await withRedis.recovery();
      expect(recoverInflight).toHaveBeenCalledWith(redis);
    });
  });
});
