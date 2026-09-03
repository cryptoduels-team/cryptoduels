/**
 * p-limit — bounded parallelism for operator tx submissions.
 *
 * PL.1 verifies the library contract (cap concurrent ops, reject pending
 * on clear). PL.2–PL.4 verify the production wrapper: `operator/tx-limiter.ts`
 * caps operator tx at 8 with rejectOnClear and exports limitTx/clearTxLimit.
 */

import { describe, expect, it } from 'vitest';

import { clearTxLimit, limitTx } from '../operator/tx-limiter.js';

describe('p-limit — bounded parallelism', () => {
  describe('p-limit usage', () => {
    it('PL.1 — p-limit limits concurrent operations to 8', async () => {
      // Library contract: no more than the configured concurrency may be
      // in flight at any given time (prevents RPC node rate-limiting).
      const pLimitModule = await import('p-limit');
      // p-limit exports a default factory function.
      const pLimit = (
        pLimitModule as unknown as {
          default: (n: number) => (fn: () => Promise<void>) => Promise<void>;
        }
      ).default;

      const limit = pLimit(8);
      let running = 0;
      let maxRunning = 0;

      const tasks: Promise<void>[] = [];
      for (let i = 0; i < 20; i++) {
        tasks.push(
          limit(async () => {
            running++;
            maxRunning = Math.max(maxRunning, running);
            // Simulate async work
            await new Promise((r) => setTimeout(r, 10));
            running--;
          }),
        );
      }

      await Promise.all(tasks);
      expect(maxRunning).toBeLessThanOrEqual(8);
      expect(maxRunning).toBeGreaterThan(0); // actual work was done
    });

    it('PL.2 — clearTxLimit rejects queued tasks with AbortError', async () => {
      // Production contract: tx-limiter configures p-limit with
      // rejectOnClear: true, so clearTxLimit() on shutdown rejects the tasks
      // still waiting in the queue with an AbortError instead of leaving
      // their promises dangling.
      //
      // Enqueue is synchronous: the first 8 tasks start immediately (the
      // configured concurrency), the remaining 4 stay queued. clearTxLimit()
      // runs in the same tick, so exactly the 4 queued promises are rejected
      // and the 8 in-flight tasks complete normally.
      //
      // Note: this exercises p-limit's internal queue promises, which stay
      // pending after clearQueue() by design (only the caller-facing promises
      // reject). Vitest's async-leak tracer reports those library-internal
      // promises; nothing observable from the public API leaks here.
      let running = 0;
      let maxRunning = 0;

      const tasks: Promise<string>[] = [];
      for (let i = 0; i < 12; i++) {
        tasks.push(
          limitTx(async () => {
            running++;
            maxRunning = Math.max(maxRunning, running);
            await new Promise<void>((r) => setTimeout(r, 30));
            running--;
            return `tx-${i}`;
          }),
        );
      }
      clearTxLimit();

      const results = await Promise.allSettled(tasks);
      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      expect(fulfilled).toHaveLength(8);
      expect(rejected).toHaveLength(4);
      for (const r of rejected) {
        const reason = (r as PromiseRejectedResult).reason as DOMException;
        expect(reason).toBeInstanceOf(DOMException);
        expect(reason.name).toBe('AbortError');
      }
      expect(maxRunning).toBe(8);
    });
  });

  describe('p-limit installation verification', () => {
    it('PL.3 — p-limit is listed in package.json dependencies', async () => {
      const pkg = await import('../../package.json' as string, { with: { type: 'json' } });

      const deps = pkg.default?.dependencies ?? {};
      const devDeps = pkg.default?.devDependencies ?? {};

      const hasPLimit = 'p-limit' in deps || 'p-limit' in devDeps;
      expect(hasPLimit).toBe(true);
    });

    it('PL.4 — production limitTx caps operator tx concurrency at 8', async () => {
      // Behavioral check on the production singleton from tx-limiter.ts:
      // with 16 enqueued tasks, the first 8 start synchronously and the rest
      // only start as slots free, so observed concurrency never exceeds 8
      // and reaches exactly 8 while the queue is non-empty.
      let running = 0;
      let maxRunning = 0;

      const tasks: Promise<void>[] = [];
      for (let i = 0; i < 16; i++) {
        tasks.push(
          limitTx(async () => {
            running++;
            maxRunning = Math.max(maxRunning, running);
            await new Promise<void>((r) => setTimeout(r, 5));
            running--;
          }),
        );
      }

      await Promise.all(tasks);
      expect(maxRunning).toBe(8);
    });
  });
});
